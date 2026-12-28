import { nativeToScVal } from "@stellar/stellar-sdk";
import { readView } from "./contracts.js";
import { dealsOf, dueMilestones } from "./dueDeals.js";
import { isOrderDue, isRequestDue } from "./dueOrders.js";
import { amountText, type Notice, sendToPerson } from "./notify.js";
import { listOrganizations } from "./organizationIndex.js";
import type { ServerConfig } from "./serverConfig.js";

// Where devices send for themselves, the daily job sends nothing to Stellar. It reminds the people
// concerned to open ancora: their device then runs what is due.

/** The job runs once a day, so what falls due before the next run is announced as well. */
const DAY_SECONDS = 86_400;

export type RemindersReport = { organizations: number; reminders: number };

type Native = Record<string, unknown>;

export async function remindOfDue(
	config: ServerConfig,
	nowSeconds = Math.floor(Date.now() / 1000),
): Promise<RemindersReport> {
	const organizations = await listOrganizations();
	const horizon = nowSeconds + DAY_SECONDS;
	let reminders = 0;
	const remind = async (people: Iterable<string>, notice: Notice) => {
		await Promise.all([...new Set(people)].map((person) => sendToPerson(person, notice)));
		reminders += 1;
	};
	for (const organization of organizations) {
		const list = async (fn: string, args = [] as Parameters<typeof readView>[3]) =>
			(await readView(config, organization, fn, args).catch(() => [])) as Native[];
		const page = [nativeToScVal(0, { type: "u32" }), nativeToScVal(50, { type: "u32" })];
		const [orders, requests, deals] = await Promise.all([
			list("standing_orders"),
			list("requests", page),
			dealsOf(config, organization),
		]);
		const dueOrders = orders.filter((order) => isOrderDue(order, horizon));
		const dueRequests = requests.filter((request) => isRequestDue(request, horizon));
		const releases = dueMilestones(
			deals.filter((deal) => String(deal.party_b) === organization),
			horizon,
		);
		if (dueOrders.length + dueRequests.length + releases.length === 0) continue;
		const info = (await readView(config, organization, "info").catch(() => null)) as Native | null;
		const title = String(info?.name ?? "ancora");
		for (const order of dueOrders) {
			await remind([String(order.by)], {
				title,
				body: `A standing order over ${amountText(config, String(order.token), order.amount)} is due today. Open ancora to send it.`,
				url: "/app",
				tag: `order-${organization}-${order.id}`,
			});
		}
		for (const request of dueRequests) {
			await remind([String(request.requester), ...(request.approvals as unknown[]).map(String)], {
				title,
				body: "An approved request can go ahead today. Open ancora to send it.",
				url: `/app/approvals/${request.id}`,
				tag: `request-${organization}-${request.id}`,
			});
		}
		if (releases.length > 0) {
			const members = await list("members");
			for (const { deal, milestone } of releases) {
				await remind(
					members.map((member) => String(member.address)),
					{
						title,
						body: "A deal payout can be released today. Open the deal in ancora to release it.",
						url: `/app/deals/${deal}`,
						tag: `deal-${deal}-${milestone}`,
					},
				);
			}
		}
	}
	return { organizations: organizations.length, reminders };
}
