import type { DatevBatch, DatevBooking } from "./datevFile.ts";
import { documentNumberOf } from "./datevFile.ts";
import { convertCents, formatRate } from "./fx.ts";
import type { Receipt, ReceiptDetails, ReceiptType } from "./receipts.ts";
import { takesReceipt } from "./receipts.ts";
import { err, ok, type Result } from "./result.ts";
import { type RuleError, ruleError } from "./rules/model.ts";
import { decimal, type StatementItem } from "./statement.ts";

// Turns movements with their receipts into bookings for the accountant's DATEV import. ancora
// proposes no account numbers and no tax keys: the organization enters the accounts its
// accountant gave it, and what lacks an account or a receipt is listed instead of guessed.

/** What the accountant tells the organization once. */
export type DatevSettings = {
	adviserNumber: string;
	clientNumber: string;
	/** Month the fiscal year starts in, 1 to 12. */
	fiscalYearMonth: number;
	accountLength: number;
	chart: string;
	/** The organization's stablecoin accounts in the books, by asset. */
	holdings: Readonly<Record<string, string>>;
	/** The account a movement goes to unless its receipt names one. */
	defaults: Readonly<Record<ReceiptType, string>>;
};

export const EMPTY_SETTINGS: DatevSettings = {
	adviserNumber: "",
	clientNumber: "",
	fiscalYearMonth: 1,
	accountLength: 4,
	chart: "",
	holdings: {},
	defaults: { expense: "", income: "", donation: "", transfer: "" },
};

/** A reference rate and the day it is from (the last working day before a weekend). */
export type DayRate = { microRate: number; day: string };

export type SkipReason =
	| "reserve"
	| "no-receipt"
	| "unreadable"
	| "no-account"
	| "no-rate"
	| "rounds-to-zero";

export type DatevExport = {
	batch: DatevBatch;
	bookings: DatevBooking[];
	skipped: { item: StatementItem; reason: SkipReason }[];
};

const germanDay = new Intl.DateTimeFormat("en-CA", {
	timeZone: "Europe/Berlin",
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
});

/** "2026-12-24": the calendar day in Germany, which can differ from UTC around midnight. */
export function dayOf(at: number): string {
	return germanDay.format(at);
}

function lastDayOf(month: string): string {
	const [year = 0, index = 1] = month.split("-").map(Number);
	return new Date(Date.UTC(year, index, 0)).toISOString().slice(0, 10);
}

/** The first day of the fiscal year that `month` ("2026-12") falls into. */
export function fiscalYearStart(month: string, startMonth: number): string {
	const [year = 0, index = 1] = month.split("-").map(Number);
	const startYear = index >= startMonth ? year : year - 1;
	return `${startYear}-${String(startMonth).padStart(2, "0")}-01`;
}

const invalid = (message: string) => err(ruleError("not-allowed", message));

/** The settings as DATEV takes them, or what is still missing. */
export function checkSettings(settings: DatevSettings): Result<DatevSettings, RuleError> {
	if (!/^\d{4,7}$/.test(settings.adviserNumber) || Number(settings.adviserNumber) < 1001) {
		return invalid("The adviser number has 4 to 7 digits and starts at 1001.");
	}
	if (!/^\d{1,5}$/.test(settings.clientNumber) || Number(settings.clientNumber) < 1) {
		return invalid("The client number has 1 to 5 digits.");
	}
	const accounts = [...Object.values(settings.holdings), ...Object.values(settings.defaults)];
	if (accounts.some((account) => account !== "" && !fits(account, settings.accountLength))) {
		return invalid("An account number doesn't match the account length. Check the numbers.");
	}
	return ok(settings);
}

/** Ledger accounts have the agreed length; accounts of customers and suppliers one digit more. */
function fits(account: string, length: number): boolean {
	return /^\d+$/.test(account) && (account.length === length || account.length === length + 1);
}

