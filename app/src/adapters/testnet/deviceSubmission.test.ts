import { Account, Contract, Keypair, rpc, type Transaction, xdr } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { DeviceSubmission, type SubmissionDeps } from "./deviceSubmission.ts";
import { deviceFeeKey } from "./feeKey.ts";

const XLM = 10_000_000n;
const operation = () => new Contract(contractId).call("run_standing_order");
const contractId = "CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU";

/** A network with one account whose XLM `refill` can raise; every transaction costs `cost`. */
function network(start: bigint | null, cost = 20n * XLM) {
	const key = Keypair.random();
	const state = { balance: start, sequence: 5n, refills: 0, sent: [] as Transaction[] };
	const entry = () =>
		xdr.LedgerEntryData.account(
			new xdr.AccountEntry({
				accountId: key.xdrPublicKey(),
				balance: xdr.Int64.fromString(String(state.balance)),
				seqNum: xdr.Int64.fromString(String(state.sequence)),
				numSubEntries: 0,
				inflationDest: null,
				flags: 0,
				homeDomain: "",
				thresholds: Buffer.from([1, 0, 0, 0]),
				signers: [],
				ext: new xdr.AccountEntryExt(0),
			}),
		);
	const deps: SubmissionDeps = {
		network: { rpcUrl: "", networkPassphrase: "test" },
		key: async () => key,
		refill: async () => {
			state.refills += 1;
			state.balance = 150n * XLM;
			return null;
		},
		wait: async () => undefined,
		server: {
			getLedgerEntries: async () =>
				({ entries: state.balance === null ? [] : [{ val: entry() }] }) as never,
			prepareTransaction: async (tx) =>
				Object.defineProperty(tx, "fee", { value: String(cost) }) as Transaction,
			sendTransaction: async (tx) => {
				state.sent.push(tx as Transaction);
				state.sequence += 1n;
				return { status: "PENDING", hash: `hash-${state.sent.length}` } as never;
			},
			getTransaction: async () => ({ status: rpc.Api.GetTransactionStatus.SUCCESS }) as never,
		},
	};
	return { key, state, deps };
}

describe("sending from the device", () => {
	it("pays from the fee key and signs with it alone", async () => {
		const { key, state, deps } = network(150n * XLM);
		expect(await new DeviceSubmission(deps).send(operation())).toBe("hash-1");
		const [sent] = state.sent;
		expect(sent?.source).toBe(key.publicKey());
		expect(sent?.signatures).toHaveLength(1);
		expect(state.refills).toBe(0);
	});

	it("asks for fee money when the account is new or too low", async () => {
		for (const start of [null, 5n * XLM]) {
			const { state, deps } = network(start);
			await new DeviceSubmission(deps).send(operation());
			expect(state.refills).toBe(1);
			expect(state.sent).toHaveLength(1);
		}
	});

	it("sends nothing and says why when akkeri gives no fee money", async () => {
		const { state, deps } = network(null);
		const device = new DeviceSubmission({ ...deps, refill: async () => "Used up for today." });
		await expect(device.send(operation())).rejects.toThrow("Used up for today.");
		expect(state.sent).toHaveLength(0);
	});

	it("gives up when the fee money never shows", async () => {
		const { state, deps } = network(null);
		const device = new DeviceSubmission({ ...deps, refill: async () => null });
		await expect(device.send(operation())).rejects.toThrow("too little for the network fee");
		expect(state.sent).toHaveLength(0);
	});

	it("sends one after the other, each with the next sequence number", async () => {
		const { state, deps } = network(150n * XLM);
		const device = new DeviceSubmission(deps);
		await Promise.all([device.send(operation()), device.send(operation())]);
		expect(state.sent.map((tx) => tx.sequence)).toEqual(["6", "7"]);
	});

	it("goes on after a failed one", async () => {
		const { deps } = network(150n * XLM);
		let calls = 0;
		const { prepareTransaction } = deps.server;
		deps.server.prepareTransaction = async (tx) => {
			calls += 1;
			if (calls === 1) throw new Error("simulation failed");
			return prepareTransaction(tx);
		};
		const device = new DeviceSubmission(deps);
		await expect(device.send(operation())).rejects.toThrow("simulation failed");
		expect(await device.send(operation())).toBe("hash-1");
	});
});

describe("the device's fee key", () => {
	it("is made once and read again afterwards", async () => {
		let saved: Uint8Array | null = null;
		const store = {
			read: async () => saved,
			write: async (seed: Uint8Array) => {
				saved = seed;
			},
		};
		const first = await deviceFeeKey(store);
		expect((await deviceFeeKey(store)).publicKey()).toBe(first.publicKey());
		expect(() => new Account(first.publicKey(), "0")).not.toThrow();
	});
});
