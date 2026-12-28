import { rpc, type xdr } from "@stellar/stellar-sdk";
import { waitUntil } from "@vercel/functions";
import { rpcServer } from "../shared/rpcServer.js";
import { sql } from "./_lib/database.js";
import { devicesSubmit } from "./_lib/deviceSubmission.js";
import { apiHandler, RequestError, readJsonObject } from "./_lib/http.js";
import { notifyAfterRelay } from "./_lib/notify.js";
import { relayContext } from "./_lib/relayContext.js";
import { type Submission, validateSubmission } from "./_lib/relayRules.js";
import { serverConfig } from "./_lib/serverConfig.js";

// A device sent a transaction itself and says which one, so the people concerned (approvers, the
// requester, a person being recovered) hear about it. Nothing the caller claims is used: the
// transaction is read from the ledger and must be one the relayer would have accepted, which
// keeps look-alike contracts from sending notifications in an organization's name.

/** Old transactions are no news; also bounds how long a hash has to be remembered. */
const NEWS_SECONDS = 600;

export const config = { maxDuration: 60 };

export default apiHandler("POST", async (request) => {
	const settings = serverConfig();
	if (!devicesSubmit()) throw new RequestError("This deployment sends through the relayer.", 404);
	const { hash } = await readJsonObject(request);
	if (typeof hash !== "string" || !/^[0-9a-f]{64}$/.test(hash)) {
		throw new RequestError("Send the transaction's hash.");
	}
	const found = await rpcServer(settings.rpcUrl).getTransaction(hash);
	if (
		found.status !== rpc.Api.GetTransactionStatus.SUCCESS ||
		Number(found.createdAt) < Date.now() / 1000 - NEWS_SECONDS
	) {
		throw new RequestError("No recent transaction has this hash.", 404);
	}
	const submission = submissionIn(found.envelopeXdr);
	if (!submission) throw new RequestError("Only contract calls are announced.");
	await validateSubmission(relayContext(settings), submission);
	if (await firstTime(hash)) {
		waitUntil(
			notifyAfterRelay(settings, submission.func).catch((error: unknown) => {
				console.error("[notify]", error instanceof Error ? error.message : error);
			}),
		);
	}
	return { announced: true };
});

/** The single contract call of a device's transaction (never a fee bump: the device pays). */
function submissionIn(envelope: xdr.TransactionEnvelope): Submission | null {
	if (envelope.switch().name !== "envelopeTypeTx") return null;
	const [operation, ...others] = envelope.v1().tx().operations();
	const body = operation?.body();
	if (others.length > 0 || body?.switch().name !== "invokeHostFunction") return null;
	const invoke = body.invokeHostFunctionOp();
	return { func: invoke.hostFunction(), auth: invoke.auth() };
}

/** Remembers the hash; false when it was announced before, so nobody can repeat a message. */
async function firstTime(hash: string): Promise<boolean> {
	await sql()`delete from announced_transactions where announced_at < now() - interval '1 day'`;
	const rows = await sql()`
		insert into announced_transactions (hash) values (${hash})
		on conflict (hash) do nothing returning hash`;
	return rows.length > 0;
}
