import { Asset, Keypair, Operation, StrKey } from "@stellar/stellar-sdk";
import { accountState } from "../shared/accountState.js";
import { rpcServer } from "../shared/rpcServer.js";
import { devicesSubmit } from "./_lib/deviceSubmission.js";
import { bookGrant, cancelGrant, feeKeyGrant, STROOPS_PER_XLM } from "./_lib/feeKeyGrants.js";
import { apiHandler, RequestError, readJsonObject } from "./_lib/http.js";
import { sendClassicAsServer } from "./_lib/ledger.js";
import { required, serverConfig } from "./_lib/serverConfig.js";
import { takeShare } from "./_lib/usageLimits.js";

// Gives a device's fee key the XLM it pays network fees with, and refills it when it runs low.
// The key belongs to the device alone and holds no role anywhere: it can pay for a transaction,
// never authorize one. Everything a member does is then sent by the device, not by akkeri.

export const config = { maxDuration: 120 };

const xlm = (stroops: bigint) =>
	`${stroops / STROOPS_PER_XLM}.${(stroops % STROOPS_PER_XLM).toString().padStart(7, "0")}`;

export default apiHandler("POST", async (request) => {
	const settings = serverConfig();
	if (!devicesSubmit()) throw new RequestError("This deployment doesn't use fee keys.", 404);
	const { account } = await readJsonObject(request);
	if (typeof account !== "string" || !StrKey.isValidEd25519PublicKey(account)) {
		throw new RequestError("Send the fee key's address (G…).");
	}
	const state = await accountState(rpcServer(settings.rpcUrl), account);
	const grant = feeKeyGrant(state?.balanceStroops ?? 0n);
	if (grant === null) return { grantedStroops: "0" };
	await takeShare(request, "fees", grant);
	const booking = await bookGrant(account, grant);
	if (!booking) {
		throw new RequestError(
			"akkeri's budget for network fees is used up for today. Try again tomorrow.",
			429,
		);
	}
	const amount = xlm(grant);
	try {
		const hash = await sendClassicAsServer(
			settings,
			Keypair.fromSecret(required("DEPLOYER_SECRET")),
			state
				? Operation.payment({ destination: account, asset: Asset.native(), amount })
				: Operation.createAccount({ destination: account, startingBalance: amount }),
		);
		return { grantedStroops: grant.toString(), hash };
	} catch (error) {
		// Only a definite failure frees the booking; after a lost connection the XLM may have gone out.
		if (error instanceof RequestError) await cancelGrant(booking);
		throw error;
	}
});
