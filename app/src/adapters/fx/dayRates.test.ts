import { describe, expect, it } from "vitest";
import { dayRates } from "./dayRates.ts";

const rateOn = dayRates({ "2026-12-23": { EUR: 0.921 }, "2026-12-24": { EUR: 0.92 } });

describe("day rates", () => {
	it("take the day's own rate, or the last one before a weekend", () => {
		expect(rateOn("2026-12-23")).toEqual({ microRate: 921_000, day: "2026-12-23" });
		expect(rateOn("2026-12-27")).toEqual({ microRate: 920_000, day: "2026-12-24" });
	});

	it("are missing before the first and more than a week after the last", () => {
		expect(rateOn("2026-12-22")).toBeNull();
		expect(rateOn("2027-01-01")).toBeNull();
	});
});
