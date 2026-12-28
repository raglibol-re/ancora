import { sql } from "./database.js";

// Receipts per movement of money (tables `receipts` and `receipt_rules` in app/db/schema.sql).
// `details` and `file` arrive encrypted from the device; the server can't read them. Nothing
// here changes or deletes a receipt: a corrected one is a new row and the newest one counts.

export type StoredReceipt = {
	id: string;
	ref: string;
	by: string;
	at: number;
	/** Which of the organization's keys it is encrypted with. */
	epoch: number;
	details: string;
};

export function receiptOf(row: Record<string, unknown>): StoredReceipt {
	return {
		id: String(row.id),
		ref: String(row.ref),
		by: String(row.uploaded_by),
		at: Number(row.at),
		epoch: Number(row.epoch),
		details: String(row.details),
	};
}

/** Which movements have a receipt, and since when. */
export async function listMarks(org: string): Promise<{ ref: string; at: number }[]> {
	const rows = await sql()`
		select ref, max(at) as at from receipts where org = ${org} group by ref`;
	return rows.map((row) => ({ ref: String(row.ref), at: Number(row.at) }));
}

/** The newest receipt per movement: all of them, or only those `uploader` added. */
export async function listReceipts(org: string, uploader: string | null): Promise<StoredReceipt[]> {
	const rows = uploader
		? await sql()`
			select distinct on (ref) id, ref, uploaded_by, at, epoch, details from receipts
			where org = ${org} and uploaded_by = ${uploader}
			order by ref, at desc`
		: await sql()`
			select distinct on (ref) id, ref, uploaded_by, at, epoch, details from receipts
			where org = ${org}
			order by ref, at desc`;
	return rows.map(receiptOf);
}

export async function findFile(
	org: string,
	id: string,
): Promise<{ by: string; file: string | null } | null> {
	const [row] = await sql()`
		select uploaded_by, file from receipts where id = ${id} and org = ${org}`;
	if (!row) return null;
	return { by: String(row.uploaded_by), file: row.file === null ? null : String(row.file) };
}

export async function addedSince(org: string, since: number): Promise<number> {
	const [row] = await sql()`
		select count(*) as count from receipts where org = ${org} and at > ${since}`;
	return Number(row?.count ?? 0);
}

/** Stores a receipt; sending the same one again (its id is made on the device) changes nothing. */
export async function addReceipt(
	org: string,
	receipt: StoredReceipt & { file: string | null },
): Promise<void> {
	await sql()`
		insert into receipts (id, org, ref, uploaded_by, at, epoch, details, file)
		values (${receipt.id}, ${org}, ${receipt.ref}, ${receipt.by}, ${receipt.at},
			${receipt.epoch}, ${receipt.details}, ${receipt.file})
		on conflict (id) do nothing`;
}

/** Since when missing receipts stop members from sending; null while the rule is off. */
export async function requiredSince(org: string): Promise<number | null> {
	const [row] = await sql()`select required_since from receipt_rules where org = ${org}`;
	return row && row.required_since !== null ? Number(row.required_since) : null;
}

export async function setRequiredSince(
	org: string,
	since: number | null,
	person: string,
): Promise<void> {
	await sql()`
		insert into receipt_rules (org, required_since, set_by)
		values (${org}, ${since}, ${person})
		on conflict (org) do update
		set required_since = excluded.required_since, set_by = excluded.set_by, set_at = now()`;
}
