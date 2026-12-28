import type { OrgAccount, Workspace } from "./account.ts";
import type { Deal, DealAction } from "./deals.ts";
import type { EntryKind, Reaction } from "./discussion.ts";
import type { ClaimStatus, LifelineOverview, RecoveryPlan } from "./lifeline.ts";
import type { Cents, Currency } from "./money.ts";
import type { ReceiptSupport } from "./receipts.ts";
import type { Result } from "./result.ts";
import type { GovernanceChange } from "./rules/governance.ts";
import type { Asset, PersonId, RoleId, RuleError, TemplateId } from "./rules/model.ts";
import type { PaymentRequest } from "./rules/requests.ts";

export type DataSourceKind = "sample" | "testnet";

export type PaymentInput = {
	payee: { id: string } | { name: string; account: string };
	/** The accepted asset the payment goes out in. */
	token: string;
	amount: Cents;
	note: string;
	/** Budget category the payment counts against (one of the rules' budgets). */
	category?: string | null;
	/** Secure handover: hold the money after approval until both sides confirm. */
	escrow?: boolean;
};

/** Several payments in one asset, requested together and decided once on their total. */
export type BatchInput = {
	token: string;
	lines: readonly {
		payee: { id: string } | { name: string; account: string };
		amount: Cents;
		note: string;
	}[];
	note: string;
	category?: string | null;
};

/** A standing order to set up: the payment, how often it repeats and when it starts. */
export type StandingOrderInput = {
	/** The recipient's account (Stellar address, or IBAN in sample data). */
	to: string;
	token: string;
	amount: Cents;
	note: string;
	category?: string | null;
	/** At least an hour. */
	intervalSeconds: number;
	/** First run, ms; now if in the past. */
	firstAt: number;
};

/** A held handover as its recipient sees it, without being a member of the organization. */
export type EscrowView = {
	orgName: string;
	currency: Currency;
	request: PaymentRequest;
};

export type ChangeOutcome = "applied" | "requested";

/** An asset a new organization may accept, with a label for pickers. */
export type AssetOption = Asset & { label: string };

/** The name an organization holds on the Stellar Registry, checked against the registry. */
export type RegistryNameStatus = { name: string | null; verified: boolean };

/**
 * Names on the Stellar Registry (stellar-registry/contracts): the highest role registers the
 * organization's contract under a name in the registry's open channel; ancora remembers the
 * name and verifies it against the registry on every read.
 */
export interface RegistryNameSupport {
	/** The registry channel names go into, for the UI; null when unknown. */
	channel(): string | null;
	current(orgId: string): Promise<Result<RegistryNameStatus, RuleError>>;
	isFree(name: string): Promise<Result<boolean, RuleError>>;
	register(orgId: string, actorId: PersonId, name: string): Promise<Result<void, RuleError>>;
}

/** A published release of the organization's code on the Stellar Registry. */
export type Release = { version: string; wasmHash: string };

/** The code an organization runs (hex Wasm hash) next to the latest published release. */
export type CodeStatus = { running: string; latest: Release | null };

export interface ReleaseSupport {
	/** Where releases are published, for the UI. */
	registry(): string;
	status(orgId: string): Promise<Result<CodeStatus, RuleError>>;
}

/** Where an organization stands with private details, seen from this person and device. */
export type PrivacyStatus = {
	/** The organization's current key epoch; 0 while nothing is private. */
	epoch: number;
	/** This device holds the person's encryption key, and it is the one published. */
	deviceReady: boolean;
	/** This device can read (and write) with the current epoch's key. */
	canRead: boolean;
	/** Members with a published key who don't have the current key (or have it for an old key). */
	waiting: PersonId[];
	/** Members who haven't set up private details on any device yet. */
	withoutKey: PersonId[];
	/** People outside the organization its members let read its private details. */
	auditors: PersonId[];
};

/**
 * Private details: references and discussion entries stored on-chain encrypted with the
 * organization's key, readable only by its members (and whoever they share it with).
 */
