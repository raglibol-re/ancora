import { Contract, xdr } from "@stellar/stellar-sdk";
import { withWork } from "../../domain/pendingWork.ts";
import type { DeviceSubmission } from "./deviceSubmission.ts";
import { readClaimStatus, recoveryMessage } from "./lifelineContract.ts";
import { readOrganizationsOf } from "./organizationContract.ts";
import { readContract } from "./readContract.ts";
import { address } from "./scv.ts";
import type { TestnetConfig } from "./testnetConfig.ts";

export type FinishedClaim = { successor: string | null; recovered: string[]; skipped: string[] };

/**
 * Finishes a Lifeline claim from this device (what /api/finish-recovery does on the server). It
 * needs no signature: the recovery contract checks the guardians' confirmations and the wait.
 * Organizations that don't name this recovery contract are reported as skipped.
 */
export async function finishClaimFromDevice(
	config: TestnetConfig,
	device: DeviceSubmission,
	person: string,
): Promise<FinishedClaim> {
	const status = await readClaimStatus(config, config.recoveryContract, person);
	if (!status.claim && !status.recoveredTo) {
		throw new Error("There is no open recovery for this pass.");
	}
	const recovered: string[] = [];
	const skipped: string[] = [];
	for (const org of await readOrganizationsOf(config, config.registryContract, person)) {
		const info = (await readContract(config, org, "info")) as { recovery?: unknown };
		(String(info.recovery ?? "") === config.recoveryContract ? recovered : skipped).push(org);
	}
	const call = new Contract(config.recoveryContract).call(
		"finish_claim",
		address(person),
		xdr.ScVal.scvVec(recovered.map(address)),
	);
	await withWork("Sending to Stellar…", () => device.send(call)).catch((error: unknown) => {
		throw new Error(recoveryMessage(error instanceof Error ? error.message : String(error)));
	});
	const after = await readClaimStatus(config, config.recoveryContract, person);
	return { successor: after.recoveredTo, recovered, skipped };
}
