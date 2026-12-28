import { describe, expect, it } from "vitest";
import { euros } from "../money.ts";
import { approvalFreeUpTo } from "./limits.ts";
import type { Policy, Tier } from "./model.ts";
import { templates } from "./templates.ts";

const board = [{ roleId: "board", count: 1 }];
const withTiers = (tiers: readonly Tier[]): Policy => ({ ...templates.club.policy, tiers });

describe("approvalFreeUpTo", () => {
	it("is the bound of the club template's first tier", () => {
		expect(approvalFreeUpTo(templates.club.policy)).toBe(euros(200));
	});

	it("is the highest bound when several tiers in a row need no approval", () => {
		const policy = withTiers([
			{ upTo: euros(50), approvals: [], objectionWindowHours: 0 },
			{ upTo: euros(300), approvals: [], objectionWindowHours: 24 },
			{ upTo: null, approvals: board, objectionWindowHours: 0 },
		]);
		expect(approvalFreeUpTo(policy)).toBe(euros(300));
	});

	it("is zero when the first tier already needs an approval", () => {
		const policy = withTiers([{ upTo: null, approvals: board, objectionWindowHours: 0 }]);
		expect(approvalFreeUpTo(policy)).toBe(0);
	});

	it("has no bound when no payment needs an approval", () => {
		const policy = withTiers([{ upTo: null, approvals: [], objectionWindowHours: 0 }]);
		expect(approvalFreeUpTo(policy)).toBeNull();
	});
});
