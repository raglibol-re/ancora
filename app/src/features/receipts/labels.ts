import type { ReceiptType, Sphere } from "../../domain/receipts.ts";
import { msg } from "../../ui/i18n.ts";

export const TYPE_LABELS: Readonly<Record<ReceiptType, string>> = {
	expense: msg("Expense"),
	income: msg("Income"),
	donation: msg("Donation"),
	transfer: msg("Transfer between own accounts"),
};

/** The areas German non-profits keep apart; the German names are the ones in their books. */
export const SPHERE_LABELS: Readonly<Record<Sphere, string>> = {
	1: msg("Non-profit core"),
	2: msg("Asset management"),
	3: msg("Purpose-related business"),
	4: msg("Commercial business"),
	9: msg("Shared between areas"),
};