export interface PrivacySupport {
	/** The organization's current key epoch; 0 (also when unreadable) while nothing is private. */
	epoch(orgId: string): Promise<number>;
	status(orgId: string, actorId: PersonId): Promise<Result<PrivacyStatus, RuleError>>;
	/** Creates this device's encryption key for the person (or keeps it) and publishes it. */
	setUpDevice(actorId: PersonId): Promise<Result<void, RuleError>>;
	/** Opens a new key epoch (the first turns private details on) and shares it with everyone. */
	newEpoch(orgId: string, actorId: PersonId): Promise<Result<void, RuleError>>;
	/** Shares every key this device can read with the members still waiting for one. */
	shareWaiting(orgId: string, actorId: PersonId): Promise<Result<number, RuleError>>;
	/** Lets an outside person (an accountant) receive the key; share access afterwards. */
	addAuditor(orgId: string, actorId: PersonId, auditor: string): Promise<Result<void, RuleError>>;
	/** Takes an auditor off the list; renew the key so they can't read what follows. */
	removeAuditor(
		orgId: string,
		actorId: PersonId,
		auditor: string,
	): Promise<Result<void, RuleError>>;
	/** An organization as its auditor sees it: read-only, private details opened where shared. */
	audit(orgId: string, personId: PersonId): Promise<Result<OrgAccount, RuleError>>;
}

/** The keys that live only on this device, backed up and restored with a code. */
export interface DeviceKeySupport {
	/** A backup code for this device's keys of the person; null when there are none. */
	backupCode(personId: PersonId): Promise<Result<string | null, RuleError>>;
	/** Restores the person's keys on this device; says which came back. */
	restore(
		personId: PersonId,
		code: string,
	): Promise<Result<{ privateKey: boolean; sealKey: boolean }, RuleError>>;
	/**
	 * Restores the keys that were made from the person's passkey (on a device it synced to);
	 * null when the passkey or the browser can't make keys.
	 */
	restoreWithPasskey(
		personId: PersonId,
	): Promise<Result<{ privateKey: boolean; sealKey: boolean } | null, RuleError>>;
}

/** Lifeline succession inside organizations and quantum-safe seal keys. */
export interface ContinuitySupport {
	/** The ML-DSA verifier an organization names to require quantum-safe seals. */
	verifier(): string;
	/** Records that the person is still around; ends a claim on their position. */
	stillHere(orgId: string, actorId: PersonId): Promise<Result<void, RuleError>>;
	/** The named successor claims a quiet member's position. */
	claim(orgId: string, actorId: PersonId, memberId: PersonId): Promise<Result<void, RuleError>>;
	/** Hands the position over once the wait is over (anyone may). */
	finish(orgId: string, memberId: PersonId): Promise<Result<void, RuleError>>;
	/** This device's seal key for the person (public key, hex), if one was created here. */
	deviceSealKey(personId: PersonId): Promise<string | null>;
	/** Creates the person's seal key on this device (or keeps it) and registers it. */
	createSealKey(orgId: string, actorId: PersonId): Promise<Result<void, RuleError>>;
}

/** Deals with other parties (contracts/deal), taken by the organization under its rules. */
export interface DealSupport {
	/** The deal contract, for expert details. */
	contract(): string;
	/** The deals this organization takes part in, newest first. */
	list(orgId: string): Promise<Result<Deal[], RuleError>>;
	/** A step as the organization: directly during setup, otherwise a request under its rules. */
	act(
		orgId: string,
		actorId: PersonId,
		action: DealAction,
	): Promise<Result<"applied" | "requested", RuleError>>;
	/** Pays out a milestone whose objection period has passed (anyone may). */
	releaseNow(dealId: number, milestone: number): Promise<Result<void, RuleError>>;
}

/** One movement of the confidential pot as members read it. */
export type PotEntry = {
	id: string;
	at: number;
	kind: "deposit" | "withdraw" | "sent" | "received";
	amount: Cents;
	counterparty: string;
};

/** Whether a pot step ran at once (founder during setup) or waits for the rules. */
export type PotOutcome = "applied" | "requested";

