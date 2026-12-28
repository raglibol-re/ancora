import {
	type ActivityEntry,
	type OrgAccount,
	type Payee,
	type StandingOrder,
	shortAddress,
} from "../../domain/account.ts";
import type { BudgetUse } from "../../domain/budgets.ts";
import { DEAL_ERROR_MESSAGES } from "../../domain/deals.ts";
import type { Currency } from "../../domain/money.ts";
import type { GovernanceChange } from "../../domain/rules/governance.ts";
import {
	type Asset,
	type Evaluation,
	type Org,
	type Policy,
	type Requirement,
	type Role,
	type RuleError,
	type RuleErrorCode,
	ruleError,
	type SpendingLimit,
	type TemplateId,
} from "../../domain/rules/model.ts";
import type {
	ApprovalRequest,
	PaymentRequest,
	RequestStatus,
} from "../../domain/rules/requests.ts";
import { customRole } from "../../domain/rules/roles.ts";
import { templates } from "../../domain/rules/templates.ts";
import type { Continuity } from "./continuityRead.ts";
import type { Controls } from "./controlsRead.ts";
import { mapDealAction } from "./dealCodec.ts";
import type { ChainTransfer } from "./orgHistory.ts";
import { mapPotAction } from "./pot/potCodec.ts";
import { POT_ERROR_MESSAGES } from "./pot/potErrors.ts";
import { toCents } from "./scv.ts";

// Pure mapping from the organization contract's decoded values (scValToNative output) to the
// app's domain types. Enum values arrive as ["Variant", ...fields]; numbers as number/bigint.

type Native = Record<string, unknown>;

export type OnchainSnapshot = {
	contractId: string;
	info: Native;
	policy: Native;
	assets: Native[];
	members: Native[];
	requests: Native[];
	/** Token balance per accepted token address. */
	balances: ReadonlyMap<string, bigint>;
	/** Reserve value and principal per token that has a vault. */
	reserves: ReadonlyMap<string, { value: bigint; principal: bigint }>;
	/** Spending limits by member address. */
	limits: ReadonlyMap<string, SpendingLimit>;
	/** Booked per budget category (empty for organizations built before budgets). */
	budgetUse: Readonly<Record<string, BudgetUse>>;
	/** Confirmations of held handovers, by request id. */
	escrows: ReadonlyMap<string, Native>;
	/** Token transfers in and out of the organization, from the ledger's events. */
	transfers: readonly ChainTransfer[];
	/** `standing_orders` rows; null when this organization's code has none. */
	standingOrders: readonly Native[] | null;
	/** `payees` rows (the address book); null when this organization's code has none. */
	addressBook: readonly Native[] | null;
	/** `links` rows with their `payments`; null when this organization's code has none. */
	paymentLinks: readonly Native[] | null;
	setupPhase: boolean;
	policyHash: string;
	/** `version()` of the organization's code; 0 for organizations from before that view. */
	version: number;
	/** Allowances, allowlist and exchange rates (interface 8); null for earlier code. */
	controls: Controls | null;
	/** Succession plans and seal keys (interface 9); null for earlier code. */
	continuity: Continuity | null;
};

const STATUS: Record<string, RequestStatus> = {
	Pending: "pending",
	Scheduled: "scheduled",
	Ready: "ready",
	Executed: "executed",
	Declined: "declined",
	Failed: "failed",
	Escrowed: "escrowed",
};

/** Contract error codes, in the order of the contract's `Error` enum. */
const ERROR_CODES: RuleErrorCode[] = [
	"not-a-member",
	"invalid-amount",
	"invalid-policy",
	"unknown-role",
	"already-a-member",
	"requester-cannot-approve",
	"already-approved",
	"role-cannot-approve",
	"approval-not-needed",
	"not-pending",
	"seal-not-required",
	"already-sealed",
	"cannot-decline",
	"not-ready",
	"not-in-setup-phase",
	"would-lock-account",
	"insufficient-funds",
	"not-found",
	"not-allowed",
	"invalid-policy",
	"invalid-amount",
	"unknown-asset",
	"asset-exists",
	"asset-in-use",
	"last-asset",
	"not-allowed",
	"not-allowed",
	"not-allowed",
	"invalid-limit",
	"budget-exceeded",
	"unknown-budget",
	"not-escrowed",
	"not-escrow-party",
];

