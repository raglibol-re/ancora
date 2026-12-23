import { describe, expect, it, vi } from "vitest";
import { askAgainWhenBusy, BUSY_WAITS_MS } from "./rpcServer.js";

const BUSY = { data: { error: { code: -32603, message: "preflight queue full; retry later" } } };
const RESULT = { data: { result: { sequence: 100 } } };
const INVALID = { data: { error: { code: -32602, message: "invalid parameters" } } };

function clientAnswering(...answers: unknown[]) {
	const post = vi.fn();
	for (const answer of answers) {
		if (answer instanceof Error) post.mockRejectedValueOnce(answer);
		else post.mockResolvedValueOnce(answer);
	}
	const client = { post };
	const waits: number[] = [];
	askAgainWhenBusy(client, async (ms) => {
		waits.push(ms);
	});
	return { client, post, waits };
}

describe("askAgainWhenBusy", () => {
	it("asks again while the RPC says it is busy, then returns its answer", async () => {
		const { client, post, waits } = clientAnswering(BUSY, BUSY, RESULT);
		await expect(client.post("https://rpc", { method: "getLatestLedger" })).resolves.toBe(RESULT);
		expect(post).toHaveBeenCalledTimes(3);
		expect(waits).toEqual([BUSY_WAITS_MS[0], BUSY_WAITS_MS[1]]);
	});

	it("gives the busy answer back once the waits are used up", async () => {
		const answers = Array.from({ length: BUSY_WAITS_MS.length + 1 }, () => BUSY);
		const { client, post } = clientAnswering(...answers);
		await expect(client.post("https://rpc")).resolves.toBe(BUSY);
		expect(post).toHaveBeenCalledTimes(BUSY_WAITS_MS.length + 1);
	});

	it("asks again after an HTTP 429 or 503", async () => {
		const limited = Object.assign(new Error("Request failed"), { response: { status: 429 } });
		const { client, post } = clientAnswering(limited, RESULT);
		await expect(client.post("https://rpc")).resolves.toBe(RESULT);
		expect(post).toHaveBeenCalledTimes(2);
	});

	it("passes other errors and answers straight through", async () => {
		const timeout = Object.assign(new Error("timeout"), { code: "ECONNABORTED" });
		const failing = clientAnswering(timeout);
		await expect(failing.client.post("https://rpc")).rejects.toBe(timeout);
		const invalid = clientAnswering(INVALID);
		await expect(invalid.client.post("https://rpc")).resolves.toBe(INVALID);
		expect(failing.post).toHaveBeenCalledTimes(1);
		expect(invalid.post).toHaveBeenCalledTimes(1);
	});
});
