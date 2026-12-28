// The off-chain tables of db/schema.sql, in an order where every table comes after the ones it
// references (restore inserts in this order). Left out: fee_key_grants and
// announced_transactions, which only matter for a day, and receipts with receipt_rules, whose
// copies must not leave the EU (docs/DECISIONS.md, 2026-12-28).
export const TABLES = [
	"organizations",
	"registry_names",
	"discussion_entries",
	"discussion_reactions",
	"push_subscriptions",
	"images",
];
