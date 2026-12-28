import { rpc, type Transaction, xdr } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SendError, sendUntilApplied, VALID_SECONDS } from "./sendTransaction.js";

type Sent = rpc.Api.SendTransactionResponse;
const { SUCCESS, FAILED, NOT_FOUND } = rpc.Api.GetTransactionStatus;

const badSequence = {
	status: "ERROR",
	hash: "x",
	errorResult: new xdr.TransactionResult({
		feeCharged: xdr.Int64.fromString("0"),
		result: xdr.TransactionResultResult.txBadSeq(),
		ext: new xdr.TransactionResultExt(0),
	}),
} as unknown as Sent;

/** A network answering `sends` one after the other; `outcomeOf` says what became of a hash. */
function network(sends: readonly Sent[], outcomeOf: (hash: string) => string) {
	let count = 0;
	return {
		sent: () => count,
		server: {
			sendTransaction: async () => sends[Math.min(count++, sends.length - 1)] as Sent,
			getTransaction: async (hash: string) =>
				({ status: outcomeOf(hash) }) as unknown as rpc.Api.GetTransactionResponse,
		},
	};
}

const pending = (hash: string) => ({ status: "PENDING", hash }) as unknown as Sent;
const build = async () => ({
	transaction: {} as Transaction,
	validUntil: Date.now() + VALID_SECONDS * 1000,
});
/** Waiting moves the clock instead of taking time. */
const wait = async (ms: number) => {
	vi.setSystemTime(Date.now() + ms);
};

describe("sendUntilApplied", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it("resolves to the hash once the transaction applied", async () => {
		const { server, sent } = network([pending("a")], () => SUCCESS);
		expect(await sendUntilApplied(server, build, wait)).toBe("a");
		expect(sent()).toBe(1);
	});

	it("builds again after a sequence clash", async () => {
		const { server, sent } = network([badSequence, pending("b")], () => SUCCESS);
		expect(await sendUntilApplied(server, build, wait)).toBe("b");
		expect(sent()).toBe(2);
	});

	it("resends a dropped transaction only after its validity window", async () => {
		const start = Date.now();
		const { server } = network([pending("lost"), pending("c")], (hash) =>
			hash === "c" ? SUCCESS : NOT_FOUND,
		);
		expect(await sendUntilApplied(server, build, wait)).toBe("c");
		expect(Date.now() - start).toBeGreaterThan(VALID_SECONDS * 1000);
	});

	it("never resends one that failed on the network", async () => {
		const { server, sent } = network([pending("d")], () => FAILED);
		await expect(sendUntilApplied(server, build, wait)).rejects.toBeInstanceOf(SendError);
		expect(sent()).toBe(1);
	});
});
