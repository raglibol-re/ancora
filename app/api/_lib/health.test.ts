import { afterEach, describe, expect, it, vi } from "vitest";
import { rpcHealth } from "./health.js";
import type { ServerConfig } from "./serverConfig.js";

const getLatestLedger = vi.fn();
vi.mock("../../shared/rpcServer.js", () => ({ rpcServer: () => ({ getLatestLedger }) }));

const CONFIG = { rpcUrl: "https://soroban-testnet.stellar.org" } as ServerConfig;
const LEDGER = { sequence: 100, protocolVersion: "23" };

describe("rpcHealth", () => {
	afterEach(() => getLatestLedger.mockReset());

	it("asks once more when the RPC rejects a call quickly", async () => {
		getLatestLedger
			.mockRejectedValueOnce(new Error("preflight queue full; retry later"))
			.mockResolvedValueOnce(LEDGER);
		const health = await rpcHealth(CONFIG);
		expect(health.ok).toBe(true);
		expect(health.ledger).toBe(100);
		expect(getLatestLedger).toHaveBeenCalledTimes(2);
	});

	it("reports the RPC down when the second answer fails too", async () => {
		getLatestLedger.mockRejectedValue(new Error("preflight queue full; retry later"));
		const health = await rpcHealth(CONFIG);
		expect(health.ok).toBe(false);
		expect(health.error).toBe("preflight queue full; retry later");
		expect(getLatestLedger).toHaveBeenCalledTimes(2);
	});

	it("asks only once when the RPC answers", async () => {
		getLatestLedger.mockResolvedValue(LEDGER);
		expect((await rpcHealth(CONFIG)).ok).toBe(true);
		expect(getLatestLedger).toHaveBeenCalledTimes(1);
	});
});