/** The organization's confidential pot, seen from this person and device. */
export type PotStatus =
	/** The pot can't be used yet; `reason` says what to do. */
	| { state: "unavailable"; reason: string }
	/** Not opened: no pot account and no pot key. */
	| { state: "closed" }
	/** The pot key exists; opening the account waits for the organization's rules. */
	| { state: "opening" }
	| {
			state: "open";
			/** What can be paid or taken out, and what arrived since the last merge. */
			spendable: Cents;
			incoming: Cents;
			entries: PotEntry[];
	  }
	/** Open, but the history the network keeps doesn't reach far enough to read the balance. */
	| { state: "unreadable" };

/**
 * The organization's confidential pot (contracts/pot, preview): balances and the amounts paid
 * between pots are hidden on the network; members read them with the organization's pot key.
 * Steps that move money are requests under the organization's rules.
 */
export interface PotSupport {
	/** The pot contract and the asset it holds. */
	contract(): string;
	asset(): string;
	status(orgId: string, actorId: PersonId): Promise<Result<PotStatus, RuleError>>;
	/**
	 * Creates the pot key (kept in the keyring like private details) and opens the account. Steps
	 * run directly for the founder during setup, otherwise as requests under the rules.
	 */
	open(orgId: string, actorId: PersonId): Promise<Result<PotOutcome, RuleError>>;
	deposit(orgId: string, actorId: PersonId, amount: Cents): Promise<Result<PotOutcome, RuleError>>;
	/** Makes what arrived spendable. */
	merge(orgId: string, actorId: PersonId): Promise<Result<void, RuleError>>;
	withdraw(orgId: string, actorId: PersonId, amount: Cents): Promise<Result<PotOutcome, RuleError>>;
	/** Pays another organization's pot an amount only the two sides read. */
	pay(
		orgId: string,
		actorId: PersonId,
		to: string,
		amount: Cents,
	): Promise<Result<PotOutcome, RuleError>>;
	/**
	 * The pot's movements as `personId` reads them (a member or an auditor with access); null when
	 * the organization has no pot this device can read.
	 */
	history(account: OrgAccount, personId: PersonId): Promise<Result<PotEntry[] | null, RuleError>>;
	/** The amount of a confidential payment request, read with the pot key on this device. */
	amountOf(orgId: string, actorId: PersonId, sealed: string): Promise<Result<Cents, RuleError>>;
}

/** What a token contract says about itself, before an organization accepts it. */
export type TokenInfo = { token: string; symbol: string; name: string; decimals: number };

/** A Stellar wallet the person connected to fund an organization (Freighter, Hana, xBull, Albedo). */
export type ConnectedWallet = { address: string; walletName: string };

/**
 * Money from the person's own wallet into an organization. Wallets' plain "send" can't target a
 * contract address, so the source builds the token transfer and the wallet signs it.
 */
export interface FundingSupport {
	/**
	 * Opens the wallet picker. When called from inside a modal `<dialog>`, pass an element inside
	 * it as `container`: everything outside an open dialog is inert, so a picker mounted on the
	 * body could not be clicked.
	 */
	connectWallet(container?: HTMLElement): Promise<Result<ConnectedWallet, RuleError>>;
	disconnectWallet(): Promise<void>;
	/** What the wallet holds of `token`, in cents. */
	walletBalance(token: string, holder: string): Promise<Cents>;
	/** "USDC:GATALT…" for a classic asset, so the right trustline can be named. */
	assetName(token: string): Promise<string>;
	/** Transfers `amount` of `token` from the wallet to the organization; resolves to the tx hash. */
	depositFromWallet(
		orgId: string,
		token: string,
		from: string,
		amount: Cents,
	): Promise<Result<string, RuleError>>;
}

/** A bank deposit or withdrawal started with an anchor; `url` is the anchor's own form. */
export type AnchorSession = { id: string; url: string };

