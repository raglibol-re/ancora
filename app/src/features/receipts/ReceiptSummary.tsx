import type { Receipt } from "../../domain/receipts.ts";
import { formatDateTime } from "../../ui/format.ts";
import { useT } from "../../ui/useLanguage.ts";
import { useWorkspace } from "../workspace/WorkspaceContext.ts";
import { SPHERE_LABELS, TYPE_LABELS } from "./labels.ts";
import styles from "./receipts.module.css";

/** What a receipt says, in one or two lines. */
export function ReceiptSummary({ receipt }: { receipt: Receipt }) {
	const t = useT();
	const { personName } = useWorkspace();
	const { details } = receipt;
	if (!details) {
		return <span className={styles.missing}>{t("Receipt not readable on this device")}</span>;
	}
	const facts = [
		t(TYPE_LABELS[details.type]),
		details.invoiceNumber && t("No. {number}", { number: details.invoiceNumber }),
		details.sphere !== null && t(SPHERE_LABELS[details.sphere]),
		details.ledgerAccount && t("Account {number}", { number: details.ledgerAccount }),
	].filter(Boolean);
	return (
		<span className={styles.meta}>
			{details.missingReason
				? t("No receipt: {reason}", { reason: details.missingReason })
				: details.file?.name}
			{` · ${facts.join(" · ")} · `}
			{t("added by {name}, {date}", {
				name: personName(receipt.by),
				date: formatDateTime(receipt.at),
			})}
		</span>
	);
}
