import type { SkipReason } from "../../domain/datevExport.ts";
import { currentLanguage, FORMAT_LOCALE, msg } from "../../ui/i18n.ts";

const inUtc = (options: Intl.DateTimeFormatOptions, year: number, month: number) =>
	new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(FORMAT_LOCALE[currentLanguage()], {
		...options,
		timeZone: "UTC",
	});

/** "October" for 10, in the language on screen. */
export const monthName = (month: number): string => inUtc({ month: "long" }, 2026, month);

/** "October 2026" for "2026-10". */
export function monthTitle(month: string): string {
	const [year, index] = month.split("-").map(Number);
	return inUtc({ month: "long", year: "numeric" }, year ?? 1970, index ?? 1);
}

export const SKIP_LABELS: Readonly<Record<SkipReason, string>> = {
	reserve: msg("Reserve move or earnings: book it by hand"),
	"no-receipt": msg("receipt missing"),
	unreadable: msg("receipt not readable on this device"),
	"no-account": msg("no ledger account, or one of another length"),
	"no-rate": msg("no exchange rate for the day"),
	"rounds-to-zero": msg("less than one cent in euros"),
};