export const CONTRACT_ERROR_MESSAGES: Record<number, string> = {
	1: "You're not part of this organization.",
	2: "Enter an amount above zero.",
	3: "These rules aren't valid.",
	4: "Pick one of the organization's roles.",
	5: "This person is already part of the organization.",
	6: "You created this request, so someone else has to approve it.",
	7: "You've already approved this request.",
	8: "Your role can't approve this request.",
	9: "Your approval isn't needed: the remaining approvals must come from a higher role.",
	10: "This request is no longer waiting for approvals.",
	11: "This request doesn't need the security seal.",
	12: "This request already has the security seal.",
	13: "This request can't be declined.",
	14: "This request can't be executed yet.",
	15: "This change needs approval now that your organization has enough people.",
	16: "After this change, nobody could approve large payments or changes anymore. Add someone with the required role first.",
	17: "There isn't enough money available on the account.",
	18: "This request doesn't exist.",
	19: "Only the founder can do this during setup.",
	20: "Unknown template.",
	21: "That text is too long.",
	22: "This organization doesn't hold that asset.",
	23: "The organization already accepts this asset.",
	24: "This asset still holds money or has open requests, so it can't be removed.",
	25: "An organization has to accept at least one asset.",
	26: "This asset has no Reserve yet.",
	27: "Your role can't move money between the account and the Reserve.",
	28: "Only the organization's highest role can change the logo.",
	29: "A spending limit needs an amount above zero and a period.",
	30: "This goes beyond what is left of a hard budget this period, so it isn't accepted.",
	31: "The rules have no budget with that name.",
	32: "This payment isn't a held handover waiting for confirmations.",
	33: "Only the recipient, the requester or an eligible approver can act on this handover.",
	34: "There is no standing order with this number.",
	35: "This standing order isn't due yet.",
	36: "A standing order repeats at least every hour.",
	39: "Someone still holds a role you're removing. Give them another role first.",
	40: "An organization has one to eight roles, each with its own name.",
	41: "The address book is full (200 recipients). Remove someone you no longer pay.",
	42: "Give the recipient a name.",
	43: "A batch has one to fifty payments.",
	44: "This payment link doesn't exist.",
	45: "This payment link is closed or fully paid.",
	46: "This wallet has already paid this link.",
	47: "A newer akkeri release was published after this upgrade was proposed. Propose the upgrade to the newest release.",
	48: "The Stellar Registry didn't confirm an akkeri release. Try again in a moment.",
	49: "The organization only pays recipients on its allowlist. Ask for this recipient to be added on the Rules page.",
	50: "An allowlist holds up to 100 different addresses.",
	51: "That exchange-rate service didn't answer. Try again later.",
	52: "The deal couldn't be read. Check the deal number and try again.",
	53: "The deal didn't accept this step; it may have moved on. Reload to see where it stands.",
	54: "Only the successor named for this person can claim their position.",
	55: "This person was active recently, so their position can't be claimed yet.",
	56: "There is no open claim on this position (the person may have been active since).",
	57: "The waiting period hasn't passed yet.",
	58: "A successor is another member; the quiet period and the wait run from one minute to two years.",
	59: "This organization seals with quantum-safe keys. Create your seal key on your pass first.",
	60: "The quantum-safe signature didn't match your registered seal key. Seal from the device that holds your key.",
	37: "Only the person who set this standing order, or the top role, can stop it.",
	38: "This standing order was stopped.",
};

const variant = (value: unknown): [string, unknown[]] => {
	if (Array.isArray(value) && typeof value[0] === "string") return [value[0], value.slice(1)];
	throw new Error(`Expected an enum value, got ${JSON.stringify(value)}`);
};
const num = (value: unknown): number => Number(value);
const big = (value: unknown): bigint => BigInt(value as bigint | number | string);
const seconds = (value: unknown): number => num(value) * 1000;
const str = (value: unknown): string => String(value);

function roleOf(templateId: TemplateId | null, id: string): Role {
	const known = templateId ? templates[templateId].roles.find((r) => r.id === id) : undefined;
	return known ?? customRole(id);
}

function requirements(value: unknown): Requirement[] {
	return (value as Native[]).map((r) => ({ roleId: str(r.role), count: num(r.count) }));
}

