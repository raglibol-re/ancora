use soroban_sdk::{contracterror, contracttype, Address, Bytes, BytesN, String, Symbol, Vec};

/// Amounts are token minor units (7 decimals on Stellar). Policies are entered in cents and scaled.
pub const CENT: i128 = 100_000;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    NotMember = 1,
    InvalidAmount = 2,
    InvalidPolicy = 3,
    UnknownRole = 4,
    AlreadyMember = 5,
    RequesterCannotApprove = 6,
    AlreadyApproved = 7,
    RoleCannotApprove = 8,
    ApprovalNotNeeded = 9,
    NotPending = 10,
    SealNotRequired = 11,
    AlreadySealed = 12,
    CannotDecline = 13,
    NotReady = 14,
    NotInSetupPhase = 15,
    WouldLockAccount = 16,
    InsufficientFunds = 17,
    NotFound = 18,
    NotFounder = 19,
    UnknownTemplate = 20,
    TextTooLong = 21,
    UnknownAsset = 22,
    AssetExists = 23,
    AssetInUse = 24,
    LastAsset = 25,
    /// The asset has no Reserve vault.
    NoReserve = 26,
    /// Only the top role or someone who could approve the strictest tier moves money to the Reserve.
    NotTreasurer = 27,
    /// Only the top role changes the organization's profile (logo).
    NotTopRole = 28,
    /// A spending limit needs a non-negative amount and, when set, a period above zero.
    InvalidLimit = 29,
    /// The payment goes beyond what is left of a hard budget in this period.
    BudgetExceeded = 30,
    /// The rules have no budget for this category.
    UnknownBudget = 31,
    /// The request is not an escrowed payment waiting for confirmations.
    NotEscrowed = 32,
    /// Only the recipient, the requester or an eligible approver act on an escrow.
    NotEscrowParty = 33,
    /// No standing order with this id.
    UnknownOrder = 34,
    /// The standing order's next payment isn't due yet.
    OrderNotDue = 35,
    /// A standing order repeats at least hourly.
    InvalidInterval = 36,
    /// Only the member who set a standing order, or the top role, may stop it.
    NotOrderOwner = 37,
    /// The standing order was stopped.
    OrderStopped = 38,
    /// A role that still has members can't be dropped; move them to another role first.
    RoleInUse = 39,
    /// A role list needs one to eight distinct roles.
    InvalidRoles = 40,
    /// The address book is full.
    TooManyPayees = 41,
    /// A saved recipient needs a name.
    EmptyName = 42,
    /// A batch has one to fifty lines.
    InvalidBatch = 43,
    /// No payment link with this id.
    UnknownLink = 44,
    /// The payment link was closed, or has been paid as often as it allows.
    LinkClosed = 45,
    /// This payer has already paid this link.
    AlreadyPaid = 46,
    /// An upgrade must name the latest `ancora-startup-organization` release on the Stellar Registry.
    NotLatestRelease = 47,
    /// The Stellar Registry didn't answer with a published `ancora-startup-organization` release.
    ReleaseUnavailable = 48,
    /// The organization only pays recipients on its allowlist.
    RecipientNotAllowed = 49,
    /// An allowlist holds up to 100 distinct addresses.
    InvalidRecipients = 50,
    /// The exchange-rate oracle didn't answer like a SEP-40 oracle.
    OracleUnavailable = 51,
    /// The deal contract didn't answer for this deal. (When a deal action fails at execution,
    /// the request records 1000 + the deal contract's own error code.)
    DealUnavailable = 52,
    /// The deal contract refused this step (for example because the deal's status changed).
    DealRefused = 53,
    /// Only the successor named for this member may claim the position.
    NotSuccessor = 54,
    /// The member was active within their inactivity period; nothing to claim.
    StillActive = 55,
    /// No succession claim is open for this member.
    NoSuccessionClaim = 56,
    /// The succession's waiting period hasn't passed.
    SuccessionNotReady = 57,
    /// A successor must be another member; periods run from one minute to two years.
    InvalidSuccession = 58,
    /// This organization seals with ML-DSA keys: use `seal_with_key`, with a registered key.
    SealKeyRequired = 59,
    /// The ML-DSA signature doesn't match the member's registered key and this request, the key
    /// isn't a 1,312-byte ML-DSA-44 key, or the verifier doesn't answer like one.
    BadSealSignature = 60,
    /// The pot didn't answer like ancora's confidential pot (contracts/pot). (When a pot action
    /// fails at execution, the request records 2000 + the pot's own error code.)
    PotUnavailable = 61,
}

