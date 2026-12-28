import { Address, nativeToScVal, StrKey } from "@stellar/stellar-sdk";
import { callerProofKey, requireCaller } from "./_lib/callerProof.js";
import { isOrganization, readView } from "./_lib/contracts.js";
import { apiHandler, RequestError, readJsonObject } from "./_lib/http.js";
import {
	type Movement,
	mayAdd,
	movementOf,
	newReceipt,
	type Reader,
	readsEverything,
} from "./_lib/receiptRules.js";
import {
	addedSince,
	addReceipt,
	findFile,
	listMarks,
	listReceipts,
	requiredSince,
	setRequiredSince,
} from "./_lib/receiptStore.js";
import { type ServerConfig, serverConfig } from "./_lib/serverConfig.js";

// Receipts for payments, off-chain and encrypted on the device (docs/DECISIONS.md, 2026-12-28).
// Every request proves who sends it (shared/callerProof.ts); the organization contract says
// which role they hold and the keyring contract who audits.
// - GET: the public key a device needs to prove itself.
// - POST { person, at, payload, proof }: the payload names an action: list, file, add, require.

const DAY = 86_400_000;
/** An organization anyone can found must not fill the database. */
const MAX_PER_DAY = 200;

export const config = { maxDuration: 30 };

async function readerOf(settings: ServerConfig, org: string, person: string): Promise<Reader> {
	if (!(await isOrganization(settings, org))) {
		throw new RequestError("Receipts exist only on ancora organizations.", 403);
	}
	const [members, info, auditors] = (await Promise.all([
		readView(settings, org, "members"),
		readView(settings, org, "info"),
		readView(settings, settings.keyringContract, "auditors", [new Address(org).toScVal()]),
	])) as [{ address: unknown; role: unknown }[], { roles: unknown[] }, unknown[]];
	const roles = info.roles.map(String);
	const member = members.find((m) => String(m.address) === person);
	const rank = member ? roles.indexOf(String(member.role)) : -1;
	const reader = {
		person,
		rank: rank < 0 ? null : rank,
		roleCount: roles.length,
		isAuditor: auditors.some((auditor) => String(auditor) === person),
	};
	if (reader.rank === null && !reader.isAuditor) {
		throw new RequestError("Only members and auditors see an organization's receipts.", 403);
	}
	return reader;
}

/** Who asked for the payment; the contract refuses a request that doesn't exist. */
async function requesterOf(settings: ServerConfig, org: string, movement: Movement) {
	if (movement.kind === "ledger") return null;
	const request = (await readView(settings, org, "request", [
		nativeToScVal(BigInt(movement.requestId), { type: "u64" }),
	])) as { requester: unknown };
	return String(request.requester);
}

async function add(settings: ServerConfig, org: string, reader: Reader, ask: object) {
	const receipt = newReceipt(ask as Record<string, unknown>);
	const movement = movementOf(receipt.ref);
	if (!mayAdd(reader, movement, await requesterOf(settings, org, movement))) {
		throw new RequestError("You can add receipts to your own payments only.", 403);
	}
	const now = Date.now();
	if ((await addedSince(org, now - DAY)) >= MAX_PER_DAY) {
		throw new RequestError("The organization added 200 receipts today. Go on tomorrow.", 429);
	}
	await addReceipt(org, { ...receipt, by: reader.person, at: now });
	return {};
}

async function file(org: string, reader: Reader, id: unknown) {
	const found = typeof id === "string" ? await findFile(org, id) : null;
	if (!found?.file) throw new RequestError("This receipt has no file.", 404);
	if (found.by !== reader.person && !readsEverything(reader)) {
		throw new RequestError("Your role doesn't read this receipt.", 403);
	}
	return { file: found.file };
}

async function changeRule(org: string, reader: Reader, required: unknown) {
	if (reader.rank !== 0) {
		throw new RequestError("Only the organization's highest role changes this.", 403);
	}
	await setRequiredSince(org, required === true ? Date.now() : null, reader.person);
	return {};
}

async function list(org: string, reader: Reader) {
	const [marks, receipts, since] = await Promise.all([
		listMarks(org),
		listReceipts(org, readsEverything(reader) ? null : reader.person),
		requiredSince(org),
	]);
	return { marks, receipts, requiredSince: since };
}

const publicKey = apiHandler("GET", async () => ({ key: callerProofKey() }));

const act = apiHandler("POST", async (request) => {
	const settings = serverConfig();
	const { person, ask } = await requireCaller(settings, "receipts", await readJsonObject(request));
	const org = ask.org;
	if (typeof org !== "string" || !StrKey.isValidContract(org)) {
		throw new RequestError("Send the organization's address (C…).");
	}
	const reader = await readerOf(settings, org, person);
	switch (ask.action) {
		case "list":
			return list(org, reader);
		case "file":
			return file(org, reader, ask.id);
		case "add":
			return add(settings, org, reader, ask);
		case "require":
			return changeRule(org, reader, ask.required);
		default:
			throw new RequestError("Unknown action.");
	}
});

export default {
	fetch(request: Request): Promise<Response> {
		return (request.method === "GET" ? publicKey : act).fetch(request);
	},
};
