import { fromHex, proveRequest } from "../../../shared/callerProof.ts";
import {
	checkReceipt,
	RECEIPT_FILE_TYPES,
	type Receipt,
	type ReceiptBook,
	type ReceiptDetails,
	type ReceiptMark,
	type ReceiptSupport,
} from "../../domain/receipts.ts";
import { ok, type Result } from "../../domain/result.ts";
import type { PersonId, RuleError } from "../../domain/rules/model.ts";
import type { KeyringReads } from "./keyringReads.ts";
import { openBytes, sealBytes } from "./privateCrypto.ts";
import type { postToServer } from "./serverRoutes.ts";

// Receipts on ancora's server (api/receipts.ts). This device encrypts the file and the details
// with the organization's key before they leave it and proves who asks with the person's own key,
// so the server stores what it can't read and answers only the people it may.

const ROUTE = "/api/receipts";

type Deps = {
	reads: Pick<KeyringReads, "epochOf" | "keysFor" | "deviceSecret">;
	post: typeof postToServer;
	failed: (message: string) => Result<never, RuleError>;
};

type StoredReceipt = {
	id: string;
	ref: string;
	by: PersonId;
	at: number;
	epoch: number;
	details: string;
};
type StoredBook = {
	marks: ReceiptMark[];
	receipts: StoredReceipt[];
	requiredSince: number | null;
};

const toBase64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");
const fromBase64 = (text: string) => new Uint8Array(Buffer.from(text, "base64"));

/** Ties a ciphertext to its receipt, so the server can't swap one for another unnoticed. */
const contextOf = (org: string, r: Pick<StoredReceipt, "id" | "ref">, part: "details" | "file") =>
	`ancora/receipt/v1/${org}/${r.ref}/${r.id}/${part}`;

async function fetchServerKey(): Promise<Uint8Array | null> {
	const response = await fetch(ROUTE).catch(() => null);
	const payload = (await response?.json().catch(() => null)) as {
		data?: { key?: string };
	} | null;
	return payload?.data?.key ? fromHex(payload.data.key) : null;
}

export function createReceiptSupport(
	deps: Deps,
	serverKeyOf: () => Promise<Uint8Array | null> = fetchServerKey,
): ReceiptSupport {
	let serverKey: Uint8Array | null = null;

	const ask = async <T>(
		person: PersonId,
		request: { action: string; org: string } & Record<string, unknown>,
		doing?: string,
	): Promise<Result<T, RuleError>> => {
		const secret = await deps.reads.deviceSecret(person);
		if (!secret) {
			return deps.failed(
				"Receipts are stored encrypted. Set up private details on this device first, under Settings.",
			);
		}
		serverKey ??= await serverKeyOf();
		if (!serverKey) {
			return deps.failed("ancora's server is unreachable right now. Try again shortly.");
		}
		const payload = JSON.stringify(request);
		return deps.post<T>(
			ROUTE,
			await proveRequest("receipts", person, secret, serverKey, payload, Date.now()),
			doing,
		);
	};

	const readDetails = async (org: string, stored: StoredReceipt, key: Uint8Array | undefined) => {
		if (!key) return null;
		try {
			const plain = await openBytes(
				fromBase64(stored.details),
				key,
				contextOf(org, stored, "details"),
			);
			return JSON.parse(new TextDecoder().decode(plain)) as ReceiptDetails;
		} catch {
			// Encrypted with a key this device doesn't hold: shown as unreadable.
			return null;
		}
	};

	const load = async (org: string, person: PersonId): Promise<Result<ReceiptBook, RuleError>> => {
		const answer = await ask<StoredBook>(person, { action: "list", org }, "Loading receipts…");
		if (!answer.ok) return answer;
		const { marks, receipts: stored, requiredSince } = answer.value;
		const keys = stored.length > 0 ? await deps.reads.keysFor(org, person) : new Map();
		const receipts = await Promise.all(
			stored.map(
				async (one): Promise<Receipt> => ({
					id: one.id,
					ref: one.ref,
					at: one.at,
					by: one.by,
					details: await readDetails(org, one, keys.get(one.epoch)),
				}),
			),
		);
		return ok({ marks, receipts, requiredSince });
	};

	const add = async (
		org: string,
		person: PersonId,
		ref: string,
		details: ReceiptDetails,
		file: Blob | null,
	): Promise<Result<void, RuleError>> => {
		const checked = checkReceipt(details, file);
		if (!checked.ok) return checked;
		const epoch = await deps.reads.epochOf(org);
		if (epoch === 0) {
			return deps.failed(
				"Receipts are stored encrypted. Turn on private details for the organization first, under Settings.",
			);
		}
		const key = (await deps.reads.keysFor(org, person)).get(epoch);
		if (!key) {
			return deps.failed(
				"This organization keeps details private, and this device can't write them yet. Set it up under Settings → Private details.",
			);
		}
		const receipt = { id: crypto.randomUUID(), ref };
		const seal = async (plain: Uint8Array, part: "details" | "file") =>
			toBase64(await sealBytes(plain, key, contextOf(org, receipt, part)));
		const answer = await ask(person, {
			action: "add",
			org,
			...receipt,
			epoch,
			details: await seal(new TextEncoder().encode(JSON.stringify(checked.value)), "details"),
			file: file ? await seal(new Uint8Array(await file.arrayBuffer()), "file") : null,
		});
		return answer.ok ? ok(undefined) : answer;
	};

	const open = async (
		org: string,
		person: PersonId,
		receipt: Receipt,
	): Promise<Result<Blob, RuleError>> => {
		const answer = await ask<{ file: string }>(
			person,
			{ action: "file", org, id: receipt.id },
			"Loading receipts…",
		);
		if (!answer.ok) return answer;
		const sealed = fromBase64(answer.value.file);
		const context = contextOf(org, receipt, "file");
		// The epoch isn't part of the receipt on screen; the right key is the one that opens it.
		for (const key of (await deps.reads.keysFor(org, person)).values()) {
			const plain = await openBytes(sealed, key, context).catch(() => null);
			if (plain) {
				// The type comes from whoever added it: one a browser might run is never kept.
				const type = receipt.details?.file?.type ?? "";
				const safe = RECEIPT_FILE_TYPES.has(type) ? type : "application/octet-stream";
				return ok(new Blob([Uint8Array.from(plain)], { type: safe }));
			}
		}
		return deps.failed("This device can't read the receipt: it lacks the key it was stored with.");
	};

	/** Reading keys can fail on a busy network; the person sees why instead of a dead button. */
	const guarded = async <T>(run: () => Promise<Result<T, RuleError>>) => {
		try {
			return await run();
		} catch (error) {
			const why = error instanceof Error ? error.message : String(error);
			return deps.failed(`Couldn't reach the receipts: ${why}`);
		}
	};

	return {
		storage: "encrypted",
		load: (org, person) => guarded(() => load(org, person)),
		add: (org, person, ref, details, file) => guarded(() => add(org, person, ref, details, file)),
		open: (org, person, receipt) => guarded(() => open(org, person, receipt)),
		setRequired: (org, person, required) =>
			guarded(async () => {
				const answer = await ask(person, { action: "require", org, required });
				return answer.ok ? ok(undefined) : answer;
			}),
	};
}
