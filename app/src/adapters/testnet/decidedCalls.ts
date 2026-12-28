import { Contract } from "@stellar/stellar-sdk";
import { withWork } from "../../domain/pendingWork.ts";
import { err, ok, type Result } from "../../domain/result.ts";
import { type RuleError, ruleError } from "../../domain/rules/model.ts";
import { deviceSubmission } from "./deviceSubmission.ts";
import { contractMessage } from "./passkeySession.ts";
import { u64 } from "./scv.ts";
import { postToServer } from "./serverRoutes.ts";
import type { TestnetConfig } from "./testnetConfig.ts";

// Calls whose decision was taken already, so the contract lets anyone send them: a due standing
// order and a request past its objection window. This device sends them, or akkeri's server does.

export type DecidedCall = { orgId: string; kind: "order" | "request"; id: string };

export async function sendDecidedCall(
	config: TestnetConfig,
	{ orgId, kind, id }: DecidedCall,
): Promise<Result<void, RuleError>> {
	const device = deviceSubmission(config);
	if (!device) {
		const sent = await postToServer("/api/due", {
			organization: orgId,
			...(kind === "order" ? { orderId: Number(id) } : { requestId: Number(id) }),
		});
		return sent.ok ? ok(undefined) : sent;
	}
	const fn = kind === "order" ? "run_standing_order" : "execute";
	try {
		await withWork("Sending to Stellar…", () =>
			device.send(new Contract(orgId).call(fn, u64(Number(id)))),
		);
		return ok(undefined);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return err(ruleError("not-allowed", contractMessage(message)));
	}
}
