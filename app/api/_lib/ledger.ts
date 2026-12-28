import {
	Account,
	type Keypair,
	Operation,
	rpc,
	type Transaction,
	TransactionBuilder,
	xdr,
} from "@stellar/stellar-sdk";
import { rpcServer } from "../../shared/rpcServer.js";
import {
	INCLUSION_FEE,
	SendError,
	sendUntilApplied,
	VALID_SECONDS,
} from "../../shared/sendTransaction.js";
import { SIMULATION_SOURCE } from "../../shared/tokenBalance.js";
import { pickChannel } from "./channels.js";
import { RequestError } from "./http.js";
import type { ServerConfig } from "./serverConfig.js";

/** Simulates a host function with its auth entries; returns the minimum resource fee. */
export async function simulatedResourceFee(
	config: ServerConfig,
	func: xdr.HostFunction,
	auth: xdr.SorobanAuthorizationEntry[],
): Promise<bigint> {
	const tx = new TransactionBuilder(new Account(SIMULATION_SOURCE, "0"), {
		fee: "100",
		networkPassphrase: config.networkPassphrase,
	})
		.addOperation(Operation.invokeHostFunction({ func, auth }))
		.setTimeout(30)
		.build();
	const simulation = await rpcServer(config.rpcUrl).simulateTransaction(tx);
	if (!rpc.Api.isSimulationSuccess(simulation) || rpc.Api.isSimulationRestore(simulation)) {
		throw new RequestError("The transaction would fail on the network, so it was not sent.");
	}
	return BigInt(simulation.minResourceFee);
}

/**
 * Signs and submits a contract call from a server-held key, waiting for the result. The call
 * keeps the operator as its source (its authorization) and travels on a channel account with the
 * operator paying through a fee bump (see channels.ts), so server transactions run side by side.
 * Two picking the same channel can still clash on its sequence number; `sendUntilApplied` then
 * builds the transaction again, on another random channel.
 */
export function invokeAsServer(
	config: ServerConfig,
	signer: Keypair,
	operation: xdr.Operation,
): Promise<string> {
	const server = rpcServer(config.rpcUrl);
	return sendOnChannel(config, signer, operation, (tx) =>
		server.prepareTransaction(tx).catch((error: unknown) => {
			const detail = error instanceof Error ? error.message : String(error);
			throw new RequestError(`The network refused the transaction: ${detail.slice(0, 300)}`, 502);
		}),
	);
}

/** The same for a classic operation (creating or funding an account), which needs no simulation. */
export function sendClassicAsServer(
	config: ServerConfig,
	signer: Keypair,
	operation: xdr.Operation,
): Promise<string> {
	return sendOnChannel(config, signer, operation, async (tx) => tx);
}

async function sendOnChannel(
	config: ServerConfig,
	signer: Keypair,
	operation: xdr.Operation,
	prepare: (tx: Transaction) => Promise<Transaction>,
): Promise<string> {
	const operatorOperation = withSource(operation, signer);
	try {
		return await sendUntilApplied(rpcServer(config.rpcUrl), async () => {
			const channel = await pickChannel(config, signer);
			const tx = new TransactionBuilder(channel.account, {
				fee: INCLUSION_FEE,
				networkPassphrase: config.networkPassphrase,
			})
				.addOperation(operatorOperation)
				.setTimeout(VALID_SECONDS)
				.build();
			const prepared = await prepare(tx);
			prepared.sign(channel.keypair, signer);
			const transaction = TransactionBuilder.buildFeeBumpTransaction(
				signer,
				INCLUSION_FEE,
				prepared,
				config.networkPassphrase,
			);
			transaction.sign(signer);
			return { transaction, validUntil: Number(prepared.timeBounds?.maxTime ?? 0) * 1000 };
		});
	} catch (error) {
		throw error instanceof SendError ? new RequestError(error.message, 502) : error;
	}
}

/** A copy of the operation with the operator as its source, so its own authorization holds. */
function withSource(operation: xdr.Operation, signer: Keypair): xdr.Operation {
	const copy = xdr.Operation.fromXDR(operation.toXDR());
	copy.sourceAccount(signer.xdrMuxedAccount());
	return copy;
}
