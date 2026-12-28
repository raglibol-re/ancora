import { RequestError } from "./http.js";

// Who may do what with an organization's receipts, and what a stored one looks like. Pure, so
// the rules are tested without a network. The app's side is src/domain/receipts.ts.

export type Reader = {
	person: string;
	/** Position of their role, 0 for the highest; null for someone who isn't a member. */
	rank: number | null;
	roleCount: number;
	isAuditor: boolean;
};

/** Everyone above the lowest role; with a single role, every member. */
export function keepsBooks(reader: Reader): boolean {
	return reader.rank !== null && (reader.roleCount < 2 || reader.rank < reader.roleCount - 1);
}

/** Members see which movements have a receipt; the bookkeepers and auditors read all of them. */
export function readsEverything(reader: Reader): boolean {
	return keepsBooks(reader) || reader.isAuditor;
}

export type Movement = { kind: "request"; requestId: string } | { kind: "ledger" };

/** `pay-<request>` or `pay-<request>-<line>` for payments, `in-evt-<event>` for money received. */
export function movementOf(ref: unknown): Movement {
	const text = typeof ref === "string" ? ref : "";
	const payment = /^pay-(\d{1,18})(?:-\d{1,2})?$/.exec(text);
	if (payment?.[1]) return { kind: "request", requestId: payment[1] };
	if (/^in-evt-[\w-]{1,64}$/.test(text)) return { kind: "ledger" };
	throw new RequestError("Send the payment this receipt belongs to.");
}

export function mayAdd(reader: Reader, movement: Movement, requester: string | null): boolean {
	if (keepsBooks(reader)) return true;
	return reader.rank !== null && movement.kind === "request" && requester === reader.person;
}

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
/** 3 MB of file, encrypted and in base64; Vercel takes request bodies up to 4.5 MB. */
const MAX_FILE_TEXT = 4_200_000;
const MAX_DETAILS_TEXT = 4_000;

export type NewReceipt = {
	id: string;
	ref: string;
	epoch: number;
	details: string;
	file: string | null;
};

export function newReceipt(ask: Record<string, unknown>): NewReceipt {
	const { id, ref, epoch, details, file } = ask;
	if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id)) {
		throw new RequestError("Send an id for the receipt.");
	}
	if (typeof epoch !== "number" || !Number.isInteger(epoch) || epoch < 1) {
		throw new RequestError("Receipts are stored encrypted only.");
	}
	if (!isEncrypted(details, MAX_DETAILS_TEXT)) {
		throw new RequestError("Send the receipt's details encrypted.");
	}
	if (file !== null && !isEncrypted(file, MAX_FILE_TEXT)) {
		throw new RequestError("The file must be encrypted and smaller than 3 MB.", 413);
	}
	return { id, ref: String(ref), epoch, details, file };
}

function isEncrypted(value: unknown, max: number): value is string {
	return typeof value === "string" && value.length <= max && BASE64.test(value);
}
