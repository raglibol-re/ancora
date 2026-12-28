import { createHmac } from "node:crypto";
import { isIPv6 } from "node:net";
import { ipAddress } from "@vercel/functions";
import { sql } from "./database.js";
import { RequestError } from "./http.js";
import { required } from "./serverConfig.js";

// What strangers can use up at ancora's expense in a day. A new pass needs no login, so nothing
// proves who is calling; what bounds the cost is a share per internet connection and a total for
// everyone. Shares are generous: a club meeting behind one router stays far below them.

const XLM = 10_000_000n;

export type Resource = "fees" | "pictures" | "records";

type Limit = { perCaller: bigint; everyone: bigint; refusal: string };

export const DAILY_LIMITS: Readonly<Record<Resource, Limit>> = {
	/** Network fees the operator pays, in stroops. The nightly end-to-end run must fit in a share. */
	fees: {
		perCaller: 6_000n * XLM,
		everyone: 20_000n * XLM,
		refusal: "ancora's budget for network fees is used up for today. Try again tomorrow.",
	},
	/** Uploaded pictures, in bytes. */
	pictures: {
		perCaller: 10_000_000n,
		everyone: 100_000_000n,
		refusal:
			"Too many pictures were uploaded today, so this one wasn't stored. Try again tomorrow.",
	},
	/** Small rows: discussion entries, notification devices, registry names. */
	records: {
		perCaller: 500n,
		everyone: 10_000n,
		refusal: "Too many entries were saved today, so this one wasn't. Try again tomorrow.",
	},
};

/** What a step costs the operator when it isn't simulated first (testnet rent, ARCHITECTURE). */
export const FEE_ESTIMATE = {
	createOrganization: 150n * XLM,
	finishRecovery: 100n * XLM,
	runDue: 50n * XLM,
	sendTestMoney: 25n * XLM,
} as const;

/** An IPv4 address, or the /64 an IPv6 address belongs to: one connection usually has all of it to pick from. */
export function connectionOf(address: string): string {
	const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
	if (mapped) return mapped;
	if (!isIPv6(address)) return address;
	const [head = "", tail] = address.toLowerCase().split("::");
	const left = head.split(":").filter(Boolean);
	const right = tail === undefined ? [] : tail.split(":").filter(Boolean);
	const missing = tail === undefined ? 0 : Math.max(0, 8 - left.length - right.length);
	const groups = [...left, ...Array<string>(missing).fill("0"), ...right];
	return groups
		.slice(0, 4)
		.map((group) => group.replace(/^0+(?=.)/, ""))
		.join(":");
}

/** Stands for the caller's connection in the table, so no internet address is stored. */
function callerKey(request: Request): string {
	return createHmac("sha256", required("DEPLOYER_SECRET"))
		.update(`ancora/caller/${connectionOf(ipAddress(request) ?? "unknown")}`)
		.digest("hex")
		.slice(0, 32);
}

/**
 * Books `amount` of a resource for the caller, or refuses when today's share or the total is
 * used up. When the database doesn't answer, the step goes ahead and the log says so: payments
 * must not depend on ancora's own records, and the operator's float stays the last bound.
 */
export async function takeShare(
	request: Request,
	resource: Resource,
	amount: bigint,
): Promise<void> {
	const { perCaller, everyone, refusal } = DAILY_LIMITS[resource];
	const caller = callerKey(request);
	let booked: boolean;
	try {
		const rows = await sql()`
			insert into daily_usage (resource, caller, amount)
			select ${resource}, ${caller}, ${amount.toString()}::bigint
			where (
				select coalesce(sum(amount), 0) from daily_usage
				where resource = ${resource} and caller = ${caller} and used_at > now() - interval '1 day'
			) + ${amount.toString()}::bigint <= ${perCaller.toString()}::bigint
			and (
				select coalesce(sum(amount), 0) from daily_usage
				where resource = ${resource} and used_at > now() - interval '1 day'
			) + ${amount.toString()}::bigint <= ${everyone.toString()}::bigint
			returning id`;
		booked = rows.length > 0;
	} catch (error) {
		console.error(`[limits] not checked: ${error instanceof Error ? error.message : error}`);
		return;
	}
	if (!booked) throw new RequestError(refusal, 429);
}

export type FeeUse = { usedStroops: string; limitStroops: string };

/** Today's use of the fee budget for the operator console; null when the limits don't work. */
export async function feeUse(): Promise<FeeUse | null> {
	try {
		const [row] = await sql()`
			select coalesce(sum(amount), 0)::text as used from daily_usage
			where resource = 'fees' and used_at > now() - interval '1 day'`;
		return {
			usedStroops: String(row?.used ?? "0"),
			limitStroops: DAILY_LIMITS.fees.everyone.toString(),
		};
	} catch (error) {
		console.error(`[limits] unreadable: ${error instanceof Error ? error.message : error}`);
		return null;
	}
}

/** Forgets use older than a day; the daily job calls it. */
export async function forgetOldUse(): Promise<void> {
	await sql()`delete from daily_usage where used_at < now() - interval '1 day'`;
}
