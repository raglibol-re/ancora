import { describe, expect, it } from "vitest";
import {
	checkSettings,
	type DatevSettings,
	datevExport,
	dayOf,
	EMPTY_SETTINGS,
	fiscalYearStart,
} from "./datevExport.ts";
import type { Receipt, ReceiptDetails } from "./receipts.ts";
import type { StatementItem } from "./statement.ts";

const settings: DatevSettings = {
	adviserNumber: "1001",
	clientNumber: "42",
	fiscalYearMonth: 1,
	accountLength: 5,
	chart: "42",
	holdings: { eurc: "18100", usdc: "18200" },
	defaults: { expense: "60000", income: "40000", donation: "41000", transfer: "" },
};

function movement(
	ref: string,
	cents: number,
	over: Partial<StatementItem["row"]> = {},
): StatementItem {
	const usd = over.currency === "USD";
	return {
		ref,
		at: Date.UTC(2026, 11, 24, 10),
		cents,
		token: usd ? "usdc" : "eurc",
		requesterId: "ines",
		row: {
			date: "",
			type: cents < 0 ? "payment" : "deposit",
			amount: "",
			currency: "EUR",
			asset: usd ? "USDC" : "EURC",
			counterparty: "x",
			reference: "Oars",
			category: "",
			by: "",
			transaction: "",
			...over,
		},
	};
}

function receipt(ref: string, over: Partial<ReceiptDetails> = {}): Receipt {
	return {
		id: ref,
		ref,
		at: 0,
		by: "ines",
		details: {
			type: "expense",
			invoiceNumber: "RE-114",
			counterparty: "Boat Supplies",
			sphere: 3,
			ledgerAccount: "",
			missingReason: "",
			file: null,
			...over,
		},
	};
}

const run = (
	items: StatementItem[],
	receipts: Receipt[],
	rate: { microRate: number; day: string } | null = { microRate: 920_000, day: "2026-12-24" },
) =>
	datevExport({
		items,
		receipts,
		settings,
		month: "2026-12",
		createdAt: Date.UTC(2026, 11, 28, 9, 30),
		paidAt: (item) => item.at,
		rateOn: () => rate,
	});

describe("bookings", () => {
	it("debit the expense when money leaves and the holding when it comes in", () => {
		const { bookings, skipped } = run(
			[movement("a", -64000), movement("b", 5000)],
			[receipt("a"), receipt("b", { type: "donation", sphere: 1 })],
		);
		expect(skipped).toEqual([]);
		expect(bookings).toMatchObject([
			{ amount: 64000, debit: "60000", credit: "18100", costCentre: "3", day: "2026-12-24" },
			{ amount: 5000, debit: "18100", credit: "41000", costCentre: "1" },
		]);
	});

	it("convert dollars at the day's rate and keep the original amount", () => {
		const { bookings } = run([movement("a", -10000, { currency: "USD" })], [receipt("a")]);
		expect(bookings[0]).toMatchObject({ amount: 9200, credit: "18200" });
		expect(bookings[0]?.extras).toContainEqual([
			"Originalbetrag",
			"100.00 USDC, 1 USD = 0.9200 EUR (EZB 2026-12-24)",
		]);
	});

	it("leave out what can't be booked, with the reason", () => {
		const items = [
			movement("reserve", -100, { type: "to reserve" }),
			movement("missing", -100),
			movement("unreadable", -100),
			movement("transfer", -100),
			movement("given", -100),
			movement("rate", -100, { currency: "USD" }),
		];
		const receipts = [
			{ ...receipt("unreadable"), details: null },
			receipt("transfer", { type: "transfer" }),
			receipt("given", { type: "donation" }),
			receipt("rate"),
		];
		const { bookings, skipped } = run(items, receipts, null);
		expect(bookings).toEqual([]);
		expect(skipped.map((s) => s.reason)).toEqual([
			"reserve",
			"no-receipt",
			"unreadable",
			"no-account",
			"no-account",
			"no-rate",
		]);
	});

	it("take the account from the receipt before the default", () => {
		const { bookings } = run([movement("a", -100)], [receipt("a", { ledgerAccount: "63000" })]);
		expect(bookings[0]?.debit).toBe("63000");
	});

	it("belong to the month of the calendar day in Germany", () => {
		const midnight = Date.UTC(2026, 10, 30, 23, 30);
		expect(dayOf(midnight)).toBe("2026-12-01");
		expect(run([{ ...movement("a", -100), at: midnight }], [receipt("a")]).bookings).toHaveLength(
			1,
		);
		const january = Date.UTC(2026, 11, 31, 23, 30);
		expect(run([{ ...movement("a", -100), at: january }], [receipt("a")]).bookings).toEqual([]);
	});
});

describe("settings", () => {
	it("find the fiscal year a month falls into", () => {
		expect(fiscalYearStart("2026-12", 1)).toBe("2026-01-01");
		expect(fiscalYearStart("2026-03", 7)).toBe("2025-07-01");
		expect(fiscalYearStart("2026-07", 7)).toBe("2026-07-01");
	});

	it("refuse numbers DATEV wouldn't take", () => {
		const refused = (over: Partial<DatevSettings>) => !checkSettings({ ...settings, ...over }).ok;
		expect(checkSettings(settings).ok).toBe(true);
		expect(checkSettings(EMPTY_SETTINGS).ok).toBe(false);
		expect(refused({ adviserNumber: "1000" })).toBe(true);
		expect(refused({ clientNumber: "0" })).toBe(true);
		expect(refused({ accountLength: 4, holdings: { eurc: "181000" } })).toBe(true);
	});
});