/** The other side of a booking; empty when the organization has to name it on the receipt. */
function counterAccount(item: StatementItem, details: ReceiptDetails, settings: DatevSettings) {
	if (details.ledgerAccount) return details.ledgerAccount;
	// The default for donations is income; a donation the organization makes needs its own account.
	if (details.type === "donation" && item.cents < 0) return "";
	return settings.defaults[details.type];
}

function inEuros(item: StatementItem, rate: DayRate | null) {
	const amount = Math.abs(item.cents);
	if (item.row.currency === "EUR") return { amount, note: null };
	if (!rate) return null;
	const note = `${decimal(amount)} ${item.row.asset}, 1 ${item.row.currency} = ${formatRate(rate.microRate)} EUR (EZB ${rate.day})`;
	return { amount: convertCents(amount, rate.microRate), note };
}

function bookingFor(
	item: StatementItem,
	receipt: Receipt | undefined,
	settings: DatevSettings,
	paidAt: number,
	rateOn: (currency: string, day: string) => DayRate | null,
): DatevBooking | SkipReason {
	if (!takesReceipt(item)) return "reserve";
	if (!receipt) return "no-receipt";
	const details = receipt.details;
	if (!details) return "unreadable";
	const own = settings.holdings[item.token] ?? "";
	const other = counterAccount(item, details, settings);
	if (!fits(own, settings.accountLength) || !fits(other, settings.accountLength)) {
		return "no-account";
	}
	const day = dayOf(paidAt);
	const euros = inEuros(item, rateOn(item.row.currency, day));
	if (!euros) return "no-rate";
	if (euros.amount === 0) return "rounds-to-zero";
	const extras: [string, string][] = [];
	if (documentNumberOf(details.invoiceNumber) !== details.invoiceNumber) {
		extras.push(["Belegnummer", details.invoiceNumber]);
	}
	if (euros.note) extras.push(["Originalbetrag", euros.note]);
	if (details.missingReason) extras.push(["Beleg fehlt", details.missingReason]);
	if (item.row.transaction) extras.push(["Transaktion", item.row.transaction]);
	return {
		amount: euros.amount,
		debit: item.cents < 0 ? other : own,
		credit: item.cents < 0 ? own : other,
		day,
		documentNumber: details.invoiceNumber,
		text: [details.counterparty, item.row.reference].filter(Boolean).join(", "),
		costCentre: details.sphere === null ? "" : String(details.sphere),
		extras,
	};
}

/** The bookings of one month ("2026-12"), and what stays out with the reason. */
export function datevExport(input: {
	items: readonly StatementItem[];
	receipts: readonly Receipt[];
	settings: DatevSettings;
	month: string;
	createdAt: number;
	/** When the money moved; a payment's row only knows when it was requested. */
	paidAt: (item: StatementItem) => number;
	rateOn: (currency: string, day: string) => DayRate | null;
}): DatevExport {
	const { settings, month } = input;
	const receipts = new Map(input.receipts.map((receipt) => [receipt.ref, receipt]));
	const result: DatevExport = {
		batch: {
			adviserNumber: settings.adviserNumber,
			clientNumber: settings.clientNumber,
			fiscalYearStart: fiscalYearStart(month, settings.fiscalYearMonth),
			accountLength: settings.accountLength,
			chart: settings.chart,
			from: `${month}-01`,
			to: lastDayOf(month),
			label: `ancora ${month}`,
			createdAt: input.createdAt,
		},
		bookings: [],
		skipped: [],
	};
	for (const item of input.items) {
		const paidAt = input.paidAt(item);
		if (item.ref === null || !dayOf(paidAt).startsWith(month)) continue;
		const receipt = receipts.get(item.ref);
		const booking = bookingFor(item, receipt, settings, paidAt, input.rateOn);
		if (typeof booking === "string") result.skipped.push({ item, reason: booking });
		else result.bookings.push(booking);
	}
	result.bookings.sort((a, b) => a.day.localeCompare(b.day));
	return result;
}
