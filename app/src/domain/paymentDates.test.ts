import { describe, expect, it } from "vitest";
import { seedWorkspace } from "../adapters/sample/seedWorkspace.ts";
import type { ActivityEntry, OrgAccount } from "./account.ts";
import { paymentDates } from "./paymentDates.ts";

const now = Date.UTC(2026, 11, 28);
const club = seedWorkspace(now).accounts.find((a) => a.org.id === "tejo-rowing");
const request = club?.requests.find((r) => r.id === "req-repairs");
if (!club || request?.kind !== "payment") throw new Error("sample payment missing");

const sent = (id: string, at: number): ActivityEntry => ({
	id,
	at,
	actorId: null,
	kind: "payment-out",
	token: request.token,
	amount: request.amount,
	payeeId: request.recipientId,
	txHash: "hash",
});
const datesOf = (requests: OrgAccount["requests"], activity: ActivityEntry[]) =>
	paymentDates({ ...club, requests, activity });

describe("payment dates", () => {
	it("come from the transfer after the request, not from the request", () => {
		const paid = request.createdAt + 5 * 86_400_000;
		const dates = datesOf([request], [sent("e1", paid), sent("e0", request.createdAt - 1)]);
		expect(dates.get("pay-req-repairs")).toBe(paid);
	});

	it("give two equal payments a transfer each", () => {
		const second = { ...request, id: "second", createdAt: request.createdAt + 10 };
		const dates = datesOf(
			[second, request],
			[sent("e2", request.createdAt + 200), sent("e1", request.createdAt + 100)],
		);
		expect(dates.get("pay-req-repairs")).toBe(request.createdAt + 100);
		expect(dates.get("pay-second")).toBe(request.createdAt + 200);
	});

	it("stay unknown when the transfer isn't in the history", () => {
		expect(datesOf([request], []).size).toBe(0);
	});
});
