import type { OrgAccount } from "../../domain/account.ts";
import { approvalFreeUpTo } from "../../domain/rules/limits.ts";
import { formatMoney } from "../../ui/format.ts";
import { useT } from "../../ui/useLanguage.ts";
import styles from "./PeopleCard.module.css";

/** Says when a spending limit is no ceiling, because the rules let small payments through anyway. */
export function LimitNote({ account }: { account: OrgAccount }) {
	const t = useT();
	const { org } = account;
	const upTo = approvalFreeUpTo(org.policy);
	if (upTo === 0) return null;
	return (
		<p className={styles.note}>
			{upTo === null
				? t(
						"These rules ask for no approval on any payment, so a spending limit doesn't cap what a member can pay.",
					)
				: t(
						"Every single payment up to {amount} needs no approval, even beyond a member's spending limit. To make limits a ceiling, require approval for every payment under Approval tiers.",
						{ amount: formatMoney(upTo, org.baseCurrency) },
					)}
		</p>
	);
}