export function mapPolicy(native: Native): Policy {
	return {
		tiers: (native.tiers as Native[]).map((tier) => ({
			upTo: tier.up_to === null || tier.up_to === undefined ? null : toCents(big(tier.up_to)),
			approvals: requirements(tier.approvals),
			objectionWindowHours: num(tier.objection_window_hours),
		})),
		sealThreshold: toCents(big(native.seal_threshold)),
		newRecipientApprovals: requirements(native.new_recipient_approvals),
		// Organizations built before budgets existed report none.
		budgets: ((native.budgets as Native[] | undefined) ?? []).map((budget) => ({
			category: str(budget.category),
			amount: toCents(big(budget.amount)),
			periodSeconds: num(budget.period_seconds),
			hard: Boolean(budget.hard),
		})),
	};
}

/** The `standing_orders` view rows; null when the organization's code predates them. */
function mapStandingOrders(rows: readonly Native[] | null): StandingOrder[] | null {
	if (rows === null) return null;
	return rows.map((row) => ({
		id: String(row.id),
		by: String(row.by),
		token: String(row.token),
		to: String(row.to),
		amount: toCents(BigInt(row.amount as bigint)),
		memo: str(row.memo),
		category: row.category === null || row.category === undefined ? null : str(row.category),
		intervalSeconds: Number(row.interval_seconds),
		nextAt: Number(row.next_at) * 1000,
		active: Boolean(row.active),
		runs: Number(row.runs),
		lastRequestId:
			row.last_request === null || row.last_request === undefined ? null : String(row.last_request),
	}));
}

/** The `budgets` view rows → what was booked per category. */
export function mapBudgetUse(rows: Native[]): Record<string, BudgetUse> {
	return Object.fromEntries(
		rows.map((row) => [
			str((row.budget as Native).category),
			{ spent: toCents(big(row.spent)), windowStart: seconds(row.window_start) },
		]),
	);
}

function mapEvaluation(native: Native): Evaluation {
	return {
		tierIndex: native.tier === null || native.tier === undefined ? null : num(native.tier),
		approvals: requirements(native.approvals),
		objectionWindowHours: num(native.objection_window_hours),
		sealRequired: Boolean(native.seal_required),
		withinLimit: Boolean(native.within_limit),
		...(native.over_budget ? { overBudget: true } : {}),
	};
}

export function mapLimit(native: Native): SpendingLimit {
	return {
		amount: toCents(big(native.amount)),
		periodSeconds: num(native.period_seconds),
		spent: toCents(big(native.spent)),
		windowStart: seconds(native.window_start),
	};
}

const currency = (value: unknown): Currency => (str(value) === "EUR" ? "EUR" : "USD");

/** Several testnet tokens call themselves "USDC"; the allowlist name tells them apart. */
export type SymbolLookup = (token: string, onchainSymbol: string) => string;

export function mapAsset(native: Native, symbolOf: SymbolLookup = (_, s) => s): Asset {
	const token = str(native.token);
	return {
		token,
		symbol: symbolOf(token, str(native.symbol)),
		currency: currency(native.currency),
		vault: native.vault ? str(native.vault) : null,
	};
}

function mapChange(value: unknown): GovernanceChange {
	const [kind, fields] = variant(value);
	switch (kind) {
		case "AddMember":
			return { type: "addMember", personId: str(fields[0]), roleId: str(fields[1]) };
		case "RemoveMember":
			return { type: "removeMember", personId: str(fields[0]) };
		case "ChangeRole":
			return { type: "changeRole", personId: str(fields[0]), roleId: str(fields[1]) };
		case "UpdatePolicy":
			return { type: "updatePolicy", policy: mapPolicy(fields[0] as Native) };
		case "AddAsset": {
			// The spec names the token and currency; the symbol is read once the asset is accepted.
			const spec = fields[0] as Native;
			return {
				type: "addAsset",
				asset: {
					token: str(spec.token),
					symbol: shortAddress(str(spec.token)),
					currency: currency(spec.currency),
					vault: spec.vault ? str(spec.vault) : null,
				},
			};
		}
		case "RemoveAsset":
			return { type: "removeAsset", token: str(fields[0]) };
		case "SetSpendingLimit":
			return {
				type: "setSpendingLimit",
				personId: str(fields[0]),
				amount: toCents(big(fields[1])),
				periodSeconds: num(fields[2]),
			};
		case "SetRoles":
			return {
				type: "setRoles",
				roles: (fields[0] as unknown[]).map((id) => customRole(str(id))),
			};
		case "SetAllowance":
			return {
				type: "setAllowance",
				personId: str(fields[0]),
				token: fields[1] ? str(fields[1]) : null,
				category: fields[2] ? str(fields[2]) : null,
				amount: toCents(big(fields[3])),
				periodSeconds: num(fields[4]),
			};
		case "SetRecipients":
			return {
				type: "setRecipients",
				rule: {
					mode: ({ Open: "open", Approve: "approve", Only: "only" } as const)[
						variant(fields[0])[0] as "Open" | "Approve" | "Only"
					],
					allowed: (fields[1] as unknown[]).map(str),
				},
			};
		case "SetFxOracle":
			return { type: "setFxOracle", oracle: fields[0] ? str(fields[0]) : null };
		case "SetSuccessor":
			return {
				type: "setSuccessor",
				personId: str(fields[0]),
				successorId: fields[1] ? str(fields[1]) : null,
				inactiveSeconds: num(fields[2]),
				waitSeconds: num(fields[3]),
			};
		case "SetSealVerifier":
			return { type: "setSealVerifier", verifier: fields[0] ? str(fields[0]) : null };
		case "Upgrade":
			return {
				type: "upgrade",
				wasmHash: Buffer.from(fields[0] as Uint8Array).toString("hex"),
				version: null,
			};
		default:
			throw new Error(`Unknown change ${kind}`);
	}
}

