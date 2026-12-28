import type { ActivityEntry, OrgAccount } from "./account.ts";
import { paymentRef } from "./statement.ts";

type PaidOut = Extract<ActivityEntry, { kind: "payment-out" }>;

/**
 * When each payment really went out, by its statement reference. A request only knows when it was
 * asked for; the money can follow days later, after approvals. The history of transfers knows,
 * so each payment takes the first unclaimed transfer of its amount to its recipient that came
 * after it was requested. Payments without one (history not read that far) are left out.
 */
export function paymentDates(account: OrgAccount): ReadonlyMap<string, number> {
	const unclaimed = account.activity
		.filter((entry): entry is PaidOut => entry.kind === "payment-out")
		.sort((a, b) => a.at - b.at);
	const dates = new Map<string, number>();
	const claim = (ref: string, at: number, token: string, amount: number, payeeId: string) => {
		const index = unclaimed.findIndex(
			(e) => e.at >= at && e.token === token && e.amount === amount && e.payeeId === payeeId,
		);
		const [entry] = index >= 0 ? unclaimed.splice(index, 1) : [];
		if (entry) dates.set(ref, entry.at);
	};
	const requests = [...account.requests].sort((a, b) => a.createdAt - b.createdAt);
	for (const request of requests) {
		if (request.status !== "executed") continue;
		const { id, createdAt } = request;
		if (request.kind === "payment") {
			claim(paymentRef(id), createdAt, request.token, request.amount, request.recipientId);
		}
		if (request.kind === "batch") {
			request.lines.forEach((line, index) => {
				claim(paymentRef(id, index), createdAt, request.token, line.amount, line.recipientId);
			});
		}
	}
	return dates;
}
