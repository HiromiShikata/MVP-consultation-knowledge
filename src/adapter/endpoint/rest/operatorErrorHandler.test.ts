import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { MailSender } from "../../../domain/usecase/adapter-interface/MailSender";
import type { OperatorErrorStateRepository } from "../../../domain/usecase/adapter-interface/repository/OperatorErrorStateRepository";
import { createOperatorErrorHandler } from "./operatorErrorHandler";
import { SignInAuditRecordFailure } from "./signInAuditRecordFailure";

const NOW_ISO = "2027-01-01T00:00:00.000Z";
const OPERATOR_EMAIL = "operator@example.com";

const createStates = (): OperatorErrorStateRepository => {
	const kinds = new Set<string>();
	return {
		recordOccurrence: async ({ kind }) => {
			const isFirstOfKind = !kinds.has(kind);
			kinds.add(kind);
			return { isFirstOfKind };
		},
		listCountsBefore: async () => [],
		subtractCount: async () => undefined,
		listKinds: async () => [...kinds].sort(),
	};
};

const createApp = (
	options: {
		mailFails?: boolean;
		withOperator?: boolean;
		throwError?: () => never;
	} = {},
) => {
	const sent: { to: string; subject: string; text: string }[] = [];
	const mailSender: MailSender = {
		send: async (message) => {
			if (options.mailFails) throw new Error("mail provider down");
			sent.push(message);
		},
	};
	const app = new Hono();
	app.onError(
		createOperatorErrorHandler({
			clock: { nowIso: () => NOW_ISO },
			operator:
				options.withOperator === false
					? null
					: {
							mailSender,
							operatorEmail: OPERATOR_EMAIL,
							states: createStates(),
						},
		}),
	);
	app.get("/things/:id", () => {
		if (options.throwError) return options.throwError();
		throw new TypeError("unexpected failure");
	});
	app.post("/sign-in", () => {
		throw new SignInAuditRecordFailure(new RangeError("audit table locked"));
	});
	return { app, sent };
};

describe("operatorErrorHandler", () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	test("an unexpected error gets a generic 500 and one operator mail with the route pattern", async () => {
		const { app, sent } = createApp();
		vi.spyOn(console, "error").mockImplementation(() => undefined);

		const response = await app.request("/things/42");

		expect(response.status).toBe(500);
		expect(await response.json()).toEqual({ error: { code: "internalError" } });
		expect(sent).toHaveLength(1);
		expect(sent[0].to).toBe(OPERATOR_EMAIL);
		expect(sent[0].text).toContain("ルートパターン: /things/:id");
		expect(sent[0].text).toContain("ステータス: 500");
		expect(sent[0].text).toContain("エラーの種類: TypeError");
	});

	test.each([
		{ name: "the operator mail is delivered", mailFails: false },
		{ name: "the operator mail fails", mailFails: true },
	])("the response is the same 500 when $name", async ({ mailFails }) => {
		const { app } = createApp({ mailFails });
		vi.spyOn(console, "error").mockImplementation(() => undefined);

		const response = await app.request("/things/42");

		expect(response.status).toBe(500);
		expect(await response.json()).toEqual({
			error: { code: "internalError" },
		});
	});

	test("a failed operator mail is logged with console.error", async () => {
		const { app } = createApp({ mailFails: true });
		const errorLog = vi
			.spyOn(console, "error")
			.mockImplementation(() => undefined);

		await app.request("/things/42");

		expect(errorLog).toHaveBeenCalledWith(
			"operator notification failed: Error",
		);
		expect(errorLog).toHaveBeenCalledWith(
			"unexpected error: GET /things/:id TypeError",
		);
	});

	test("without an operator destination the error is only logged and answered with 500", async () => {
		const { app, sent } = createApp({ withOperator: false });
		const errorLog = vi
			.spyOn(console, "error")
			.mockImplementation(() => undefined);

		const response = await app.request("/things/42");

		expect(response.status).toBe(500);
		expect(sent).toHaveLength(0);
		expect(errorLog).toHaveBeenCalledTimes(1);
		expect(errorLog).toHaveBeenCalledWith(
			"unexpected error: GET /things/:id TypeError",
		);
	});

	test("an HTTPException keeps its own response and sends no operator mail", async () => {
		const { app, sent } = createApp({
			throwError: () => {
				throw new HTTPException(404, { message: "not here" });
			},
		});
		const errorLog = vi
			.spyOn(console, "error")
			.mockImplementation(() => undefined);

		const response = await app.request("/things/42");

		expect(response.status).toBe(404);
		expect(await response.text()).toBe("not here");
		expect(sent).toHaveLength(0);
		expect(errorLog).not.toHaveBeenCalled();
	});

	test("a sign-in audit failure is answered with its own response and reports the cause", async () => {
		const { app, sent } = createApp();
		vi.spyOn(console, "error").mockImplementation(() => undefined);

		const response = await app.request("/sign-in", { method: "POST" });

		expect(response.status).toBe(500);
		expect(await response.json()).toEqual({
			error: { code: "auditRecordFailed" },
		});
		expect(sent).toHaveLength(1);
		expect(sent[0].text).toContain("エラーの種類: RangeError");
		expect(sent[0].text).toContain("エラーメッセージ: audit table locked");
	});
});
