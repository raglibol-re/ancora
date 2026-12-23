import { Contract, Keypair, xdr } from "@stellar/stellar-sdk";
import { rpcServer } from "../../shared/rpcServer.js";
import { tokenBalance } from "../../shared/tokenBalance.js";
import { CHANNEL_COUNT, readyChannels } from "./channels.js";
import { required, type ServerConfig } from "./serverConfig.js";

// Read-only checks for the demo admin's health panel. Nothing here signs anything.

export type RpcHealth = {
	ok: boolean;
	ledger: number | null;
	protocol: string | null;
	latencyMs: number;
	/** Why the check failed, e.g. an XDR error after a protocol upgrade the SDK can't read yet. */
	error?: string;
};

// The public testnet RPC rejects single calls when busy ("preflight queue full; retry later").
// One rejection would otherwise switch every open app to sample data for the next 30 s, so a fast
// failure is asked once more; a slow one is not, to stay within the browser's 12 s wait.
const RETRY_WITHIN_MS = 4_000;
const RETRY_PAUSE_MS = 1_000;

export async function rpcHealth(config: ServerConfig): Promise<RpcHealth> {
	const first = await latestLedger(config);
	if (first.ok || first.latencyMs > RETRY_WITHIN_MS) return first;
	await new Promise((resolve) => setTimeout(resolve, RETRY_PAUSE_MS));
	return latestLedger(config);
}

async function latestLedger(config: ServerConfig): Promise<RpcHealth> {
	const started = Date.now();
	try {
		const latest = await rpcServer(config.rpcUrl).getLatestLedger();
		return {
			ok: true,
			ledger: latest.sequence,
			protocol: latest.protocolVersion,
			latencyMs: Date.now() - started,
		};
	} catch (error) {
		return {
			ok: false,
			ledger: null,
			protocol: null,
			latencyMs: Date.now() - started,
			error: error instanceof Error ? error.message : String(error),
		};
	}
}

export type RentHealth = {
	stateBytes: number;
	targetBytes: number;
	/** Current rent in stroops per KB; 1,000 is the floor (mainnet today). */
	ratePerKb: number;
	escalated: boolean;
};

/** Recomputes the protocol's rent curve from the live config, so "why are fees high" is visible. */
export async function rentHealth(config: ServerConfig): Promise<RentHealth | null> {
	try {
		const key = (
			name: "configSettingContractLedgerCostV0" | "configSettingLiveSorobanStateSizeWindow",
		) =>
			xdr.LedgerKey.configSetting(
				new xdr.LedgerKeyConfigSetting({ configSettingId: xdr.ConfigSettingId[name]() }),
			);
		const entries = (
			await rpcServer(config.rpcUrl).getLedgerEntries(
				key("configSettingContractLedgerCostV0"),
				key("configSettingLiveSorobanStateSizeWindow"),
			)
		).entries.map((entry) => entry.val.configSetting());
		const costEntry = entries.find((e) => e.switch().name === "configSettingContractLedgerCostV0");
		const windowEntry = entries.find(
			(e) => e.switch().name === "configSettingLiveSorobanStateSizeWindow",
		);
		if (!costEntry || !windowEntry) return null;
		const cost = costEntry.contractLedgerCost();
		const samples = windowEntry.liveSorobanStateSizeWindow().map((s) => Number(s.toString()));
		const stateBytes = samples.reduce((sum, n) => sum + n, 0) / samples.length;
		const targetBytes = Number(cost.sorobanStateTargetSizeBytes().toString());
		const low = Number(cost.rentFee1KbSorobanStateSizeLow().toString());
		const high = Number(cost.rentFee1KbSorobanStateSizeHigh().toString());
		const growth = Number(cost.sorobanStateRentFeeGrowthFactor().toString());
		const span = high - low;
		const ratePerKb =
			stateBytes <= targetBytes
				? Math.max(1000, low + (span * stateBytes) / targetBytes)
				: high + (growth * span * (stateBytes - targetBytes)) / targetBytes;
		return {
			stateBytes,
			targetBytes,
			ratePerKb: Math.round(ratePerKb),
			escalated: stateBytes > targetBytes,
		};
	} catch {
		return null;
	}
}

export type ContractCheck = { label: string; id: string; ok: boolean };

export async function contractsHealth(
	config: ServerConfig,
	contracts: readonly { label: string; id: string }[],
): Promise<ContractCheck[]> {
	const server = rpcServer(config.rpcUrl);
	return Promise.all(
		contracts.map(async ({ label, id }) => {
			try {
				const response = await server.getLedgerEntries(new Contract(id).getFootprint());
				return { label, id, ok: response.entries.length > 0 };
			} catch {
				return { label, id, ok: false };
			}
		}),
	);
}

export type OperatorHealth = {
	address: string;
	xlmStroops: string;
	/** Test-money float per accepted stablecoin. */
	floats: { symbol: string; token: string; stroops: string }[];
	/** Channel accounts server transactions travel on (see channels.ts). */
	channels: { ready: number; total: number };
};

/** The demo operator's floats. It pays sponsored fees and sends test money; it signs for no org. */
export async function operatorHealth(
	config: ServerConfig,
	nativeToken: string,
): Promise<OperatorHealth> {
	const operator = Keypair.fromSecret(required("DEPLOYER_SECRET"));
	const address = operator.publicKey();
	const assets = [...config.orgAssets.values()];
	const [ready, xlm, ...floats] = await Promise.all([
		readyChannels(config, operator),
		tokenBalance(config, nativeToken, address).catch(() => 0n),
		...assets.map((asset) => tokenBalance(config, asset.token, address).catch(() => 0n)),
	]);
	return {
		address,
		xlmStroops: xlm.toString(),
		channels: { ready, total: CHANNEL_COUNT },
		floats: assets.map((asset, index) => ({
			symbol: asset.symbol,
			token: asset.token,
			stroops: (floats[index] ?? 0n).toString(),
		})),
	};
}
