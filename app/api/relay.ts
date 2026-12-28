import { Keypair, Operation } from "@stellar/stellar-sdk";
import { waitUntil } from "@vercel/functions";
import { refuseIfDevicesSubmit } from "./_lib/deviceSubmission.js";
import { apiHandler, RequestError, readJsonObject } from "./_lib/http.js";
import { invokeAsServer, simulatedResourceFee } from "./_lib/ledger.js";
import { notifyAfterRelay } from "./_lib/notify.js";
import { relayContext } from "./_lib/relayContext.js";
import { parseSubmission, validateSubmission } from "./_lib/relayRules.js";
import { required, serverConfig } from "./_lib/serverConfig.js";
import { takeShare } from "./_lib/usageLimits.js";

// Fee-sponsoring relayer for smart-account-kit: validate, cap the fee, then submit with the demo
// operator's key as the fee-paying source. The validation guarantees the sponsor only signs the
// envelope; every authorization in the call comes from the smart account (or the kit's deployer).
// OpenZeppelin Relayer Channels was the first choice, but its free testnet budget (100 XLM per
// key per day) can't cover current testnet resource prices (~40–50 XLM per passkey transaction).

// Testnet cap. Deploying a smart account currently costs ~20–40 XLM in resource fees, almost all
// of it rent for the account's long-lived storage (measured: ~1 KB written, ~2.7M instructions),
// far above the reference proxy's 0.1 XLM, and rising with testnet's state size. 300 XLM still
// bounds what one request can spend; the operator float is refilled by scripts/setup-testnet.sh.
const MAX_RESOURCE_FEE_STROOPS = 3_000_000_000n;

export const config = { maxDuration: 120 };

export default apiHandler("POST", async (request) => {
	refuseIfDevicesSubmit();
	const settings = serverConfig();
	const submission = parseSubmission(await readJsonObject(request));
	await validateSubmission(relayContext(settings), submission);
	const fee = await simulatedResourceFee(settings, submission.func, submission.auth);
	if (fee > MAX_RESOURCE_FEE_STROOPS) {
		throw new RequestError(
			`This transaction is too expensive to sponsor (${fee} stroops, limit ${MAX_RESOURCE_FEE_STROOPS}).`,
			413,
		);
	}
	await takeShare(request, "fees", fee);
	// Security invariant: the sponsor key is read only after validation, the fee check and the
	// caller's daily share.
	const sponsor = Keypair.fromSecret(required("DEPLOYER_SECRET"));
	const hash = await invokeAsServer(
		settings,
		sponsor,
		Operation.invokeHostFunction({ func: submission.func, auth: submission.auth }),
	);
	// Tell the people concerned (approvers, the requester, a person being recovered) after the
	// response is sent; a failed notification never affects the transaction.
	waitUntil(
		notifyAfterRelay(settings, submission.func).catch((error: unknown) => {
			console.error("[notify]", error instanceof Error ? error.message : error);
		}),
	);
	return { hash, status: "SUCCESS", transactionId: null };
});
