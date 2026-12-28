import type { SubmitFrom } from "../../../shared/submitFrom.ts";
import { listDeployments, testnetConfig } from "../../adapters/testnet/testnetConfig.ts";
import type { DemoMode } from "../workspace/resolveDataSource.ts";

export type AdminHealth = {
	demo: { mode: DemoMode };
	rpc: {
		ok: boolean;
		ledger: number | null;
		protocol: string | null;
		latencyMs: number;
		error?: string;
	};
	rent: { stateBytes: number; targetBytes: number; ratePerKb: number; escalated: boolean } | null;
	contracts: { label: string; id: string; ok: boolean }[];
	operator: {
		address: string;
		xlmStroops: string;
		floats: { symbol: string; token: string; stroops: string }[];
		channels: { ready: number; total: number };
	} | null;
	relayer: {
		allowedOrigins: string[];
		rpcUrl: string;
		submitFrom: SubmitFrom;
		/** Fees booked in the last day against the total for everyone; null: the limits are off. */
		feeUse: { usedStroops: string; limitStroops: string } | null;
	};
};

export class AdminError extends Error {
	readonly status: number;
	constructor(message: string, status: number) {
		super(message);
		this.status = status;
	}
}

export type DueOrdersReport = {
	organizations: number;
	due: number;
	unreadable: number;
	runs: { organization: string; orderId: number; hash?: string; error?: string }[];
};

/** Runs every due standing order now, as the daily cron would. */
export function runDueOrdersNow(passphrase: string): Promise<DueOrdersReport> {
	return adminRequest<DueOrdersReport>(passphrase, { action: "run-due-orders" });
}

async function adminRequest<T>(passphrase: string, body: Record<string, unknown>): Promise<T> {
	let response: Response;
	try {
		response = await fetch("/api/admin", {
			method: "POST",
			headers: { "Content-Type": "application/json", "X-Ancora-Admin": passphrase },
			body: JSON.stringify(body),
		});
	} catch {
		throw new AdminError("akkeri's server is unreachable right now.", 0);
	}
	const payload = (await response.json().catch(() => null)) as {
		success?: boolean;
		data?: T;
		error?: string;
	} | null;
	if (!payload?.success || payload.data === undefined) {
		throw new AdminError(
			payload?.error ?? `The request failed (${response.status}).`,
			response.status,
		);
	}
	return payload.data;
}

export function fetchAdminHealth(passphrase: string): Promise<AdminHealth> {
	return adminRequest<AdminHealth>(passphrase, {
		action: "health",
		nativeToken: testnetConfig?.nativeToken ?? null,
		contracts: testnetConfig ? listDeployments(testnetConfig) : [],
	});
}

/** Funds a throwaway account with Friendbot and merges it into the operator (about 10,000 XLM). */
export function refillXlm(
	passphrase: string,
): Promise<{ hash: string; xlmStroops: string | null }> {
	return adminRequest(passphrase, {
		action: "refill-xlm",
		nativeToken: testnetConfig?.nativeToken ?? null,
	});
}
