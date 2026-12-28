import { describe, expect, it } from "vitest";
import type { DealSupport, PotSupport } from "../../domain/dataSource.ts";
import { depositTargets } from "./depositTargets.ts";

describe("deposit targets", () => {
	it("are the deal and pot contracts of this network, none in the sample data", () => {
		const deals = { contract: () => "CDEAL" } as DealSupport;
		const pot = { contract: () => "CPOT" } as PotSupport;
		expect(depositTargets({ deals, pot }).map((d) => d.address)).toEqual(["CDEAL", "CPOT"]);
		expect(depositTargets({ deals: null, pot: null })).toEqual([]);
	});
});
