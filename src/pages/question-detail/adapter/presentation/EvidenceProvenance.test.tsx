import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import EvidenceCard from "./EvidenceCard";

afterEach(cleanup);

const statement = {
	kind: "consultationPassage" as const,
	consultationId: "consultation-1",
	consultationTitle: "業務相談",
	passageId: "passage-1",
	startMs: 12000,
	timeLabel: "00:12",
	speakerName: "水野 里奈",
	speakerDepartment: "経理部",
	speakerPosition: "担当者",
	experienceYears: 4,
	addresseeName: "小野寺 透",
	recordedAt: "2026-12-01T10:00:00.000Z",
	confirmedByName: "宮本 亮",
	confirmedAt: "2026-12-02T10:00:00.000Z",
	trust: { level: "medium" as const, reason: "確認者が記録されています" },
	quote: "申請は月末までです。",
	screenCapture: null,
};

const document = {
	kind: "referenceDocumentPassage" as const,
	referenceDocumentId: "document-1",
	name: "申請規程",
	sequence: 23,
	version: "第2版",
	issuingDepartment: "総務部",
	lastUpdatedAt: "2026-11-15",
	heading: "申請期限",
	url: "https://example.test/policy",
	trust: { level: "high" as const, reason: "最新版の公式文書です" },
	quote: "申請期限は月末です。",
};

describe("EvidenceCard provenance", () => {
	it("shows the trust badge, quotation and human-readable statement provenance", () => {
		render(<EvidenceCard tenantSlug="sample" citations={[statement]} />);
		const item = screen.getByText(/申請は月末までです/).closest("li");
		expect(item).not.toBeNull();
		const text = item?.textContent ?? "";
		for (const value of [
			"信頼の目安",
			"中",
			"確認者が記録されています",
			"「申請は月末までです。」",
			"水野 里奈",
			"経理部",
			"担当者",
			"経験4年",
			"2026年12月1日 19:00",
			"小野寺 透さんへの発言",
			"2026年12月2日",
			"宮本 亮さんが内容を確認",
		]) {
			expect(text).toContain(value);
		}
		expect(text).not.toMatch(/2026-12-01T|（|）|—/);
	});

	it("labels a customer addressee without appending a personal honorific", () => {
		render(
			<EvidenceCard
				tenantSlug="sample"
				citations={[{ ...statement, addresseeName: "お客様" }]}
			/>,
		);
		expect(screen.getByText("お客様への発言")).toBeInTheDocument();
	});

	it("shows document provenance with a homepage link and a formatted date", () => {
		render(<EvidenceCard tenantSlug="sample" citations={[document]} />);
		const item = screen.getByText(/申請期限は月末です。/).closest("li");
		expect(item).not.toBeNull();
		const text = item?.textContent ?? "";
		for (const value of [
			"信頼の目安",
			"高",
			"最新版の公式文書です",
			"申請規程",
			"第2版",
			"申請期限",
			"総務部が発行",
			"2026年11月15日更新",
		]) {
			expect(text).toContain(value);
		}
		expect(
			within(item as HTMLElement)
				.getByRole("link", { name: "ホームページで見る" })
				.getAttribute("href"),
		).toBe(document.url);
		expect(text).not.toMatch(/2026-11-15|段落\s*23|（|）|—/);
	});

	it("displays document body without Markdown or a duplicate heading", () => {
		render(
			<EvidenceCard
				tenantSlug="sample"
				citations={[
					{ ...document, quote: "# 申請期限\n- **申請は月末までです。**" },
				]}
			/>,
		);
		const item = screen.getByText(/申請は月末までです/).closest("li");
		expect(item?.querySelector(".evidence-quote")?.textContent).toBe(
			"「申請は月末までです。」",
		);
		expect(item?.textContent?.match(/申請期限/g)).toHaveLength(1);
	});

	it("identifies missing fields and unconfirmed content", () => {
		const missingStatement = {
			...statement,
			speakerName: null,
			speakerDepartment: null,
			speakerPosition: null,
			experienceYears: null,
			addresseeName: null,
			recordedAt: null,
			confirmedByName: null,
			confirmedAt: null,
		};
		const missingDocument = {
			...document,
			version: null,
			issuingDepartment: null,
			lastUpdatedAt: null,
			heading: null,
			url: null,
		};
		render(
			<EvidenceCard
				tenantSlug="sample"
				citations={[missingStatement, missingDocument]}
			/>,
		);
		const statementItem = screen.getByText(/申請は月末までです/).closest("li");
		const documentItem = screen.getByText(/申請期限は月末です。/).closest("li");
		for (const value of ["経験年数の記録なし", "内容の確認はまだありません"]) {
			expect(statementItem?.textContent).toContain(value);
		}
		expect(documentItem?.textContent).not.toContain("URLの記録なし");
		for (const value of [
			"版の記録なし",
			"発行部署の記録なし",
			"更新日の記録なし",
			"見出しの記録なし",
		]) {
			expect(documentItem?.textContent).toContain(value);
		}
	});

	it("orders high, medium and low trust evidence before applying the display limit", () => {
		const low = {
			...statement,
			passageId: "low",
			quote: "低い根拠",
			trust: { level: "low" as const, reason: "確認がありません" },
		};
		const medium = { ...statement, passageId: "medium", quote: "中程度の根拠" };
		const high = { ...document, quote: "高い根拠" };
		render(
			<EvidenceCard tenantSlug="sample" citations={[low, medium, high]} />,
		);
		const items = screen.getAllByRole("listitem");
		expect(items[0].textContent).toContain("高い根拠");
		expect(items[1].textContent).toContain("中程度の根拠");
		expect(items[2].textContent).toContain("低い根拠");
		expect(items[2].textContent).toMatch(/低|low/i);
		expect(items[2].textContent).toContain("確認がありません");
	});
});
