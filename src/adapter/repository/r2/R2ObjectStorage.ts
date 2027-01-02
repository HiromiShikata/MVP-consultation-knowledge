import type { ObjectStorage } from "../../../domain/usecase/adapter-interface/repository";

type R2ObjectBodyLike = {
	body: ReadableStream;
	size: number;
	httpMetadata?: { contentType?: string };
};
type R2UploadedPartLike = { partNumber: number; etag: string };
type R2MultipartUploadLike = {
	uploadPart(
		partNumber: number,
		value: ArrayBuffer,
	): Promise<R2UploadedPartLike>;
	complete(parts: R2UploadedPartLike[]): Promise<{ size: number }>;
	abort(): Promise<void>;
};

/** The subset of the Cloudflare R2 bucket binding this adapter uses. */
export type R2BucketObjectLike = {
	put(
		key: string,
		value: ArrayBuffer | ReadableStream,
		options?: { httpMetadata?: { contentType?: string } },
	): Promise<{ size: number } | null>;
	get(
		key: string,
		options?: { range?: { offset: number; length?: number } },
	): Promise<R2ObjectBodyLike | null>;
	head(key: string): Promise<{ size: number } | null>;
	delete(key: string): Promise<void>;
	createMultipartUpload(
		key: string,
		options?: { httpMetadata?: { contentType?: string } },
	): Promise<{ key: string; uploadId: string }>;
	resumeMultipartUpload(key: string, uploadId: string): R2MultipartUploadLike;
};

export class R2ObjectStorage implements ObjectStorage {
	constructor(private readonly bucket: R2BucketObjectLike) {}

	async put(
		key: string,
		body: ArrayBuffer | ReadableStream,
		contentType: string,
	) {
		const object = await this.bucket.put(key, body, {
			httpMetadata: { contentType },
		});
		if (object === null) throw new Error("R2 put returned no object");
		return { sizeBytes: object.size };
	}

	async get(
		key: string,
		range: { offset: number; length: number | null } | null,
	) {
		const object = await this.bucket.get(
			key,
			range === null
				? undefined
				: {
						range:
							range.length === null
								? { offset: range.offset }
								: { offset: range.offset, length: range.length },
					},
		);
		if (object === null) return null;
		return {
			body: object.body,
			contentType:
				object.httpMetadata?.contentType ?? "application/octet-stream",
			sizeBytes: object.size,
		};
	}

	async head(key: string) {
		const object = await this.bucket.head(key);
		return object === null ? null : { sizeBytes: object.size };
	}

	async delete(key: string) {
		await this.bucket.delete(key);
	}

	async createMultipartUpload(key: string, contentType: string) {
		const upload = await this.bucket.createMultipartUpload(key, {
			httpMetadata: { contentType },
		});
		return { uploadId: upload.uploadId };
	}

	async uploadPart(
		key: string,
		uploadId: string,
		partNumber: number,
		body: ArrayBuffer,
	) {
		const part = await this.bucket
			.resumeMultipartUpload(key, uploadId)
			.uploadPart(partNumber, body);
		return { etag: part.etag };
	}

	async completeMultipartUpload(
		key: string,
		uploadId: string,
		parts: { partNumber: number; etag: string }[],
	) {
		const object = await this.bucket
			.resumeMultipartUpload(key, uploadId)
			.complete(parts);
		return { sizeBytes: object.size };
	}

	async abortMultipartUpload(key: string, uploadId: string) {
		await this.bucket.resumeMultipartUpload(key, uploadId).abort();
	}
}
