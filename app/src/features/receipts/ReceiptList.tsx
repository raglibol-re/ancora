import { useState } from "react";
import type { OrgAccount } from "../../domain/account.ts";
import {
	mayAddReceipt,
	type Receipt,
	type ReceiptBook,
	type ReceiptDetails,
	type ReceiptSupport,
} from "../../domain/receipts.ts";
import type { StatementItem } from "../../domain/statement.ts";
import { buttonClass } from "../../ui/buttonClass.ts";
import { formatDateTime, formatSignedMoney } from "../../ui/format.ts";
import { Sheet } from "../../ui/Sheet.tsx";
import { useT } from "../../ui/useLanguage.ts";
import { asCurrency, displayParty } from "../activity/statementNames.ts";
import { useCommand } from "../workspace/useCommand.ts";
import { useWorkspace } from "../workspace/WorkspaceContext.ts";
import { ReceiptForm } from "./ReceiptForm.tsx";
import { ReceiptSummary } from "./ReceiptSummary.tsx";
import styles from "./receipts.module.css";
import { saveFile } from "./saveFile.ts";

type Props = {
	account: OrgAccount;
	support: ReceiptSupport;
	book: ReceiptBook;
	items: readonly StatementItem[];
	onChanged: () => void;
};

/** Movements with their receipts: add one, open it, or replace it with a corrected one. */
export function ReceiptList({ account, support, book, items, onChanged }: Props) {
	const t = useT();
	const { me } = useWorkspace();
	const { run, busy } = useCommand();
	const [editing, setEditing] = useState<StatementItem | null>(null);
	const receiptOf = (item: StatementItem) => book.receipts.find((r) => r.ref === item.ref) ?? null;

	const save = async (details: ReceiptDetails, file: File | null) => {
		const ref = editing?.ref;
		if (!ref) return;
		const result = await run(() => support.add(account.org.id, me.id, ref, details, file), {
			success: t("Receipt saved."),
		});
		if (!result?.ok) return;
		setEditing(null);
		onChanged();
	};
	const open = async (receipt: Receipt) => {
		const result = await run(() => support.open(account.org.id, me.id, receipt));
		if (result?.ok) saveFile(result.value, receipt.details?.file?.name ?? "receipt");
	};

	return (
		<>
			<ul className={styles.list}>
				{items.map((item) => {
					const receipt = receiptOf(item);
					const onFile = book.marks.some((mark) => mark.ref === item.ref);
					return (
						<li key={item.ref}>
							<span className={styles.text}>
								<span className={styles.title}>
									{displayParty(account, item.row.counterparty)}
									<span className={styles.amount}>
										{formatSignedMoney(item.cents, asCurrency(item.row.currency))}
									</span>
								</span>
								<span className={styles.meta}>
									{formatDateTime(item.at)}
									{item.row.reference && ` · ${item.row.reference}`}
									{item.row.by && ` · ${item.row.by}`}
								</span>
								{receipt ? (
									<ReceiptSummary receipt={receipt} />
								) : (
									<span className={onFile ? styles.meta : styles.missing}>
										{onFile ? t("Receipt on file") : t("Receipt missing")}
									</span>
								)}
							</span>
							<span className={styles.actions}>
								{receipt?.details?.file && (
									<button
										type="button"
										className={buttonClass("secondary")}
										disabled={busy}
										onClick={() => open(receipt)}
									>
										{t("Download")}
									</button>
								)}
								{mayAddReceipt(account.org, item, me.id) && (
									<button
										type="button"
										className={buttonClass(onFile ? "secondary" : "primary")}
										onClick={() => setEditing(item)}
									>
										{onFile ? t("Correct") : t("Add receipt")}
									</button>
								)}
							</span>
						</li>
					);
				})}
			</ul>
			<Sheet open={editing !== null} title={t("Receipt")} onClose={() => setEditing(null)}>
				{editing && (
					<ReceiptForm
						key={editing.ref}
						account={account}
						item={editing}
						current={receiptOf(editing)?.details ?? null}
						busy={busy}
						onSave={save}
					/>
				)}
			</Sheet>
		</>
	);
}
