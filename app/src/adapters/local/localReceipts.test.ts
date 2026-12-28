import { describe, expect, it } from "vitest";
import type { ReceiptDetails } from "../../domain/receipts.ts";
import { SampleDataSource } from "../sample/sampleDataSource.ts";

const ORG = "tejo-rowing";
const REPAIRS = "pay-req-repairs";
const details: ReceiptDetails = {
	type: "expense",
	invoiceNumber: "1",
	counterparty: "Boat Supplies",
	sphere: null,
	ledgerAccount: "",
	missingReason: "",
	file: null,
};
const pdf = new Blob(["x"], { type: "application/pdf" });
const source = () => new SampleDataSource(null, () => Date.UTC(2026, 11, 28)).receipts;

describe("sample receipts", () => {
	it("are read by the bookkeepers; others learn only that one is on file", async () => {
		const receipts = source();
		expect((await receipts.add(ORG, "ines", REPAIRS, details, pdf)).ok).toBe(true);
		const treasurer = await receipts.load(ORG, "tomas");
		const member = await receipts.load(ORG, "joao");
		expect(treasurer.ok && treasurer.value.receipts).toHaveLength(1);
		expect(member.ok && member.value).toMatchObject({ receipts: [], marks: [{ ref: REPAIRS }] });
	});

	it("show the newest version of a corrected receipt", async () => {
		const receipts = source();
		await receipts.add(ORG, "ines", REPAIRS, details, pdf);
		await receipts.add(ORG, "ines", REPAIRS, { ...details, invoiceNumber: "2" }, pdf);
		const book = await receipts.load(ORG, "ines");
		expect(book.ok && book.value.receipts.map((r) => r.details?.invoiceNumber)).toEqual(["2"]);
	});

	it("can't be added to someone else's payment by the lowest role", async () => {
		expect((await source().add(ORG, "joao", REPAIRS, details, pdf)).ok).toBe(false);
	});

	it("become required by the highest role only", async () => {
		const receipts = source();
		expect((await receipts.setRequired(ORG, "tomas", true)).ok).toBe(false);
		expect((await receipts.setRequired(ORG, "ines", true)).ok).toBe(true);
		const book = await receipts.load(ORG, "joao");
		expect(book.ok && book.value.requiredSince).toBe(Date.UTC(2026, 11, 28));
	});
});
