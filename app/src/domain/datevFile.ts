import { BOOKING_COLUMNS, FIELD } from "./datevColumns.ts";
import type { Cents } from "./money.ts";
import { toWindows1252 } from "./windows1252.ts";

// Writes a DATEV-Format file (EXTF), category 21 "Buchungsstapel", format version 13: a header
// line, the column headings and one line per booking. Sources and what was checked how:
// docs/DECISIONS.md, 2026-12-28.

/** A booking in euros. The amount is always positive; `debit` and `credit` give the direction. */
export type DatevBooking = {
	amount: Cents;
	debit: string;
	credit: string;
	/** "2026-12-24", the day in Germany. */
	day: string;
	documentNumber: string;
	text: string;
	/** The non-profit area in SKR42 bookkeeping, as cost centre 1. */
	costCentre: string;
	/** Free pairs of a heading (up to 20 characters) and a text (up to 210). */
	extras: readonly (readonly [string, string])[];
};

export type DatevBatch = {
	adviserNumber: string;
	clientNumber: string;
	/** "2026-01-01". */
	fiscalYearStart: string;
	accountLength: number;
	/** "03", "04", "42", or empty when it isn't one of them. */
	chart: string;
	from: string;
	to: string;
	label: string;
	createdAt: number;
};

const MAX_EXTRAS = 20;

const compact = (day: string) => day.replaceAll("-", "");

/** Quoted text without line breaks, cut to what the field holds. */
function quoted(text: string, max: number): string {
	const line = text.replace(/\s+/g, " ").trim();
	return `"${[...line].slice(0, max).join("").replaceAll('"', '""')}"`;
}

/** "1250,50" from 125050 cents. */
function amountText(cents: Cents): string {
	return `${Math.trunc(cents / 100)},${String(cents % 100).padStart(2, "0")}`;
}

/** The document number with only the characters DATEV takes: letters, digits and $ & % * + - / */
export function documentNumberOf(text: string): string {
	return text
		.replaceAll("_", "-")
		.replace(/[^A-Za-z0-9$&%*+\-/]/g, "")
		.slice(0, 36);
}

function headerLine(batch: DatevBatch): string {
	const created = new Date(batch.createdAt).toISOString().replace(/\D/g, "").slice(0, 17);
	return [
		'"EXTF"',
		"700",
		"21",
		'"Buchungsstapel"',
		"13",
		created,
		"",
		'"RE"',
		'""',
		'""',
		batch.adviserNumber,
		batch.clientNumber,
		compact(batch.fiscalYearStart),
		String(batch.accountLength),
		compact(batch.from),
		compact(batch.to),
		quoted(batch.label, 30),
		'""',
		"1",
		"0",
		// Not locked: the accountant checks and corrects before the entries become final.
		"0",
		'"EUR"',
		"",
		'""',
		"",
		"",
		quoted(batch.chart, 2),
		"",
		"",
		'""',
		'""',
	].join(";");
}

function bookingLine(booking: DatevBooking): string {
	const fields = BOOKING_COLUMNS.map(() => "");
	const set = (field: number, value: string) => {
		fields[field - 1] = value;
	};
	set(FIELD.amount, amountText(booking.amount));
	// "S" (debit) refers to the account in field 7, so that is always the debited one.
	set(FIELD.side, '"S"');
	set(FIELD.currency, '"EUR"');
	set(FIELD.account, booking.debit);
	set(FIELD.contraAccount, booking.credit);
	set(FIELD.date, booking.day.slice(8, 10) + booking.day.slice(5, 7));
	set(FIELD.documentNumber, quoted(documentNumberOf(booking.documentNumber), 36));
	set(FIELD.text, quoted(booking.text, 60));
	set(FIELD.costCentre, quoted(booking.costCentre, 36));
	booking.extras.slice(0, MAX_EXTRAS).forEach(([heading, text], index) => {
		set(FIELD.firstExtra + index * 2, quoted(heading, 20));
		set(FIELD.firstExtra + index * 2 + 1, quoted(text, 210));
	});
	set(FIELD.locked, "0");
	return fields.join(";");
}

export function datevText(batch: DatevBatch, bookings: readonly DatevBooking[]): string {
	const lines = [headerLine(batch), BOOKING_COLUMNS.join(";"), ...bookings.map(bookingLine)];
	return `${lines.join("\r\n")}\r\n`;
}

/** The file as DATEV reads it, in Windows-1252. */
export function datevFile(
	batch: DatevBatch,
	bookings: readonly DatevBooking[],
): Uint8Array<ArrayBuffer> {
	return toWindows1252(datevText(batch, bookings));
}

/** The name DATEV's import looks for: it starts with "EXTF_". */
export function datevFileName(batch: DatevBatch): string {
	return `EXTF_Buchungsstapel_${compact(batch.from)}_${compact(batch.to)}.csv`;
}