export function mapRequest(
	native: Native,
	now: number,
	assets: readonly Asset[] = [],
	escrow: Native | null = null,
	potAsset: string | null = null,
): ApprovalRequest {
	const createdAt = seconds(native.created_at);
	const executeAfter =
		native.execute_after === null || native.execute_after === undefined
			? null
			: seconds(native.execute_after);
	// The contract keeps "Scheduled" until someone calls execute; once the window has passed the
	// request is ready to go out.
	const status = STATUS[variant(native.status)[0]] ?? "failed";
	const base = {
		id: String(native.id),
		requesterId: str(native.requester),
		createdAt,
		evaluation: mapEvaluation(native.evaluation as Native),
		// The contract records who approved, not when; the request's creation time stands in.
		approvals: (native.approvals as unknown[]).map((who) => ({
			personId: str(who),
			at: createdAt,
		})),
		sealedBy:
			native.sealed_by === null || native.sealed_by === undefined ? null : str(native.sealed_by),
		status:
			status === "scheduled" && executeAfter !== null && executeAfter <= now ? "ready" : status,
		executeAfter,
		declinedBy:
			native.decided_by === null || native.decided_by === undefined ? null : str(native.decided_by),
		failure:
			native.failure === null || native.failure === undefined
				? null
				: failureOf(num(native.failure)),
		executionRef: null,
	};
	const [kind, fields] = variant(native.kind);
	if (kind === "Payment") {
		const payment = fields[0] as Native;
		const token = str(payment.token);
		return {
			...base,
			kind: "payment",
			token,
			currency: assets.find((a) => a.token === token)?.currency ?? "USD",
			amount: toCents(big(payment.amount)),
			recipientId: str(payment.to),
			recipientIsNew: false,
			note: str(payment.memo),
			escrow: Boolean(payment.escrow),
			escrowConfirmed: escrow
				? { recipient: Boolean(escrow.recipient_ok), sender: Boolean(escrow.sender_ok) }
				: null,
			category:
				payment.category === null || payment.category === undefined ? null : str(payment.category),
		};
	}
	if (kind === "Batch") {
		const batch = fields[0] as Native;
		const token = str(batch.token);
		const lines = (batch.lines as Native[]).map((line) => ({
			recipientId: str(line.to),
			amount: toCents(big(line.amount)),
			note: str(line.memo),
		}));
		return {
			...base,
			kind: "batch",
			token,
			currency: assets.find((a) => a.token === token)?.currency ?? "USD",
			amount: lines.reduce((sum, line) => sum + line.amount, 0),
			lines,
			recipientIsNew: false,
			note: str(batch.memo),
			category:
				batch.category === null || batch.category === undefined ? null : str(batch.category),
		};
	}
	if (kind === "Deal") {
		const call = fields[0] as Native;
		return {
			...base,
			kind: "deal",
			contract: str(call.deals),
			action: mapDealAction(call.action),
			reservedToken: call.reserved_token ? str(call.reserved_token) : null,
			reserved: toCents(big(call.reserved_amount)),
		};
	}
	if (kind === "Pot") {
		const call = fields[0] as Native;
		const token = call.reserved_token ? str(call.reserved_token) : (potAsset ?? "");
		return {
			...base,
			kind: "pot",
			contract: str(call.pot),
			action: mapPotAction(call.action),
			token,
			currency: assets.find((a) => a.token === token)?.currency ?? "USD",
			reservedToken: call.reserved_token ? str(call.reserved_token) : null,
			reserved: toCents(big(call.reserved_amount)),
		};
	}
	return { ...base, kind: "governance", change: mapChange(fields[0]) };
}

