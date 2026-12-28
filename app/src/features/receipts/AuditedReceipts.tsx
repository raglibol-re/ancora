import type { OrgAccount } from "../../domain/account.ts";
import { Card } from "../../ui/Card.tsx";
import { useT } from "../../ui/useLanguage.ts";
import { DatevExportCard } from "./DatevExportCard.tsx";
import { ReceiptList } from "./ReceiptList.tsx";
import { ReceiptProblem } from "./ReceiptProblem.tsx";
import styles from "./receipts.module.css";
import { useMovements, useReceipts } from "./useReceipts.ts";

/** The receipts an auditor (the accountant) reads, and the same export the members have. */
export function AuditedReceipts({ account }: { account: OrgAccount }) {
	const t = useT();
	const { support, book, error, load } = useReceipts(account.org.id);
	const movements = useMovements(account);
	if (!support) return null;
	if (error) return <ReceiptProblem message={error} />;
	if (!book) return null;
	const filed = new Set(book.marks.map((mark) => mark.ref));
	const items = movements.filter((item) => item.ref !== null && filed.has(item.ref));
	return (
		<>
			<Card title={t("Receipts")}>
				{items.length === 0 ? (
					<p className={styles.muted}>{t("Nothing here.")}</p>
				) : (
					<ReceiptList
						account={account}
						support={support}
						book={book}
						items={items}
						onChanged={load}
					/>
				)}
			</Card>
			<DatevExportCard account={account} items={movements} receipts={book.receipts} />
		</>
	);
}
