import { sql } from "./database.js";

// What akkeri has given to devices' fee keys. Anyone can ask for a grant, so the record is what
// bounds it: a few per key and a fixed amount for everyone together per day.

export const STROOPS_PER_XLM = 10_000_000n;
/**
 * XLM a fee key starts with and is refilled to. Sized for the testnet, where one passkey
 * transaction costs 20-50 XLM of rent (docs/ARCHITECTURE.md, Testnet rent); far less on mainnet.
 */
export const FULL_FEE_KEY = 150n * STROOPS_PER_XLM;
/** Below this a key is refilled; the dearest transaction measured (46 XLM) still fits twice. */
export const REFILL_FEE_KEY_BELOW = 100n * STROOPS_PER_XLM;
const GRANTS_PER_KEY_AND_DAY = 5;
const DAILY_BUDGET = 6_000n * STROOPS_PER_XLM;

/** What a key with this much gets, or null while it has enough. */
export function feeKeyGrant(balanceStroops: bigint): bigint | null {
	return balanceStroops < REFILL_FEE_KEY_BELOW ? FULL_FEE_KEY - balanceStroops : null;
}

/** Books a grant if today's limits allow it; resolves to its id, or null when they don't. */
export async function bookGrant(account: string, stroops: bigint): Promise<string | null> {
	const amount = stroops.toString();
	const rows = await sql()`
		insert into fee_key_grants (account, stroops)
		select ${account}, ${amount}::bigint
		where (
			select count(*) from fee_key_grants
			where account = ${account} and granted_at > now() - interval '1 day'
		) < ${GRANTS_PER_KEY_AND_DAY}::int
		and (
			select coalesce(sum(stroops), 0) from fee_key_grants
			where granted_at > now() - interval '1 day'
		) + ${amount}::bigint <= ${DAILY_BUDGET.toString()}::bigint
		returning id`;
	return rows[0] ? String(rows[0].id) : null;
}

/** Takes a booking back whose transaction did not go through. */
export async function cancelGrant(id: string): Promise<void> {
	await sql()`delete from fee_key_grants where id = ${id}::bigint`;
}