/** A failed request's reason: the organization's own error, or the deal contract's (1000 + code). */
function failureOf(code: number): RuleError {
	if (code >= 2000) {
		return ruleError(
			"not-allowed",
			POT_ERROR_MESSAGES[code - 2000] ?? "The confidential pot didn't accept this step.",
		);
	}
	if (code >= 1000) {
		return ruleError(
			"not-allowed",
			DEAL_ERROR_MESSAGES[code - 1000] ?? "The deal didn't accept this step.",
		);
	}
	return ruleError(
		ERROR_CODES[code - 1] ?? "not-allowed",
		CONTRACT_ERROR_MESSAGES[code] ?? "The change could not be applied.",
	);
}

/** Names for recipient addresses: other organizations by name, everyone else shortened. */
export type NameLookup = (address: string) => string | undefined;

export function mapOrganization(
	snapshot: OnchainSnapshot,
	nameOf: NameLookup,
	now: number = Date.now(),
	symbolOf?: SymbolLookup,
	/** The asset of akkeri's confidential pot, which pot requests are counted in. */
	potAsset: string | null = null,
): OrgAccount {
	const info = snapshot.info;
	const templateId =
		(["club", "company", "team"] as const).find((t) => t === str(info.template)) ?? null;
	const roles = (info.roles as unknown[]).map((id) => roleOf(templateId, str(id)));
	const assets = snapshot.assets.map((asset) => mapAsset(asset, symbolOf));
	const org: Org = {
		id: snapshot.contractId,
		name: str(info.name),
		templateId: templateId ?? "club",
		roles,
		members: snapshot.members.map((m) => {
			const limit = snapshot.limits.get(str(m.address));
			const allowances = snapshot.controls?.allowances.get(str(m.address));
			return {
				personId: str(m.address),
				roleId: str(m.role),
				...(limit ? { limit } : {}),
				...(allowances ? { allowances } : {}),
				...(snapshot.continuity?.sealKeyHolders.has(str(m.address)) ? { hasSealKey: true } : {}),
			};
		}),
		policy: mapPolicy(snapshot.policy),
		founderId: str(info.founder),
		setupOver: !snapshot.setupPhase,
		baseCurrency: currency(info.base_currency),
		assets,
		...(snapshot.controls
			? { recipients: snapshot.controls.recipients, fx: snapshot.controls.fx }
			: {}),
		...(snapshot.continuity
			? {
					successions: snapshot.continuity.successions,
					sealVerifier: snapshot.continuity.sealVerifier,
				}
			: {}),
	};
	const requests = snapshot.requests.map((r) =>
		mapRequest(r, now, assets, snapshot.escrows.get(String(r.id)) ?? null, potAsset),
	);
	// Saved recipients first, with the names members gave them; then anyone paid before.
	const payees = new Map<string, Payee>();
	for (const row of snapshot.addressBook ?? []) {
		const account = str(row.address);
		payees.set(account, {
			id: account,
			name: str(row.name),
			account,
			saved: true,
			note: str(row.note),
			savedBy: str(row.saved_by),
		});
	}
	const recipients = requests.flatMap((r) =>
		r.kind === "payment"
			? [r.recipientId]
			: r.kind === "batch"
				? r.lines.map((l) => l.recipientId)
				: [],
	);
	for (const recipient of recipients) {
		if (!payees.has(recipient)) {
			payees.set(recipient, {
				id: recipient,
				name: nameOf(recipient) ?? shortAddress(recipient),
				account: recipient,
			});
		}
	}
	const requestActivity: ActivityEntry[] = requests
		// A deal or pot step's money shows up as the token transfer it caused, read from the ledger.
		.filter((r) => r.status === "executed" && r.kind !== "deal" && r.kind !== "pot")
		.flatMap((r): ActivityEntry[] =>
			r.kind === "deal" || r.kind === "pot"
				? []
				: r.kind === "batch"
					? r.lines.map((line, index) => ({
							id: `req-${r.id}-${index}`,
							at: r.createdAt,
							actorId: r.requesterId,
							kind: "payment-out",
							token: r.token,
							amount: line.amount,
							payeeId: line.recipientId,
							txHash: null,
						}))
					: [
							r.kind === "payment"
								? {
										id: `req-${r.id}`,
										at: r.createdAt,
										actorId: r.requesterId,
										kind: "payment-out",
										token: r.token,
										amount: r.amount,
										payeeId: r.recipientId,
										txHash: null,
									}
								: {
										id: `req-${r.id}`,
										at: r.createdAt,
										actorId: r.requesterId,
										kind: "governance",
										change: r.change,
										viaRequest: true,
									},
						],
		);
	// What the ledger says happened: deposits, payments, Reserve moves, each with its transaction.
	const vaults = new Set(assets.flatMap((a) => (a.vault ? [a.vault] : [])));
	const chainActivity: ActivityEntry[] = snapshot.transfers.map((t) => {
		const base = { id: `evt-${t.id}`, at: t.at, txHash: t.txHash };
		const amount = toCents(t.amount);
		if (t.to === snapshot.contractId) {
			return vaults.has(t.from)
				? { ...base, actorId: null, kind: "reserve-out", token: t.token, amount }
				: { ...base, actorId: null, kind: "deposit", token: t.token, amount, from: t.from };
		}
		if (vaults.has(t.to)) {
			return { ...base, actorId: null, kind: "reserve-in", token: t.token, amount };
		}
		const request = requests.find(
			(r): r is PaymentRequest =>
				r.kind === "payment" &&
				r.status === "executed" &&
				r.token === t.token &&
				r.recipientId === t.to &&
				r.amount === amount,
		);
		return {
			...base,
			actorId: request?.requesterId ?? null,
			kind: "payment-out",
			token: t.token,
			amount,
			payeeId: request?.recipientId ?? t.to,
		};
	});
	// A payment the ledger already shows isn't listed a second time from the request list.
	const covered = new Set(
		chainActivity.flatMap((e) =>
			e.kind === "payment-out" ? [`${e.token}:${e.payeeId}:${e.amount}`] : [],
		),
	);
	const activity = [
		...chainActivity,
		...requestActivity.filter(
			(e) => e.kind !== "payment-out" || !covered.has(`${e.token}:${e.payeeId}:${e.amount}`),
		),
	].sort((a, b) => b.at - a.at);
	return {
		org,
		onchain: {
			contractId: snapshot.contractId,
			setupPhase: snapshot.setupPhase,
			policyHash: snapshot.policyHash,
			supportsRecovery: Boolean(snapshot.info.recovery),
			customRoles: snapshot.version >= 3,
			addressBook: snapshot.version >= 4,
			batches: snapshot.version >= 5,
			upgrades: snapshot.version >= 7,
			controls: snapshot.version >= 8,
			continuity: snapshot.version >= 9,
			pot: snapshot.version >= 10,
		},
		balances: assets.map((asset) => {
			const reserve = snapshot.reserves.get(asset.token);
			return {
				token: asset.token,
				balance: toCents(snapshot.balances.get(asset.token) ?? 0n),
				reserve: toCents(reserve?.value ?? 0n),
				...(reserve ? { earnings: toCents(reserve.value - reserve.principal) } : {}),
			};
		}),
		reserveRateBps: 410,
		accountNumber: null,
		logoUrl: info.logo ? str(info.logo) : null,
		payees: [...payees.values()],
		requests,
		activity,
		discussions: {},
		budgetUse: snapshot.budgetUse,
		standingOrders: mapStandingOrders(snapshot.standingOrders),
		paymentLinks:
			snapshot.paymentLinks === null
				? null
				: snapshot.paymentLinks.map((row) => ({
						id: String(row.id),
						token: str(row.token),
						amount: toCents(big(row.amount)),
						memo: str(row.memo),
						maxPayments: num(row.max_payments),
						createdBy: str(row.created_by),
						createdAt: seconds(row.created_at),
						open: Boolean(row.open),
						payments: ((row.payments as Native[] | undefined) ?? []).map((p) => ({
							payer: str(p.payer),
							at: seconds(p.at),
						})),
					})),
	};
}
