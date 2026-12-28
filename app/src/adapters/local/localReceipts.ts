import type { OrgAccount } from "../../domain/account.ts";
import {
	checkReceipt,
	keepsBooks,
	mayAddReceipt,
	type Receipt,
	type ReceiptSupport,
} from "../../domain/receipts.ts";
import { err, ok } from "../../domain/result.ts";
import { memberRank } from "../../domain/rules/approvals.ts";
import { type RuleError, ruleError } from "../../domain/rules/model.ts";
import { statementItems } from "../../domain/statement.ts";

const refused = (message: string) => err<RuleError>(ruleError("not-allowed", message));

/**
 * Receipts for sample data, in memory only: files would fill the browser's small storage, and
 * the screens say that they are gone after a reload. Same rules on who reads and adds as the
 * server's (api/_lib/receiptRules.ts).
 */
export function createLocalReceipts(deps: {
	account: (orgId: string) => OrgAccount | undefined;
	clock: () => number;
	newId: () => string;
}): ReceiptSupport {
	const stored = new Map<string, { receipt: Receipt; file: Blob | null }[]>();
	const requiredSince = new Map<string, number>();
	const receiptsOf = (orgId: string) => stored.get(orgId) ?? [];

	return {
		storage: "simulated",
		load: async (orgId, actorId) => {
			const org = deps.account(orgId)?.org;
			if (!org) return refused("This organization doesn't exist anymore. Reload the page.");
			const all = receiptsOf(orgId).map((entry) => entry.receipt);
			const readable = keepsBooks(org, actorId) ? all : all.filter((r) => r.by === actorId);
			// Later ones replace earlier ones of the same movement.
			const newest = new Map(readable.map((receipt) => [receipt.ref, receipt]));
			const marks = new Map(
				all.map((receipt) => [receipt.ref, { ref: receipt.ref, at: receipt.at }]),
			);
			return ok({
				marks: [...marks.values()],
				receipts: [...newest.values()],
				requiredSince: requiredSince.get(orgId) ?? null,
			});
		},
		add: async (orgId, actorId, ref, details, file) => {
			const account = deps.account(orgId);
			const names = { person: (id: string) => id, payee: (id: string) => id };
			const item = account && statementItems(account, names).find((i) => i.ref === ref);
			if (!account || !item || !mayAddReceipt(account.org, item, actorId)) {
				return refused("You can add receipts to your own payments only.");
			}
			const checked = checkReceipt(details, file);
			if (!checked.ok) return checked;
			const receipt = {
				id: deps.newId(),
				ref,
				at: deps.clock(),
				by: actorId,
				details: checked.value,
			};
			stored.set(orgId, [...receiptsOf(orgId), { receipt, file }]);
			return ok(undefined);
		},
		open: async (orgId, _actorId, receipt) => {
			const file = receiptsOf(orgId).find((entry) => entry.receipt.id === receipt.id)?.file;
			return file ? ok(file) : refused("This receipt has no file.");
		},
		setRequired: async (orgId, actorId, required) => {
			const org = deps.account(orgId)?.org;
			if (!org || memberRank(org, actorId) !== 0) {
				return refused("Only the organization's highest role changes this.");
			}
			if (required) requiredSince.set(orgId, deps.clock());
			else requiredSince.delete(orgId);
			return ok(undefined);
		},
	};
}
