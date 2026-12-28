import { describe, expect, it } from "vitest";
import { seedWorkspace } from "../adapters/sample/seedWorkspace.ts";
import {
	checkReceipt,
	EMPTY_BOOK,
	keepsBooks,
	MAX_RECEIPT_BYTES,
	mayAddReceipt,
	missingReceipts,
	type ReceiptDetails,
	receiptsStopping,
} from "./receipts.ts";
import { type StatementItem, statementItems } from "./statement.ts";

const DAY = 86_400_000;
const now = Date.UTC(2026, 11, 28, 12);
const account = seedWorkspace(now).accounts.find((a) => a.org.id === "tejo-rowing");
if (!account) throw new Error("sample club missing");
const items = statementItems(account, { person: (id) => id, payee: (id) => id });

const details: ReceiptDetails = {
	type: "expense",
	invoiceNumber: " 2026-114 ",
	counterparty: "Boat Supplies",
	sphere: 3,
	ledgerAccount: "",
	missingReason: "",
	file: null,
};
const pdf = (size = 10) => new Blob([new Uint8Array(size)], { type: "application/pdf" });

function payment(ref: string, at: number, requesterId = "joao"): StatementItem {
	const [template] = items.filter((item) => item.row.type === "payment");
	if (!template) throw new Error("sample payment missing");
	return { ...template, ref, at, requesterId };
}

describe("a receipt", () => {
	it("needs a file or the reason there is none", () => {
		expect(checkReceipt(details, null).ok).toBe(false);
		expect(checkReceipt({ ...details, missingReason: "Parking meter" }, null).ok).toBe(true);
		const withFile = checkReceipt({ ...details, missingReason: "left over" }, pdf());
		expect(withFile).toMatchObject({
			ok: true,
			value: { invoiceNumber: "2026-114", missingReason: "" },
		});
	});

	it("refuses other file types, large files and odd ledger accounts", () => {
		expect(checkReceipt(details, new Blob(["<svg/>"], { type: "image/svg+xml" })).ok).toBe(false);
		expect(checkReceipt(details, pdf(MAX_RECEIPT_BYTES + 1)).ok).toBe(false);
		expect(checkReceipt({ ...details, ledgerAccount: "12a" }, pdf()).ok).toBe(false);
	});

	it("is read by everyone above the lowest role, and added by the requester too", () => {
		expect(keepsBooks(account.org, "ines")).toBe(true);
		expect(keepsBooks(account.org, "marta")).toBe(true);
		expect(keepsBooks(account.org, "joao")).toBe(false);
		expect(keepsBooks(account.org, "stranger")).toBe(false);
		expect(mayAddReceipt(account.org, payment("pay-1", now, "joao"), "joao")).toBe(true);
		expect(mayAddReceipt(account.org, payment("pay-1", now, "ines"), "joao")).toBe(false);
	});
});

describe("missing receipts", () => {
	it("are payments only: money in and Reserve moves aren't chased", () => {
		expect(missingReceipts(items, []).map((item) => item.ref)).toEqual(["pay-req-repairs"]);
		expect(missingReceipts(items, [{ ref: "pay-req-repairs", at: now }])).toEqual([]);
	});

	it("stop a person at three missing with the oldest three days old", () => {
		const book = { ...EMPTY_BOOK, requiredSince: now - 30 * DAY };
		const two = [payment("pay-1", now - 5 * DAY), payment("pay-2", now - DAY)];
		const three = [...two, payment("pay-3", now)];
		expect(receiptsStopping("joao", two, book, now)).toEqual([]);
		expect(receiptsStopping("joao", three, book, now)).toHaveLength(3);
		expect(receiptsStopping("ines", three, book, now)).toEqual([]);
		const recent = three.map((item) => ({ ...item, at: now - 3 * DAY + 1 }));
		expect(receiptsStopping("joao", recent, book, now)).toEqual([]);
	});

	it("never stop anyone while the rule is off, nor for payments before it", () => {
		const three = [1, 2, 3].map((n) => payment(`pay-${n}`, now - 9 * DAY));
		expect(receiptsStopping("joao", three, EMPTY_BOOK, now)).toEqual([]);
		const later = { ...EMPTY_BOOK, requiredSince: now - 4 * DAY };
		expect(receiptsStopping("joao", three, later, now)).toEqual([]);
	});
});
