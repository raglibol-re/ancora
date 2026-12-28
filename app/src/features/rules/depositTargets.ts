import type { DataSource } from "../../domain/dataSource.ts";
import { msg } from "../../ui/i18n.ts";

/**
 * ancora's own contracts an organization deposits into. For the rules each is the recipient of
 * its deposits, so an organization that limits who it pays lists them like any other recipient.
 */
export function depositTargets(
	dataSource: Pick<DataSource, "deals" | "pot">,
): { address: string; name: string }[] {
	return [
		...(dataSource.deals
			? [{ address: dataSource.deals.contract(), name: msg("Deposits into deals") }]
			: []),
		...(dataSource.pot
			? [{ address: dataSource.pot.contract(), name: msg("Deposits into the confidential pot") }]
			: []),
	];
}
