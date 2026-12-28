import { type DatevSettings, EMPTY_SETTINGS } from "../../domain/datevExport.ts";

// The accountant's numbers, kept in this browser per organization: they are needed only where
// someone exports, and nothing about them has to reach a server.

const keyOf = (orgId: string) => `ancora.datev.${orgId}`;

export function loadDatevSettings(storage: Storage | null, orgId: string): DatevSettings {
	try {
		const parsed: unknown = JSON.parse(storage?.getItem(keyOf(orgId)) ?? "null");
		if (typeof parsed !== "object" || parsed === null) return EMPTY_SETTINGS;
		const saved = parsed as Partial<DatevSettings>;
		return {
			...EMPTY_SETTINGS,
			...saved,
			defaults: { ...EMPTY_SETTINGS.defaults, ...saved.defaults },
		};
	} catch {
		// Corrupt entry or blocked storage: the empty form is the defined fallback.
		return EMPTY_SETTINGS;
	}
}

export function saveDatevSettings(
	storage: Storage | null,
	orgId: string,
	settings: DatevSettings,
): void {
	try {
		storage?.setItem(keyOf(orgId), JSON.stringify(settings));
	} catch {
		// Blocked or full storage: the settings then last until the page is closed.
	}
}