/// "count people holding `role` (or a higher-ranked role) must approve".
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Requirement {
    pub role: Symbol,
    pub count: u32,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Tier {
    /// Inclusive upper bound in token units; `None` for the last, unbounded tier.
    pub up_to: Option<i128>,
    pub approvals: Vec<Requirement>,
    pub objection_window_hours: u32,
}

/// A spending envelope for one category per rolling period, in the rules' currency. Payments
/// tagged with the category count against it. Beyond the remaining amount a soft budget
/// escalates the payment to the strictest tier and flags it; a hard budget refuses it.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Budget {
    pub category: Symbol,
    pub amount: i128,
    pub period_seconds: u64,
    pub hard: bool,
}

/// What was booked against a budget in its running window.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct BudgetUse {
    pub spent: i128,
    pub window_start: u64,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct BudgetView {
    pub budget: Budget,
    pub spent: i128,
    pub window_start: u64,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Policy {
    /// Ascending by `up_to`; the last tier is unbounded and the strictest.
    pub tiers: Vec<Tier>,
    /// Payments at or above this amount additionally need the security seal.
    pub seal_threshold: i128,
    /// Extra requirements for a first payment to a recipient, merged per role (higher count wins).
    pub new_recipient_approvals: Vec<Requirement>,
    /// Spending envelopes per category; part of the rules, so the document hash covers them.
    pub budgets: Vec<Budget>,
}

/// What a request needs before it can execute; fixed when the request is created.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Evaluation {
    /// Tier index for payments; `None` for membership and rule changes (strictest tier).
    pub tier: Option<u32>,
    pub approvals: Vec<Requirement>,
    pub objection_window_hours: u32,
    pub seal_required: bool,
    /// The payment fits the requester's spending limit, so no approval is needed.
    pub within_limit: bool,
    /// The payment goes beyond its (soft) budget: strictest tier, and approvers see the flag.
    pub over_budget: bool,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Member {
    pub address: Address,
    pub role: Symbol,
}

/// A crew or agent allowance: up to `amount` (rules' currency) per rolling `period_seconds`
/// goes out without approvals; anything beyond follows the normal rules.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct SpendingLimit {
    pub amount: i128,
    pub period_seconds: u64,
    /// Spent in the current window, which started at `window_start`.
    pub spent: i128,
    pub window_start: u64,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct MemberLimit {
    pub member: Address,
    pub limit: SpendingLimit,
}

/// An allowance scoped to one asset (amount in that token's units, any currency) and/or one
/// budget category (amount in the rules' currency). Payments inside it need no approvals.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Allowance {
    pub token: Option<Address>,
    pub category: Option<Symbol>,
    pub amount: i128,
    pub period_seconds: u64,
    /// Spent in the current window, which started at `window_start`.
    pub spent: i128,
    pub window_start: u64,
}

/// Who takes over a member's position if they go quiet (Lifeline succession).
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Succession {
    pub successor: Address,
    pub inactive_seconds: u64,
    pub wait_seconds: u64,
    /// When the plan was set; inactivity counts from here if the member never acted since.
    pub set_at: u64,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct SuccessionView {
    pub member: Address,
    pub successor: Address,
    pub inactive_seconds: u64,
    pub wait_seconds: u64,
    /// The member's last action (or when the plan was set, if later).
    pub last_seen: u64,
    /// When an open claim can be finished; `None` without a claim.
    pub claim_ready_at: Option<u64>,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct MemberAllowance {
    pub member: Address,
    pub allowance: Allowance,
}

#[contracttype]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RecipientMode {
    /// Any recipient, under the normal rules.
    Open,
    /// Recipients outside the list take the strictest tier and never fit an allowance.
    Approve,
    /// Recipients outside the list are refused.
    Only,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct RecipientRule {
    pub mode: RecipientMode,
    pub allowed: Vec<Address>,
}

/// A token the organization should accept, the fiat currency it stands for ("EUR", "USD") and,
/// optionally, the DeFindex vault its Reserve earns in.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct AssetSpec {
    pub token: Address,
    pub currency: Symbol,
    pub vault: Option<Address>,
}

/// An accepted token, with what the token contract says about itself.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Asset {
    pub token: Address,
    pub currency: Symbol,
    pub symbol: String,
    pub decimals: u32,
    pub vault: Option<Address>,
}