/** The anchor's record of one deposit or withdrawal, in fields the UI can show. */
export type AnchorTransaction = {
	id: string;
	kind: "deposit" | "withdrawal";
	/** SEP-24 status, e.g. "incomplete", "pending_user_transfer_start", "completed". */
	status: string;
	/** Decimal strings as the anchor reports them; null until known. */
	amountIn: string | null;
	amountOut: string | null;
	message: string | null;
	stellarTxHash: string | null;
	/** Withdrawals: the account and memo the organization must pay the anchor with. */
	withdrawTo: { account: string; memo: string } | null;
};

export type AnchorInfo = {
	homeDomain: string;
	/** Accepted tokens (contract ids) the anchor can bring in or pay out. */
	depositable: readonly string[];
	withdrawable: readonly string[];
};

/**
 * Money between a bank and Stellar through an anchor (SEP-24). The anchor hosts the bank form;
 * the person's wallet signs a challenge to prove who is asking. Deposits land in the wallet and
 * move on to the organization with `FundingSupport`; a withdrawal ends in a payment request from
 * the organization to the anchor, which then pays the bank account.
 */
export interface RampSupport {
	info(): Promise<Result<AnchorInfo, RuleError>>;
	startDeposit(token: string, wallet: string): Promise<Result<AnchorSession, RuleError>>;
	startWithdrawal(token: string, wallet: string): Promise<Result<AnchorSession, RuleError>>;
	transaction(wallet: string, id: string): Promise<Result<AnchorTransaction, RuleError>>;
}

/**
 * Lifeline recovery (see domain/lifeline.ts). Commands are signed by `actorId` where the contract
 * requires it: the person for their plan and for cancelling, a guardian for starting and
 * confirming; finishing needs no signature and is submitted by ancora's server.
 */
export interface LifelineSupport {
	overview(personId: PersonId): Promise<Result<LifelineOverview, RuleError>>;
	/** Plan and claim of any pass, for the new pass that watches its own recovery. */
	claimOf(personId: PersonId): Promise<Result<ClaimStatus, RuleError>>;
	setPlan(personId: PersonId, plan: RecoveryPlan): Promise<Result<void, RuleError>>;
	clearPlan(personId: PersonId): Promise<Result<void, RuleError>>;
	startClaim(
		personId: PersonId,
		guardianId: PersonId,
		successorId: PersonId,
	): Promise<Result<void, RuleError>>;
	approveClaim(personId: PersonId, guardianId: PersonId): Promise<Result<void, RuleError>>;
	cancelClaim(personId: PersonId): Promise<Result<void, RuleError>>;
	finishClaim(
		personId: PersonId,
	): Promise<Result<{ successor: PersonId; recovered: string[]; skipped: string[] }, RuleError>>;
}

/**
 * Discussion on approval requests. The entries are part of the workspace snapshot, but only
 * for organizations a screen asked for with `load`: they live off-chain and are read on demand.
 */
export interface DiscussionSupport {
	/**
	 * Reads the discussions of these organizations into the workspace, unless they were read a
	 * moment ago. Screens that show requests call it when they open.
	 */
	load(orgIds: readonly string[]): Promise<Result<void, RuleError>>;
	post(
		orgId: string,
		requestId: string,
		actorId: PersonId,
		entry: { kind: EntryKind; text: string },
	): Promise<Result<void, RuleError>>;
	/** Sets, changes or (null) clears the person's reaction on an entry. */
	react(
		orgId: string,
		requestId: string,
		entryId: string,
		actorId: PersonId,
		reaction: Reaction | null,
	): Promise<Result<void, RuleError>>;
	/** The requester closes a question on their request. */
	markAnswered(
		orgId: string,
		requestId: string,
		entryId: string,
		actorId: PersonId,
	): Promise<Result<void, RuleError>>;
}

/** Who the app acts as: a person's address on Stellar (their passkey-secured account). */
export type Identity = { id: PersonId; name: string | null; avatarUrl: string | null };

export type ProfileInput = { name: string; avatarUrl: string | null };

/**
 * Sign-in for sources where the person is a real on-chain identity. The passkey is the login:
 * creating one deploys the person's account; signing in reuses a passkey on this device.
 */
