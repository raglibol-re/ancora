import { isOrganization, isSmartAccount } from "./contracts.js";
import type { RelayContext } from "./relayRules.js";
import type { ServerConfig } from "./serverConfig.js";

/** The contracts ancora stands behind: what the relayer pays for and what is announced. */
export function relayContext(settings: ServerConfig): RelayContext {
	const own = new Set(
		[
			settings.registryContract,
			settings.recoveryContract,
			settings.dealContract,
			settings.keyringContract,
			settings.potAuditors,
			settings.stellarRegistryContract,
		].filter((contract) => contract !== ""),
	);
	return {
		accountWasmHash: settings.accountWasmHash,
		isSmartAccount: (contractId) => isSmartAccount(settings, contractId),
		isTrustedTarget: async (contractId) =>
			own.has(contractId) ||
			(settings.orgWasmHash !== "" && (await isOrganization(settings, contractId))),
	};
}