/// What the organization holds in one asset's Reserve: vault shares, what they are worth today,
/// and what was put in (so earnings = value - principal).
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct ReserveView {
    pub vault: Address,
    pub shares: i128,
    pub value: i128,
    pub principal: i128,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub enum Change {
    AddMember(Address, Symbol),
    RemoveMember(Address),
    ChangeRole(Address, Symbol),
    /// New rules plus the SHA-256 of their canonical policy document (see docs/ARCHITECTURE.md).
    UpdatePolicy(Policy, BytesN<32>),
    /// Accept another token.
    AddAsset(AssetSpec),
    /// Stop accepting a token; only when its balance is zero and no open request uses it.
    RemoveAsset(Address),
    /// Give a member a spending limit (amount per period, rules' currency); amount 0 removes it.
    SetSpendingLimit(Address, i128, u64),
    /// The organization's own roles, highest first, plus the SHA-256 of the rules document that
    /// names them: add roles, reorder them, drop roles nobody holds.
    SetRoles(Vec<Symbol>, BytesN<32>),
    /// Run new code: the Wasm hash of the latest `ancora-startup-organization` release published on the
    /// Stellar Registry this organization was deployed with. Approvers approve this exact hash;
    /// if a newer release appears before the change applies, it fails instead of moving on.
    Upgrade(BytesN<32>),
    /// Give a member an allowance for one asset (in its units) and/or one budget category (in
    /// the rules' currency): member, token, category, amount per period, period. Amount 0
    /// removes it. The general limit stays `SetSpendingLimit`.
    SetAllowance(Address, Option<Address>, Option<Symbol>, i128, u64),
    /// Who the organization pays: everyone, everyone but approvers see the rest at the strictest
    /// tier, or only the listed addresses.
    SetRecipients(RecipientMode, Vec<Address>),
    /// The SEP-40 oracle (Reflector) whose exchange rates set the tier of payments in another
    /// currency; `None` sends them to the strictest tier again.
    SetFxOracle(Option<Address>),
    /// Name who takes over a member's position after they were inactive for `inactive_seconds`,
    /// with `wait_seconds` for the member to object: member, successor (`None` clears),
    /// inactive seconds, wait seconds.
    SetSuccessor(Address, Option<Address>, u64, u64),
    /// The ML-DSA verifier seals must be checked with; `None` goes back to passkey seals.
    SetSealVerifier(Option<Address>),
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Payment {
    pub token: Address,
    pub to: Address,
    pub amount: i128,
    pub memo: String,
    /// The budget category this payment counts against, if any.
    pub category: Option<Symbol>,
    /// Held after approval until the recipient and the sender's side both confirm.
    pub escrow: bool,
}

/// A request for money to the organization (an invoice, a membership fee): anyone with the
/// link pays it from their own wallet; the contract records who paid and when.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct PaymentLink {
    pub id: u64,
    pub token: Address,
    pub amount: i128,
    pub memo: String,
    /// How many payments it accepts (1 for an invoice); each payer pays at most once.
    pub max_payments: u32,
    pub created_by: Address,
    pub created_at: u64,
    pub open: bool,
    pub paid_count: u32,
}

/// One payment of a payment link.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct LinkPayment {
    pub payer: Address,
    pub at: u64,
}

/// One payment inside a batch.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct BatchLine {
    pub to: Address,
    pub amount: i128,
    pub memo: String,
}

/// Several payments in one asset, decided once on their total and paid out together (payroll,
/// reimbursements): either every line goes out or none does.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Batch {
    pub token: Address,
    pub lines: Vec<BatchLine>,
    pub memo: String,
    pub category: Option<Symbol>,
}

impl Batch {
    /// The sum of the lines (each checked positive when proposed).
    pub fn total(&self) -> i128 {
        self.lines.iter().map(|line| line.amount).sum()
    }
}

// Contract types can't box their variants (no allocator); values only live during a call.
#[allow(clippy::large_enum_variant)]
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub enum RequestKind {
    Payment(Payment),
    Change(Change),
    Batch(Batch),
    /// An action in a deal with another party (contracts/deal), taken once the rules allow it.
    Deal(DealCall),
    /// An action on the organization's confidential pot (contracts/pot).
    Pot(PotCall),
}

/// A milestone as proposed in a deal's terms (same shape as `ancora_deal::MilestoneTerms`).
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct MilestoneTerms {
    pub label: String,
    pub amount: i128,
}