export interface IdentitySupport {
	/** True while a stored session is being restored after load. */
	restoring(): boolean;
	/** True while the chain is being read again behind data shown from this device's cache. */
	syncing(): boolean;
	current(): Identity | null;
	createIdentity(name: string): Promise<Result<Identity, RuleError>>;
	signIn(): Promise<Result<Identity, RuleError>>;
	signOut(): Promise<void>;
	/** Name and picture shown next to this person in every organization. */
	saveProfile(profile: ProfileInput): Promise<Result<void, RuleError>>;
	/** Stores a small picture and returns its public URL, to be saved with the profile. */
	uploadAvatar(image: Blob): Promise<Result<string, RuleError>>;
	/** How many passkeys can sign for the account (the everyday signers). */
	passkeyCount(): Promise<Result<number, RuleError>>;
	/**
	 * Creates another passkey (security key, this device, or another phone through the browser's
	 * QR flow) and adds it as a signer, signed by the current passkey.
	 */
	addPasskey(label: string): Promise<Result<void, RuleError>>;
}

/**
 * Everything the app reads and does. The sample adapter (labeled demo data) and the testnet
 * adapter implement the same contract, so features never know which one is active.
 * Every command is performed as `actorId`; implementations enforce the rules, not the UI.
 */
export interface DataSource {
	readonly kind: DataSourceKind;
	/** Null for sample data, where "Viewing as" picks the person instead of a passkey. */
	readonly identity: IdentitySupport | null;
	/** False until the Reserve runs on the DeFindex vault for this source (task 7). */
	readonly supportsReserve: boolean;
	/** The stablecoins an organization may accept on this source. */
	readonly availableAssets: readonly AssetOption[];
	/** Funding from the person's own Stellar wallet; null for sample data. */
	readonly funding: FundingSupport | null;
	/** Bank deposits and withdrawals through a Stellar anchor; null for sample data. */
	readonly ramps: RampSupport | null;
	/** Lifeline recovery: guardians, claims, handover of positions (simulated on sample data). */
	readonly lifeline: LifelineSupport;
	/** Names on the Stellar Registry; null when this source has no registry configured. */
	readonly registryNames: RegistryNameSupport | null;
	/** The organization's code releases; null when this source has no registry configured. */
	readonly releases: ReleaseSupport | null;
	/** Deals with other parties; null where there is no deal contract (sample data). */
	readonly deals: DealSupport | null;
	/**
	 * Address of the account this device pays network fees with, where it sends its transactions
	 * itself; what is due then goes out only while a member has the app open. Null where a server
	 * sends (or nothing is sent, on sample data).
	 */
	readonly feeAccount: (() => Promise<string>) | null;
	/** The SEP-40 oracle organizations may adopt for exchange rates; null where there is none. */
	readonly fxOracle: string | null;
	/** Succession claims and seal keys; null for sample data. */
	readonly continuity: ContinuitySupport | null;
	/** Private details; null for sample data and where no keyring is configured. */
	readonly privacy: PrivacySupport | null;
	/** Backup and restore of this device's keys; null for sample data. */
	readonly deviceKeys: DeviceKeySupport | null;
	/** The confidential pot (preview); null for sample data and where no pot is deployed. */
	readonly pot: PotSupport | null;
	readonly discussions: DiscussionSupport;
	/** Receipts for the bookkeeping; null where there is no keyring to encrypt them with. */
	readonly receipts: ReceiptSupport | null;
	subscribe(listener: () => void): () => void;
	getSnapshot(): Workspace;
	/** Re-reads balances and organizations from the network; a no-op for sample data. */
	refresh(): Promise<void>;

	createOrganization(input: {
		actorId: PersonId;
		name: string;
		templateId: TemplateId;
		founderRoleId: RoleId;
		/** The currency the rules are written in. */
		baseCurrency: Currency;
		/** Tokens from `availableAssets` the organization accepts from the start. */
		assets: readonly string[];
	}): Promise<Result<string, RuleError>>;

