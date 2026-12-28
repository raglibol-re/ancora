import type { Asset } from "../../domain/rules/model.ts";

/**
 * Public testnet deployment IDs, written to app/.env.testnet by scripts/setup-testnet.sh and
 * bundled at build time (`vite --mode testnet`). Null when the file is missing or incomplete,
 * e.g. in unit tests; callers then stay on sample data.
 */
export type TestnetConfig = {
	rpcUrl: string;
	/** Horizon is only used to describe a recipient's trustlines; everything else goes through RPC. */
	horizonUrl: string;
	networkPassphrase: string;
	deployerAddress: string;
	usdcToken: string;
	nativeToken: string;
	defindexVault: string;
	accountWasmHash: string;
	webauthnVerifier: string;
	ed25519Verifier: string;
	thresholdPolicy: string;
	spendingLimitPolicy: string;
	relayerUrl: string;
	registryContract: string;
	orgWasmHash: string;
	/** akkeri's ML-DSA-44 verifier (OpenZeppelin external-verifier interface) for the security seal. */
	sealVerifier: string;
	/** akkeri's Lifeline recovery contract (guardians, claims, handover of positions). */
	recoveryContract: string;
	/** Base URL of the exchange-rate service used for the headline total (display only). */
	fxRatesUrl: string;
	/** "Symbol:C…:USD,…": the stablecoins an organization may accept (see parseAssetOptions). */
	orgAssets: string;
	/** Home domain of the SEP-24 anchor for bank deposits and withdrawals (the SDF test anchor). */
	anchorHomeDomain: string;
	/** The Stellar Registry's open channel on this network; empty when not configured. */
	stellarRegistryContract: string;
	/** akkeri's deal contract (milestone escrow between parties); empty keeps deals off. */
	dealContract: string;
	/** SEP-40 oracle (Reflector) an organization may adopt for exchange rates; empty keeps it off. */
	fxOracle: string;
	/** akkeri's keyring (members' encryption keys, wrapped organization keys); empty: off. */
	keyringContract: string;
	/** The confidential pot over the test USDC, its verifier and auditor registry; empty: off. */
	potContract: string;
	potVerifier: string;
	potAuditors: string;
	/** Who sends transactions: "device" for this device; empty or "server" for the relayer. */
	submitFrom: string;
};

/** Keys that may be empty without disabling the testnet. */
const OPTIONAL: ReadonlySet<keyof TestnetConfig> = new Set([
	"stellarRegistryContract",
	"dealContract",
	"fxOracle",
	"keyringContract",
	"potContract",
	"potVerifier",
	"potAuditors",
	"submitFrom",
]);

type EnvSource = Record<string, string | boolean | undefined>;

const KEYS: Record<keyof TestnetConfig, string> = {
	rpcUrl: "VITE_STELLAR_RPC_URL",
	horizonUrl: "VITE_STELLAR_HORIZON_URL",
	networkPassphrase: "VITE_STELLAR_NETWORK_PASSPHRASE",
	deployerAddress: "VITE_DEPLOYER_ADDRESS",
	usdcToken: "VITE_USDC_TOKEN",
	nativeToken: "VITE_NATIVE_TOKEN",
	defindexVault: "VITE_DEFINDEX_VAULT",
	accountWasmHash: "VITE_ACCOUNT_WASM_HASH",
	webauthnVerifier: "VITE_WEBAUTHN_VERIFIER",
	ed25519Verifier: "VITE_ED25519_VERIFIER",
	thresholdPolicy: "VITE_THRESHOLD_POLICY",
	spendingLimitPolicy: "VITE_SPENDING_LIMIT_POLICY",
	relayerUrl: "VITE_RELAYER_URL",
	registryContract: "VITE_REGISTRY_CONTRACT",
	orgWasmHash: "VITE_ORG_WASM_HASH",
	sealVerifier: "VITE_SEAL_VERIFIER",
	recoveryContract: "VITE_RECOVERY_CONTRACT",
	fxRatesUrl: "VITE_FX_RATES_URL",
	orgAssets: "VITE_ORG_ASSETS",
	anchorHomeDomain: "VITE_ANCHOR_HOME_DOMAIN",
	stellarRegistryContract: "VITE_STELLAR_REGISTRY_CONTRACT",
	dealContract: "VITE_DEAL_CONTRACT",
	fxOracle: "VITE_FX_ORACLE",
	keyringContract: "VITE_KEYRING_CONTRACT",
	potContract: "VITE_POT_CONTRACT",
	potVerifier: "VITE_POT_VERIFIER",
	potAuditors: "VITE_POT_AUDITORS",
	submitFrom: "VITE_SUBMIT_FROM",
};

export type AssetOption = Asset & { label: string };

/**
 * Parses "BlendUSDC:CAQCF…:USD:CBMVK…,USDC:CBIEL…:USD" into the assets an organization may
 * accept; the optional fourth part is the DeFindex vault its Reserve earns in.
 */
export function parseAssetOptions(spec: string): AssetOption[] {
	return spec
		.split(",")
		.map((entry) => entry.trim())
		.filter(Boolean)
		.flatMap((entry) => {
			const [symbol, token, currency, vault] = entry.split(":");
			if (!symbol || !token || (currency !== "EUR" && currency !== "USD")) return [];
			return [{ symbol, token, currency, vault: vault || null, label: `${symbol} (${currency})` }];
		});
}

export function readTestnetConfig(env: EnvSource): TestnetConfig | null {
	// Every key must be present; the asset list must parse to at least one asset.
	const entries = Object.entries(KEYS).map(
		([field, key]) => [field, typeof env[key] === "string" ? env[key] : ""] as const,
	);
	if (
		entries.some(([field, value]) => value === "" && !OPTIONAL.has(field as keyof TestnetConfig))
	) {
		return null;
	}
	const config = Object.fromEntries(entries) as TestnetConfig;
	return parseAssetOptions(config.orgAssets).length > 0 ? config : null;
}

export const testnetConfig = readTestnetConfig(import.meta.env);

/** The deployments this build is wired to, labeled for people. */
export function listDeployments(config: TestnetConfig): { label: string; id: string }[] {
	return [
		{ label: "akkeri registry (profiles, memberships)", id: config.registryContract },
		{ label: "akkeri seal verifier (ML-DSA-44, quantum-safe)", id: config.sealVerifier },
		{ label: "akkeri Lifeline recovery (guardians, claims)", id: config.recoveryContract },
		...parseAssetOptions(config.orgAssets).map((asset) => ({
			label: `${asset.symbol} token (${asset.currency})`,
			id: asset.token,
		})),
		{ label: "Reserve vault (DeFindex)", id: config.defindexVault },
		{ label: "Passkey verifier", id: config.webauthnVerifier },
		{ label: "Ed25519 verifier", id: config.ed25519Verifier },
		{ label: "Threshold policy", id: config.thresholdPolicy },
		{ label: "Spending-limit policy", id: config.spendingLimitPolicy },
		{ label: "Native XLM token", id: config.nativeToken },
	];
}
