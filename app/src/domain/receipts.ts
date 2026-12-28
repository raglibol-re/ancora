import type { OrgAccount } from "./account.ts";
import { err, ok, type Result } from "./result.ts";
import { memberRank } from "./rules/approvals.ts";
import { type Org, type PersonId, type RuleError, ruleError } from "./rules/model.ts";
import type { StatementItem } from "./statement.ts";

// Receipts for the bookkeeping: per movement of money a file (or the reason there is none) and
// what the accountant asks for. They live off-chain, encrypted on the device before they leave it.

export type ReceiptType = "expense" | "income" | "donation" | "transfer";

/**
 * The four areas a German non-profit keeps apart, and 9 for what is shared between them. The
 * numbers are the ones SKR42 bookkeeping puts in the cost centre.
 */
export const SPHERES = [1, 2, 3, 4, 9] as const;
export type Sphere = (typeof SPHERES)[number];

export type ReceiptDetails = {
	type: ReceiptType;
	invoiceNumber: string;
	counterparty: string;
	/** Null for organizations that don't keep the areas apart. */
	sphere: Sphere | null;
	/** Ledger account for this one movement; empty takes the default of its type. */
	ledgerAccount: string;
	/** Why there is no file (a machine without a printer); empty when there is one. */
	missingReason: string;
	file: { name: string; type: string; size: number } | null;
};

/** Everyone in the organization learns that a movement has a receipt; not what is in it. */
export type ReceiptMark = { ref: string; at: number };

export type Receipt = ReceiptMark & {
	id: string;
	by: PersonId;
	/** Null when this device lacks the key of the time it was stored. */
	details: ReceiptDetails | null;
};

export type ReceiptBook = {
	/** Every movement with a receipt, one mark each. */
	marks: readonly ReceiptMark[];
	/** The receipts this person may read, newest version per movement. */
	receipts: readonly Receipt[];
	/** Since when members with missing receipts are stopped on the Send page; null = never. */
	requiredSince: number | null;
};

export const EMPTY_BOOK: ReceiptBook = { marks: [], receipts: [], requiredSince: null };

/**
 * Receipts of an organization. Implementations decide who may read and add; the screens only
 * hide what wouldn't work.
 */
export interface ReceiptSupport {
	/** Where receipts are kept: "simulated" in sample data, only in this tab. */
	readonly storage: "simulated" | "encrypted";
	load(orgId: string, actorId: PersonId): Promise<Result<ReceiptBook, RuleError>>;
	/** Adds a receipt; one for the same movement stays stored and this one is shown instead. */
	add(
		orgId: string,
		actorId: PersonId,
		ref: string,
		details: ReceiptDetails,
		file: Blob | null,
	): Promise<Result<void, RuleError>>;
	open(orgId: string, actorId: PersonId, receipt: Receipt): Promise<Result<Blob, RuleError>>;
	/** Turns the stop on the Send page on (from now on) or off; the highest role decides. */
	setRequired(
		orgId: string,
		actorId: PersonId,
		required: boolean,
	): Promise<Result<void, RuleError>>;
}

export const RECEIPT_FILE_TYPES: ReadonlySet<string> = new Set([
	"application/pdf",
	"image/jpeg",
	"image/png",
	"image/webp",
]);
/** Encrypted and as text a file grows by a third; the server takes requests up to 4.5 MB. */
export const MAX_RECEIPT_BYTES = 3 * 1024 * 1024;
const MAX_TEXT = 120;

const invalid = (message: string) => err(ruleError("not-allowed", message));

/** The details as they are stored, or what the person still has to fill in. */
export function checkReceipt(
	details: ReceiptDetails,
	file: Blob | null,
): Result<ReceiptDetails, RuleError> {
	const clean = {
		...details,
		invoiceNumber: details.invoiceNumber.trim(),
		counterparty: details.counterparty.trim(),
		ledgerAccount: details.ledgerAccount.trim(),
		missingReason: file ? "" : details.missingReason.trim(),
	};
	if (!clean.counterparty) return invalid("Enter who the money went to or came from.");
	if (!file && !clean.missingReason) {
		return invalid("Add the receipt as a file, or say why there is none.");
	}
	if (file && !RECEIPT_FILE_TYPES.has(file.type)) {
		return invalid("Use a PDF or a JPG, PNG or WebP picture.");
	}
	if (file && file.size > MAX_RECEIPT_BYTES) {
		return invalid("The file is larger than 3 MB. Choose a smaller one.");
	}
	if (clean.ledgerAccount && !/^\d{4,9}$/.test(clean.ledgerAccount)) {
		return invalid("A ledger account has 4 to 9 digits. Leave it empty if you don't know it.");
	}
	const texts = [clean.invoiceNumber, clean.counterparty, clean.missingReason];
	if (texts.some((text) => text.length > MAX_TEXT)) {
		return invalid("Keep each entry under 120 characters.");
	}
	return ok(clean);
}

/**
 * Everyone above the lowest role keeps the books and reads every receipt; the lowest role reads
 * and adds only its own. With a single role, everyone does.
 */
export function keepsBooks(org: Org, personId: PersonId): boolean {
	const rank = memberRank(org, personId);
	return rank !== undefined && (org.roles.length < 2 || rank < org.roles.length - 1);
}

export function mayAddReceipt(org: Org, item: StatementItem, personId: PersonId): boolean {
	return item.ref !== null && (item.requesterId === personId || keepsBooks(org, personId));
}

/** Money that left the organization or came in; Reserve moves stay inside and need nothing. */
export function takesReceipt(item: StatementItem): boolean {
	return item.ref !== null && (item.row.type === "payment" || item.row.type === "deposit");
}

/** Payments without a receipt, oldest first. Money in may have one but isn't chased. */
export function missingReceipts(
	items: readonly StatementItem[],
	marks: readonly ReceiptMark[],
): StatementItem[] {
	const onFile = new Set(marks.map((mark) => mark.ref));
	return items
		.filter((item) => takesReceipt(item) && item.cents < 0)
		.filter((item) => item.ref !== null && !onFile.has(item.ref))
		.sort((a, b) => a.at - b.at);
}

/** The stop comes with the third missing receipt once the oldest has been missing three days. */
export const MISSING_LIMIT = 3;
export const MISSING_DAYS = 3;

/**
 * The missing receipts that keep this person from sending, or an empty list. Only their own
 * payments count, and only those made since the organization turned the stop on.
 */
export function receiptsStopping(
	personId: PersonId,
	items: readonly StatementItem[],
	book: ReceiptBook,
	now: number,
): StatementItem[] {
	const since = book.requiredSince;
	if (since === null) return [];
	const own = missingReceipts(items, book.marks).filter(
		(item) => item.requesterId === personId && item.at >= since,
	);
	const oldest = own[0];
	if (!oldest || own.length < MISSING_LIMIT) return [];
	return now - oldest.at >= MISSING_DAYS * 86_400_000 ? own : [];
}

/** What the form starts with for a movement: what the organization already knows about it. */
export function draftDetails(
	account: OrgAccount,
	item: StatementItem,
	current: ReceiptDetails | null,
): ReceiptDetails {
	if (current) return current;
	return {
		type: item.cents < 0 ? "expense" : "income",
		invoiceNumber: "",
		counterparty:
			account.payees.find((p) => p.account === item.row.counterparty)?.name ??
			item.row.counterparty,
		sphere: null,
		ledgerAccount: "",
		missingReason: "",
		file: null,
	};
}