	requestPayment(
		orgId: string,
		actorId: PersonId,
		input: PaymentInput,
	): Promise<Result<string, RuleError>>;
	/** Payroll and reimbursements: one request, approved once, every line paid together. */
	requestBatch(
		orgId: string,
		actorId: PersonId,
		input: BatchInput,
	): Promise<Result<string, RuleError>>;
	approve(orgId: string, requestId: string, actorId: PersonId): Promise<Result<void, RuleError>>;
	/** One side of a secure handover confirms; with both confirmations the money goes out. */
	confirmEscrow(
		orgId: string,
		requestId: string,
		actorId: PersonId,
	): Promise<Result<void, RuleError>>;
	/** The sender's side frees the held money. */
	cancelEscrow(
		orgId: string,
		requestId: string,
		actorId: PersonId,
	): Promise<Result<void, RuleError>>;
	/** A held handover by organization and request, readable by its recipient. */
	escrowOf(orgId: string, requestId: string): Promise<Result<EscrowView, RuleError>>;
	seal(orgId: string, requestId: string, actorId: PersonId): Promise<Result<void, RuleError>>;
	decline(orgId: string, requestId: string, actorId: PersonId): Promise<Result<void, RuleError>>;

	/** Applies directly during the setup phase, otherwise creates a request. */
	proposeChange(
		orgId: string,
		actorId: PersonId,
		change: GovernanceChange,
	): Promise<Result<ChangeOutcome, RuleError>>;

	moveToReserve(
		orgId: string,
		actorId: PersonId,
		token: string,
		amount: Cents,
	): Promise<Result<void, RuleError>>;
	withdrawFromReserve(
		orgId: string,
		actorId: PersonId,
		token: string,
		amount: Cents,
	): Promise<Result<void, RuleError>>;
	setLogo(orgId: string, actorId: PersonId, logoUrl: string): Promise<Result<void, RuleError>>;

	/** Saves a recipient in the organization's address book, or updates its name and note. */
	savePayee(
		orgId: string,
		actorId: PersonId,
		payee: { account: string; name: string; note: string },
	): Promise<Result<void, RuleError>>;
	/** Removes a recipient from the address book; earlier payments stay as they are. */
	removePayee(orgId: string, actorId: PersonId, account: string): Promise<Result<void, RuleError>>;

	/** Asks for money: a link anyone can pay `maxPayments` times (once each) from their wallet. */
	createLink(
		orgId: string,
		actorId: PersonId,
		input: { token: string; amount: Cents; note: string; maxPayments: number },
	): Promise<Result<string, RuleError>>;
	/** Stops a payment link from taking more payments. */
	closeLink(orgId: string, actorId: PersonId, linkId: string): Promise<Result<void, RuleError>>;

	/** A payment repeated on a schedule; every run follows the rules like a one-off payment. */
	setStandingOrder(
		orgId: string,
		actorId: PersonId,
		input: StandingOrderInput,
	): Promise<Result<void, RuleError>>;
	/** Stops a standing order: the person who set it, or the top role. */
	cancelStandingOrder(
		orgId: string,
		actorId: PersonId,
		orderId: string,
	): Promise<Result<void, RuleError>>;
	/** Runs a due standing order now; anyone may (on testnet the operator pays the fee). */
	runStandingOrder(orgId: string, orderId: string): Promise<Result<void, RuleError>>;

	/** Sends a fully approved request whose objection window has passed. */
	executeRequest(
		orgId: string,
		requestId: string,
		actorId: PersonId,
	): Promise<Result<void, RuleError>>;
	/** Testnet money in one asset for demos: sent by the demo operator, or simulated for sample data. */
	addTestMoney(orgId: string, actorId: PersonId, token: string): Promise<Result<void, RuleError>>;
	/**
	 * Whether `recipient` can receive `token` right now (on Stellar: the address exists and holds
	 * a trustline for exactly that asset). Sample data accepts everything.
	 */
	canReceive(token: string, recipient: string): Promise<Result<void, RuleError>>;
	/**
	 * Describes any Stellar asset by contract address (C…) or classic CODE:ISSUER, so an
	 * organization can accept tokens beyond the operator's list.
	 */
	inspectToken(reference: string): Promise<Result<TokenInfo, RuleError>>;
}
