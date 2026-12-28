import type { FeeBumpTransaction, Transaction } from "@stellar/stellar-sdk";
import { rpc } from "@stellar/stellar-sdk";

// Used by the browser (testnet adapter) and the Vercel Functions alike.

/** Why a transaction did not go through; the message is safe to show to the user. */
export class SendError extends Error {}

/** How often a dropped transaction is rebuilt and resent. */
const SUBMIT_ATTEMPTS = 3;
/**
 * How often a refused one is resent. Stellar Core queues one pending transaction per source
 * account and frees the slot when the next ledger closes (about every five seconds).
 */
const QUEUE_RETRIES = 8;
/** The inclusion-fee bid per operation, in stroops. */
export const INCLUSION_FEE = "1000000";
/** A transaction is valid this long; after that it can never apply, so resending is safe. */
export const VALID_SECONDS = 20;
const POLL_MS = 1_500;

export type ReadyTransaction = {
	transaction: Transaction | FeeBumpTransaction;
	/** End of the validity window, ms. */
	validUntil: number;
};

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Sends the transaction `build` makes and waits for the result; resolves to its hash. A refused
 * one (its sequence number was taken, or the RPC asks to try again later) and a dropped one are
 * built again with a fresh sequence number and resent. A dropped transaction is only resent once
 * its short validity window has passed, so the same action can never apply twice.
 */
export async function sendUntilApplied(
	server: Pick<rpc.Server, "sendTransaction" | "getTransaction">,
	build: () => Promise<ReadyTransaction>,
	wait: (ms: number) => Promise<void> = pause,
): Promise<string> {
	let refused = 0;
	for (let attempt = 1; ; attempt++) {
		const { transaction, validUntil } = await build();
		const sent = await server.sendTransaction(transaction);
		if (isRetryable(sent) && refused < QUEUE_RETRIES) {
			// About a ledger, with jitter so racing submissions spread out.
			refused += 1;
			attempt -= 1;
			await wait(2_500 + Math.random() * 3_500);
			continue;
		}
		if (sent.status !== "PENDING" && sent.status !== "DUPLICATE") {
			throw new SendError(
				`The network rejected the transaction (${sent.status}). Try again in a moment.`,
			);
		}
		const outcome = await awaitOutcome(server, sent.hash, validUntil, wait);
		if (outcome === "SUCCESS") return sent.hash;
		if (outcome === "FAILED") throw new SendError("The transaction failed on the network.");
		// Dropped, and past its validity window: it can no longer apply, so resend it.
		if (attempt >= SUBMIT_ATTEMPTS) {
			throw new SendError("The network didn't take the transaction. Try again in a moment.");
		}
	}
}

/** SUCCESS or FAILED as soon as known; DROPPED once the transaction's validity has expired. */
async function awaitOutcome(
	server: Pick<rpc.Server, "getTransaction">,
	hash: string,
	validUntil: number,
	wait: (ms: number) => Promise<void>,
): Promise<"SUCCESS" | "FAILED" | "DROPPED"> {
	// A few seconds past the window covers the ledger that might still include it.
	while (Date.now() < validUntil + 6_000) {
		const status = await server.getTransaction(hash);
		if (status.status === rpc.Api.GetTransactionStatus.SUCCESS) return "SUCCESS";
		if (status.status === rpc.Api.GetTransactionStatus.FAILED) return "FAILED";
		await wait(POLL_MS);
	}
	const final = await server.getTransaction(hash);
	if (final.status === rpc.Api.GetTransactionStatus.SUCCESS) return "SUCCESS";
	if (final.status === rpc.Api.GetTransactionStatus.FAILED) return "FAILED";
	return "DROPPED";
}

/** A sequence clash on the source account, or the RPC asking to try again later. */
function isRetryable(sent: rpc.Api.SendTransactionResponse): boolean {
	if (sent.status === "TRY_AGAIN_LATER") return true;
	if (sent.status !== "ERROR" || !sent.errorResult) return false;
	const result = sent.errorResult.result();
	// A fee bump reports the source account's sequence clash as its inner transaction's result.
	const code =
		result.switch().name === "txFeeBumpInnerFailed"
			? result.innerResultPair().result().result().switch().name
			: result.switch().name;
	return code === "txBadSeq";
}
