import type { OrgAccount } from "../../domain/account.ts";
import { MISSING_DAYS, MISSING_LIMIT, type ReceiptSupport } from "../../domain/receipts.ts";
import { memberRank } from "../../domain/rules/approvals.ts";
import { buttonClass } from "../../ui/buttonClass.ts";
import { Card } from "../../ui/Card.tsx";
import { formatDateTime } from "../../ui/format.ts";
import { useT } from "../../ui/useLanguage.ts";
import { useCommand } from "../workspace/useCommand.ts";
import { useWorkspace } from "../workspace/WorkspaceContext.ts";
import styles from "./receipts.module.css";

type Props = {
	account: OrgAccount;
	support: ReceiptSupport;
	since: number | null;
	onChanged: () => void;
};

/** Whether missing receipts stop a member from sending, and the switch for the highest role. */
export function MissingReceiptsRule({ account, support, since, onChanged }: Props) {
	const t = useT();
	const { me } = useWorkspace();
	const { run, busy } = useCommand();
	const on = since !== null;
	const change = async () => {
		const result = await run(() => support.setRequired(account.org.id, me.id, !on), {
			success: on ? t("The stop is off.") : t("The stop is on, for payments from now on."),
		});
		if (result?.ok) onChanged();
	};
	return (
		<Card title={t("When receipts are missing")}>
			<p>
				{since === null
					? t("Off: missing receipts are listed here, nobody is stopped.")
					: t("On since {date}.", { date: formatDateTime(since) })}
			</p>
			<p className={styles.muted}>
				{t(
					"When it is on, a member with {count} missing receipts, the oldest at least {days} days old, can't send money in ancora until they add them. This works in the app only: the account itself doesn't check receipts, so it is a reminder and not a guarantee.",
					{ count: MISSING_LIMIT, days: MISSING_DAYS },
				)}
			</p>
			{memberRank(account.org, me.id) === 0 && (
				<button type="button" className={buttonClass("secondary")} disabled={busy} onClick={change}>
					{on ? t("Turn off") : t("Turn on")}
				</button>
			)}
		</Card>
	);
}
