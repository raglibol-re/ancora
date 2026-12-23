import { rpc } from "@stellar/stellar-sdk";

// Used by the browser (testnet adapter) and the Vercel Functions alike.

/**
 * The SDK waits on an RPC request forever by default, so one request the public testnet RPC
 * drops would keep a step on "Sending to Stellar…" for good. After this long it fails instead
 * and the person sees an error they can retry.
 */
export const RPC_TIMEOUT_MS = 30_000;

/**
 * Pauses before asking again when the RPC says it is busy. The public testnet RPC turns calls
 * away under load ("preflight queue full; retry later"), which failed whole flows (E2E, Dec 2026).
 * About 5 s in all, well inside the browser's and the functions' patience.
 */
export const BUSY_WAITS_MS = [500, 1_500, 3_000];

const BUSY_MESSAGE = /retry later|queue full|too many requests|rate limit/i;
const BUSY_STATUS = new Set([429, 503]);

type HttpClient = rpc.Server["httpClient"];
type Post = HttpClient["post"];
type Outcome<T = unknown> = { response: { data: T } } | { error: unknown };

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Whether the RPC turned the call away for load rather than for anything in the call itself. */
export function isBusy(outcome: Outcome): boolean {
	if ("error" in outcome) {
		const status = (outcome.error as { response?: { status?: unknown } } | null)?.response?.status;
		return typeof status === "number" && BUSY_STATUS.has(status);
	}
	const data = outcome.response.data as { error?: { message?: unknown } } | null | undefined;
	const message = data?.error?.message;
	return typeof message === "string" && BUSY_MESSAGE.test(message);
}

/**
 * Makes every JSON-RPC call through `client` ask again while the RPC says it is busy. Safe for
 * sendTransaction too: a busy answer means the transaction was not accepted, and a signed
 * transaction sent twice is the same transaction (same hash), never a second payment.
 */
export function askAgainWhenBusy(
	client: Pick<HttpClient, "post">,
	wait: (ms: number) => Promise<void> = pause,
): void {
	const post: Post = client.post.bind(client);
	client.post = async <T>(url: string, data?: unknown, config?: Parameters<Post>[2]) => {
		for (let attempt = 0; ; attempt++) {
			const outcome = await post<T>(url, data, config).then(
				(response) => ({ response }),
				(error: unknown) => ({ error }),
			);
			const delay = BUSY_WAITS_MS[attempt];
			if (delay === undefined || !isBusy(outcome)) {
				if ("error" in outcome) throw outcome.error;
				return outcome.response;
			}
			await wait(delay);
		}
	};
}

/** Gives up on any request to `server` after RPC_TIMEOUT_MS and asks again while it is busy. */
export function withRpcGuards(server: rpc.Server): rpc.Server {
	server.httpClient.defaults.timeout = RPC_TIMEOUT_MS;
	askAgainWhenBusy(server.httpClient);
	return server;
}

/** A Stellar RPC client with the guards above (timeout, asking again while busy). */
export function rpcServer(url: string): rpc.Server {
	return withRpcGuards(new rpc.Server(url));
}
