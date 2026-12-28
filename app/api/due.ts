import { Contract, Keypair, nativeToScVal, StrKey } from "@stellar/stellar-sdk";
import { requireAdmin } from "./_lib/adminAuth.js";
import { isOrganization } from "./_lib/contracts.js";
import { devicesSubmit, refuseIfDevicesSubmit } from "./_lib/deviceSubmission.js";
import { runDueDeals } from "./_lib/dueDeals.js";
import { runDueOrders, runDueRequests } from "./_lib/dueOrders.js";
import { remindOfDue } from "./_lib/dueReminders.js";
import { apiHandler, RequestError, readJsonObject } from "./_lib/http.js";
import { invokeAsServer } from "./_lib/ledger.js";
import { rememberOrganization } from "./_lib/organizationIndex.js";
import { required, serverConfig } from "./_lib/serverConfig.js";
import { FEE_ESTIMATE, forgetOldUse, takeShare } from "./_lib/usageLimits.js";

// Work that was decided already and only needs someone to send it, in one function since the
// routes share their setup and time budget. The contracts let anyone do these; the operator
// only pays the fee.
// - GET: every due standing order, every request past its objection window and every deal
//   milestone past its objection period, for every known organization. Vercel's cron calls it daily with CRON_SECRET; the demo admin with the passphrase.
// - POST { organization, requestId }: execute one request whose objection window has passed.
// - POST { organization, orderId }: run one due standing order.
// - POST { organization }: add an organization to the scheduler's index.
// Where devices send for themselves (VITE_SUBMIT_FROM=device), GET reminds people instead and the
// two runs of one item are refused: the device sends them.

export const config = { maxDuration: 120 };

const runAllDue = apiHandler("GET", async (request) => {
	const secret = process.env.CRON_SECRET;
	const fromCron =
		secret !== undefined && request.headers.get("authorization") === `Bearer ${secret}`;
	if (!fromCron) requireAdmin(request, process.env.ADMIN_PASSPHRASE);
	const settings = serverConfig();
	await forgetOldUse().catch((error: unknown) =>
		console.error("[limits] cleanup", error instanceof Error ? error.message : error),
	);
	if (devicesSubmit()) return remindOfDue(settings);
	const operator = Keypair.fromSecret(required("DEPLOYER_SECRET"));
	const orders = await runDueOrders(settings, operator);
	const requests = await runDueRequests(settings, operator);
	const releases = await runDueDeals(settings, operator);
	return { ...orders, requests, releases };
});

const positive = (value: unknown): value is number =>
	typeof value === "number" && Number.isSafeInteger(value) && value >= 1;

const runOne = apiHandler("POST", async (request) => {
	const settings = serverConfig();
	const { organization, requestId, orderId } = await readJsonObject(request);
	if (typeof organization !== "string" || !StrKey.isValidContract(organization)) {
		throw new RequestError("Send the organization's address (C…).");
	}
	if (!(await isOrganization(settings, organization))) {
		throw new RequestError("That contract is not an ancora organization.", 403);
	}
	if (requestId === undefined && orderId === undefined) {
		await rememberOrganization(organization);
		return { indexed: true };
	}
	refuseIfDevicesSubmit();
	const [fn, id] = positive(requestId)
		? (["execute", requestId] as const)
		: positive(orderId)
			? (["run_standing_order", orderId] as const)
			: [null, 0];
	if (!fn) throw new RequestError("Send the request id or the standing order id.");
	await takeShare(request, "fees", FEE_ESTIMATE.runDue);
	const hash = await invokeAsServer(
		settings,
		Keypair.fromSecret(required("DEPLOYER_SECRET")),
		new Contract(organization).call(fn, nativeToScVal(id, { type: "u64" })),
	);
	return { hash };
});

export default {
	fetch(request: Request): Promise<Response> {
		return request.method === "GET" ? runAllDue.fetch(request) : runOne.fetch(request);
	},
};