/// A deal's terms (same shape as `ancora_deal::DealTerms`).
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct DealTerms {
    pub asset: Address,
    pub milestones: Vec<MilestoneTerms>,
    pub objection_seconds: u64,
    pub arbiter: Option<Address>,
    pub document_hash: BytesN<32>,
}

/// What the organization does in a deal, as party A (pays) or B (delivers).
// Contract types can't box their variants (no allocator); values only live during a call.
#[allow(clippy::large_enum_variant)]
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub enum DealAction {
    /// Propose a deal to `party_b` on these terms, the organization paying.
    Create(Address, DealTerms),
    Accept(u64),
    /// Deposit the deal's total.
    Fund(u64),
    RequestRelease(u64, u32),
    ApproveRelease(u64, u32),
    Object(u64, u32),
    /// Cancel, or agree to cancel a funded deal.
    Cancel(u64),
    Dispute(u64),
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct DealCall {
    /// The deal contract (ancora's, from the app's configuration).
    pub deals: Address,
    pub action: DealAction,
    /// Set by the organization when the request is made: the token and amount it holds back
    /// for a deposit (none and 0 otherwise), released when the request executes, fails or is
    /// declined.
    pub reserved_token: Option<Address>,
    pub reserved_amount: i128,
}

#[contracttype]
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Status {
    Pending,
    Scheduled,
    Ready,
    Executed,
    Declined,
    Failed,
    /// Approved and funded, held until both the recipient and the sender's side confirm.
    Escrowed,
}

/// Who has confirmed an escrowed payment so far.
#[contracttype]
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct EscrowState {
    pub recipient_ok: bool,
    pub sender_ok: bool,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Request {
    pub id: u64,
    pub kind: RequestKind,
    pub requester: Address,
    pub created_at: u64,
    pub evaluation: Evaluation,
    pub approvals: Vec<Address>,
    pub sealed_by: Option<Address>,
    pub status: Status,
    pub execute_after: Option<u64>,
    pub decided_by: Option<Address>,
    /// Error code when execution failed (a change that no longer applies).
    pub failure: Option<u32>,
}

/// A standing order: a payment the organization repeats on a schedule. Every run is proposed
/// as a payment from `by` under the rules of that moment (spending limit, tiers, budgets), so
/// setting one up needs only the member's own signature and takes nothing past the rules.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct StandingOrder {
    pub id: u64,
    pub by: Address,
    pub token: Address,
    pub to: Address,
    pub amount: i128,
    pub memo: String,
    pub category: Option<Symbol>,
    pub interval_seconds: u64,
    /// Ledger time the next run is due; missed runs are skipped, never caught up.
    pub next_at: u64,
    pub active: bool,
    pub runs: u32,
    /// The request the last run created.
    pub last_request: Option<u64>,
}

/// A recipient saved in the organization's address book: shared by every member, so a name
/// typed once is what everybody sees when paying that address.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct PayeeEntry {
    pub address: Address,
    pub name: String,
    pub note: String,
    pub saved_by: Address,
    pub saved_at: u64,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct OrgInfo {
    pub name: String,
    pub template: Symbol,
    /// Currency the rules are written in ("EUR", "USD"). Payments in an accepted token of
    /// another currency take the strictest tier (see `rules::evaluate_payment`).
    pub base_currency: Symbol,
    pub registry: Address,
    /// ancora's Lifeline contract: the only caller of `recover_member`.
    pub recovery: Address,
    pub founder: Address,
    /// Highest role first.
    pub roles: Vec<Symbol>,
    pub created_at: u64,
    /// https URL of the logo (an image in ancora's store); empty for none.
    pub logo: String,
}

/// What the organization does with its confidential pot. The proofs (`data`) are made in a
/// member's browser; the pot checks them, the organization only decides whether to send them.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub enum PotAction {
    /// Opens the organization's account in the pot, with its auditor key number.
    Register(u32, Bytes),
    /// Moves this amount of the pot's asset into the pot (public).
    Deposit(i128),
    /// Takes this amount back out to the organization's account (public).
    Withdraw(i128, Bytes),
    /// Pays another pot account an amount only the two sides (and their auditors) can read.
    Transfer(Address, Bytes),
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct PotCall {
    /// The pot (ancora's, from the app's configuration).
    pub pot: Address,
    pub action: PotAction,
    /// Set by the organization for a deposit: the asset and amount it holds back until the
    /// request executes, fails or is declined (none and 0 otherwise).
    pub reserved_token: Option<Address>,
    pub reserved_amount: i128,
}
