import { afterEach, describe, expect, it, vi } from "vitest";
import { devicesSubmit, refuseIfDevicesSubmit } from "./deviceSubmission.js";
import { isOrderDue, isRequestDue } from "./dueOrders.js";
import { FULL_FEE_KEY, feeKeyGrant, REFILL_FEE_KEY_BELOW } from "./feeKeyGrants.js";

afterEach(() => vi.unstubAllEnvs());

describe("who sends", () => {
	it("is the server unless the deployment says device", () => {
		for (const value of ["", "server", "DEVICE"]) {
			vi.stubEnv("VITE_SUBMIT_FROM", value);
			expect(devicesSubmit()).toBe(false);
			expect(refuseIfDevicesSubmit).not.toThrow();
		}
	});

	it("has the server refuse once devices send themselves", () => {
		vi.stubEnv("VITE_SUBMIT_FROM", "device");
		expect(refuseIfDevicesSubmit).toThrow(/your own device/);
	});
});

describe("fee money for a device", () => {
	it("fills a new or low key up and leaves the others alone", () => {
		expect(feeKeyGrant(0n)).toBe(FULL_FEE_KEY);
		expect(feeKeyGrant(REFILL_FEE_KEY_BELOW - 1n)).toBe(FULL_FEE_KEY - REFILL_FEE_KEY_BELOW + 1n);
		expect(feeKeyGrant(REFILL_FEE_KEY_BELOW)).toBeNull();
	});
});

describe("what is due", () => {
	it("counts active orders and scheduled requests whose time has come", () => {
		expect(isOrderDue({ active: true, next_at: 100n }, 100)).toBe(true);
		expect(isOrderDue({ active: true, next_at: 101n }, 100)).toBe(false);
		expect(isOrderDue({ active: false, next_at: 1n }, 100)).toBe(false);
		expect(isRequestDue({ status: ["Scheduled"], execute_after: 100n }, 100)).toBe(true);
		expect(isRequestDue({ status: ["Scheduled"], execute_after: null }, 100)).toBe(false);
		expect(isRequestDue({ status: ["Pending"], execute_after: 1n }, 100)).toBe(false);
	});
});
