import { describe, expect, it } from "vitest";
import {
	keepsBooks,
	mayAdd,
	movementOf,
	newReceipt,
	type Reader,
	readsEverything,
} from "./receiptRules.js";

const reader = (rank: number | null, over: Partial<Reader> = {}): Reader => ({
	person: "ANA",
	rank,
	roleCount: 3,
	isAuditor: false,
	...over,
});
const payment = movementOf("pay-7");
const deposit = movementOf("in-evt-0001234567-0000000001");

describe("who reads receipts", () => {
	it("everyone above the lowest role, and auditors", () => {
		expect([0, 1, 2].map((rank) => readsEverything(reader(rank)))).toEqual([true, true, false]);
		expect(readsEverything(reader(0, { roleCount: 1 }))).toBe(true);
		expect(readsEverything(reader(null))).toBe(false);
		expect(readsEverything(reader(null, { isAuditor: true }))).toBe(true);
	});
});

describe("who adds receipts", () => {
	it("bookkeepers to every movement, others to payments they asked for", () => {
		expect(mayAdd(reader(1), deposit, null)).toBe(true);
		expect(mayAdd(reader(2), payment, "ANA")).toBe(true);
		expect(mayAdd(reader(2), payment, "RUI")).toBe(false);
		expect(mayAdd(reader(2), deposit, null)).toBe(false);
	});

	it("never auditors", () => {
		const auditor = reader(null, { isAuditor: true });
		expect(keepsBooks(auditor)).toBe(false);
		expect(mayAdd(auditor, payment, "ANA")).toBe(false);
	});
});

describe("a receipt as it is stored", () => {
	const valid = {
		id: "3f0c2c1e-7a55-4d0c-9a53-0f6d3f1b2a10",
		ref: "pay-7-2",
		epoch: 1,
		details: "QUJD",
		file: null,
	};

	it("names a payment, a batch line or money received", () => {
		expect(movementOf("pay-7-2")).toEqual({ kind: "request", requestId: "7" });
		expect(deposit).toEqual({ kind: "ledger" });
		for (const ref of ["7", "pay-", "pay-7-2-1", "in-req-1", "in-evt-", null]) {
			expect(() => movementOf(ref)).toThrow();
		}
	});

	it("is encrypted and small enough", () => {
		expect(newReceipt(valid)).toEqual(valid);
		expect(() => newReceipt({ ...valid, epoch: 0 })).toThrow("encrypted only");
		expect(() => newReceipt({ ...valid, details: '{"invoice":"1"}' })).toThrow("encrypted");
		expect(() => newReceipt({ ...valid, file: "A".repeat(4_200_001) })).toThrow("3 MB");
		expect(() => newReceipt({ ...valid, id: "1" })).toThrow("id");
	});
});
