import type { ReactNode } from "react";
import type { OrgAccount } from "../../domain/account.ts";
import { receiptsStopping } from "../../domain/receipts.ts";
import { Card } from "../../ui/Card.tsx";
import { useT } from "../../ui/useLanguage.ts";
import { useWorkspace } from "../workspace/WorkspaceContext.ts";
import { ReceiptList } from "./ReceiptList.tsx";
import styles from "./receipts.module.css";
import { useMovements, useReceipts } from "./useReceipts.ts";

/**
 * Shows the missing receipts in place of the send form while the organization's rule stops this
 * person. When the receipts can't be read (server down, device not set up) the form shows: the
 * account's own rules still decide every payment, and a reminder must not lock the money up.
 */
export function ReceiptStop({ account, children }: { account: OrgAccount; children: ReactNode }) {
	const t = useT();
	const { me } = useWorkspace();
	const { support, book, load } = useReceipts(account.org.id);
	const movements = useMovements(account);
	const stopping = book ? receiptsStopping(me.id, movements, book, Date.now()) : [];
	if (!support || !book || stopping.length === 0) return children;
	return (
		<Card title={t("Add your missing receipts first")}>
			<p className={styles.muted}>
				{t(
					"{organization} asks for a receipt per payment. {count} of yours are missing. Add them and you can send money again.",
					{ organization: account.org.name, count: stopping.length },
				)}
			</p>
			<ReceiptList
				account={account}
				support={support}
				book={book}
				items={stopping}
				onChanged={load}
			/>
		</Card>
	);
}
