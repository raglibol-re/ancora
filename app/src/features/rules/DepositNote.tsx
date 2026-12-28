import type { OrgAccount } from "../../domain/account.ts";
import { recipientVerdict } from "../../domain/rules/controls.ts";
import { useT } from "../../ui/useLanguage.ts";
import styles from "./Controls.module.css";

type Props = {
	account: OrgAccount;
	/** The contract the deposit goes to. */
	contract: string;
};

/** Says before a deposit what the organization's list of recipients does with it. */
export function DepositNote({ account, contract }: Props) {
	const t = useT();
	const verdict = recipientVerdict(account.org, contract);
	if (verdict === "ok") return null;
	return (
		<p className={styles.muted} role="note">
			{verdict === "refused"
				? t(
						"Your organization only pays recipients on its list, and these deposits aren't on it. Tick them on the Rules page under “Who you pay”.",
					)
				: t(
						"These deposits aren't on your organization's list of recipients, so they need the strictest approvals.",
					)}
		</p>
	);
}
