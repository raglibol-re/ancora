import { type Keypair, Operation, type rpc, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import type { RelayerClient, SmartAccountKit } from "smart-account-kit";
import { type AccountState, accountState } from "../../../shared/accountState.ts";
import { rpcServer } from "../../../shared/rpcServer.ts";
import {
	INCLUSION_FEE,
	type ReadyTransaction,
	SendError,
	sendUntilApplied,
	VALID_SECONDS,
} from "../../../shared/sendTransaction.ts";
import { submitFrom } from "../../../shared/submitFrom.ts";
import { deviceFeeKey } from "./feeKey.ts";
import type { Network } from "./readContract.ts";
import type { TestnetConfig } from "./testnetConfig.ts";

// The device sends its transactions to Stellar itself instead of handing them to akkeri's
// relayer. The passkey still authorizes every action; the fee key only pays and carries the
// sequence number. akkeri's server is asked for one thing here: XLM for the fee key.

/** The network's minimum balance of an account without extras; it can't be spent on fees. */
const RESERVE_STROOPS = 10_000_000n;
/** How often a refill is looked for (the RPC's nodes aren't all at the same ledger). */
const REFILL_LOOKS = 8;
const REFILL_WAIT_MS = 1_500;

type Server = Pick<
	rpc.Server,
	"getLedgerEntries" | "prepareTransaction" | "sendTransaction" | "getTransaction"
>;

export type SubmissionDeps = {
	network: Network;
	server: Server;
	key: () => Promise<Keypair>;
	/** Asks akkeri for XLM; resolves to a message when it can't give any. */
	refill: (account: string) => Promise<string | null>;
	wait?: (ms: number) => Promise<void>;
};

export class DeviceSubmission {
	private readonly deps: SubmissionDeps;
	private readonly wait: (ms: number) => Promise<void>;
	private key: Promise<Keypair> | null = null;
	/** One after the other: they share the fee key's sequence number. */
	private last: Promise<unknown> = Promise.resolve();

	constructor(deps: SubmissionDeps) {
		this.deps = deps;
		this.wait = deps.wait ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
	}

	/** The fee key's address. */
	async account(): Promise<string> {
		return (await this.feeKey()).publicKey();
	}

	/** Sends one contract call and waits for it to apply; resolves to the transaction's hash. */
	send(operation: xdr.Operation): Promise<string> {
		const sent = this.last.then(() => this.sendNow(operation));
		this.last = sent.catch(() => undefined);
		return sent;
	}

	private feeKey(): Promise<Keypair> {
		this.key ??= this.deps.key().catch((error: unknown) => {
			this.key = null;
			throw error;
		});
		return this.key;
	}

	private async sendNow(operation: xdr.Operation): Promise<string> {
		const key = await this.feeKey();
		return sendUntilApplied(this.deps.server, () => this.build(key, operation), this.wait);
	}

	private async build(
		key: Keypair,
		operation: xdr.Operation,
		known?: AccountState,
	): Promise<ReadyTransaction> {
		const state =
			known ??
			(await accountState(this.deps.server, key.publicKey())) ??
			(await this.refilled(key, 0n));
		const unsigned = new TransactionBuilder(state.account, {
			fee: INCLUSION_FEE,
			networkPassphrase: this.deps.network.networkPassphrase,
		})
			.addOperation(operation)
			.setTimeout(VALID_SECONDS)
			.build();
		const transaction = await this.deps.server.prepareTransaction(unsigned);
		const needed = BigInt(transaction.fee) + RESERVE_STROOPS;
		if (state.balanceStroops < needed) {
			// The refill takes a ledger or two, so the transaction is built again with a new window.
			return this.build(key, operation, await this.refilled(key, state.balanceStroops, needed));
		}
		transaction.sign(key);
		return { transaction, validUntil: Number(transaction.timeBounds?.maxTime ?? 0) * 1000 };
	}

	/** Has the fee key refilled and waits until this device sees at least `needed` on it. */
	private async refilled(key: Keypair, before: bigint, needed = 0n): Promise<AccountState> {
		const refusal = await this.deps.refill(key.publicKey());
		if (refusal !== null) throw new SendError(refusal);
		for (let look = 0; look < REFILL_LOOKS; look++) {
			const state = await accountState(this.deps.server, key.publicKey());
			if (state && state.balanceStroops > before && state.balanceStroops >= needed) return state;
			await this.wait(REFILL_WAIT_MS);
		}
		throw new SendError("This device has too little for the network fee. Try again in a moment.");
	}
}

let submission: DeviceSubmission | null = null;

/** This page's submission, or null where akkeri's server sends (the default). */
export function deviceSubmission(config: TestnetConfig): DeviceSubmission | null {
	if (submitFrom(config.submitFrom) !== "device") return null;
	submission ??= new DeviceSubmission({
		network: config,
		server: rpcServer(config.rpcUrl),
		key: deviceFeeKey,
		refill: askForFeeMoney,
	});
	return submission;
}

async function askForFeeMoney(account: string): Promise<string | null> {
	const answer = await post("/api/fee-key", { account });
	if (answer?.success) return null;
	return answer?.error ?? "akkeri's server is unreachable right now. Try again shortly.";
}

/**
 * Makes the passkey kit hand its signed calls to this device instead of the relayer. The kit has
 * no setting for this; it only ever calls `relayer.send(func, auth)` with address credentials
 * (checked against 0.8.0), so an object with that method takes the relayer's place.
 */
export function sendFromDevice(kit: SmartAccountKit, device: DeviceSubmission): void {
	const relayer: Pick<RelayerClient, "send"> = {
		send: async (func, auth) => {
			try {
				const hash = await device.send(
					Operation.invokeHostFunction({
						func: xdr.HostFunction.fromXDR(func, "base64"),
						auth: auth.map((entry) => xdr.SorobanAuthorizationEntry.fromXDR(entry, "base64")),
					}),
				);
				// Best effort: akkeri tells the others about it (approvals waiting, decisions).
				void post("/api/submitted", { hash });
				return { success: true, hash };
			} catch (error) {
				return { success: false, error: error instanceof Error ? error.message : String(error) };
			}
		},
	};
	Object.defineProperty(kit, "relayer", { value: relayer, configurable: true });
}

async function post(path: string, body: Record<string, unknown>) {
	const response = await fetch(path, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	}).catch(() => null);
	return (await response?.json().catch(() => null)) as {
		success?: boolean;
		error?: string;
	} | null;
}
