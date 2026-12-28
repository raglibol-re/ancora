import type { Cents, Currency } from "../money.ts";

export type RoleId = string;
export type PersonId = string;
export type TemplateId = "club" | "company" | "team";

export type Role = {
	id: RoleId;
	name: string;
	plural: string;
};

/** "count people holding roleId (or a higher-ranked role) must approve". */
export type Requirement = {
	roleId: RoleId;
	count: number;
};

export type Tier = {
	/** Inclusive upper bound; null for the last, unbounded tier. */
	upTo: Cents | null;
	approvals: readonly Requirement[];
	/** Hours between full approval and execution during which an approver can still object. */
	objectionWindowHours: number;
};

/**
 * A spending envelope per category and rolling period in the home currency. Beyond what is
 * left, a soft budget escalates a payment to the strictest tier; a hard budget refuses it.
 */
export type Budget = {
	/** Contract symbol: lowercase letters, digits, underscores. */
	category: string;
	amount: Cents;
	periodSeconds: number;
	hard: boolean;
};

export type Policy = {
	/** Ascending by upTo; the last tier is unbounded. The last tier is also the strictest. */
	tiers: readonly Tier[];
	/** Payments at or above this amount additionally need the security seal. */
	sealThreshold: Cents;
	/** Extra requirements for the first payment to a recipient, merged per role (higher count wins). */
	newRecipientApprovals: readonly Requirement[];
	/** Part of the rules, so the document hash covers them. */
	budgets: readonly Budget[];
};

/** A crew or agent allowance: up to `amount` per rolling period goes out without approvals. */
export type SpendingLimit = {
	amount: Cents;
	periodSeconds: number;
	spent: Cents;
	/** Start of the running window, ms; 0 until the first payment. */
	windowStart: number;
};

/**
 * An allowance scoped to one asset (amount in that asset's currency) and/or one budget category
 * (amount in the rules' currency). Payments inside it need no approvals.
 */
export type Allowance = SpendingLimit & { token: string | null; category: string | null };

export type Member = {
	personId: PersonId;
	roleId: RoleId;
	limit?: SpendingLimit;
	allowances?: readonly Allowance[];
	/** The member registered an ML-DSA seal key (on some device). */
	hasSealKey?: boolean;
};

/**
 * Who the organization pays: anyone; anyone, but recipients outside the list take the
 * strictest tier; or only the listed addresses.
 */
export type RecipientRule = { mode: "open" | "approve" | "only"; allowed: readonly string[] };

/**
 * Exchange rates from the organization's SEP-40 oracle: each currency's price in the oracle's
 * base, as integers with the oracle's decimals, and when each was published (ms).
 */
export type FxRates = {
	oracle: string;
	prices: Partial<Record<Currency, { price: bigint; at: number }>>;
};

/** A stablecoin the organization accepts and the fiat currency it stands for. */
export type Asset = {
	/** Token contract address on Stellar; a label in sample data. */
	token: string;
	symbol: string;
	currency: Currency;
	/** The vault the asset's Reserve earns in (DeFindex on testnet); none means no Reserve. */
	vault?: string | null;
};

export type Org = {
	id: string;
	name: string;
	templateId: TemplateId;
	/** Ordered by rank: index 0 is the highest role. */
	roles: readonly Role[];
	members: readonly Member[];
	policy: Policy;
	founderId: PersonId;
	/** The setup phase has ended for good; absent while it may still be running. */
	setupOver?: boolean;
	/** The currency the rules are written in; payments in other currencies take the strictest tier. */
	baseCurrency: Currency;
	assets: readonly Asset[];
	/** Open to every recipient when absent. */
	recipients?: RecipientRule;
	/** Rates for the tiers of payments in another currency; absent: strictest tier. */
	fx?: FxRates | null;
	/** Who takes over whose position if they go quiet (Lifeline succession). */
	successions?: readonly Succession[];
	/** The ML-DSA verifier seals are checked with; absent or null: passkey seals. */
	sealVerifier?: string | null;
};

/** A member's successor and the state of any claim (timestamps ms). */
export type Succession = {
	personId: PersonId;
	successorId: PersonId;
	inactiveSeconds: number;
	waitSeconds: number;
	lastSeen: number;
	/** When an open claim can be finished; null without a claim. */
	claimReadyAt: number | null;
};

/** What a specific request needs before it can execute. */
export type Evaluation = {
	/** Index into policy.tiers; null for governance requests, which always use the strictest tier. */
	tierIndex: number | null;
	approvals: readonly Requirement[];
	objectionWindowHours: number;
	sealRequired: boolean;
	/** The payment fit the requester's spending limit, so nothing needs approval. */
	withinLimit?: boolean;
	/** The payment goes beyond its soft budget: strictest tier, and approvers see the flag. */
	overBudget?: boolean;
};

export type RuleErrorCode =
	| "invalid-amount"
	| "invalid-policy"
	| "unknown-role"
	| "not-a-member"
	| "already-a-member"
	| "requester-cannot-approve"
	| "already-approved"
	| "role-cannot-approve"
	| "approval-not-needed"
	| "not-pending"
	| "seal-not-required"
	| "already-sealed"
	| "cannot-decline"
	| "not-ready"
	| "not-in-setup-phase"
	| "would-lock-account"
	| "insufficient-funds"
	| "not-allowed"
	| "not-found"
	| "unknown-asset"
	| "asset-exists"
	| "asset-in-use"
	| "last-asset"
	| "invalid-limit"
	| "budget-exceeded"
	| "unknown-budget"
	| "not-escrowed"
	| "not-escrow-party"
	| "role-in-use"
	| "invalid-roles";

export type RuleError = {
	code: RuleErrorCode;
	/** Plain-language message for the user: what happened and how to fix it. */
	message: string;
};

export const ruleError = (code: RuleErrorCode, message: string): RuleError => ({ code, message });
