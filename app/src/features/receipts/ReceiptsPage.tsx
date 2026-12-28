import { useState } from "react";
import type { OrgAccount } from "../../domain/account.ts";
import { keepsBooks, missingReceipts, takesReceipt } from "../../domain/receipts.ts";
import { Card } from "../../ui/Card.tsx";
import { Page } from "../../ui/Page.tsx";
import { Segmented } from "../../ui/Segmented.tsx";
import { SimulatedTag } from "../../ui/SimulatedTag.tsx";
import { useT } from "../../ui/useLanguage.ts";
import { OrgRequired } from "../shell/OrgRequired.tsx";
import { useWorkspace } from "../workspace/WorkspaceContext.ts";
import { DatevExportCard } from "./DatevExportCard.tsx";
import { MissingReceiptsRule } from "./MissingReceiptsRule.tsx";
import { ReceiptList } from "./ReceiptList.tsx";
import { ReceiptProblem } from "./ReceiptProblem.tsx";
import styles from "./receipts.module.css";
import { useMovements, useReceipts } from "./useReceipts.ts";

type Filter = "missing" | "received" | "filed";

export function ReceiptsPage() {
	const t = useT();
	return (
		<Page
			title={t("Receipts")}
			lead={t("A receipt for every payment, and a monthly file for your accountant.")}
		>
			<OrgRequired>{(account) => <Receipts key={account.org.id} account={account} />}</OrgRequired>
		</Page>
	);
}

function Receipts({ account }: { account: OrgAccount }) {
	const t = useT();
	const { me } = useWorkspace();
	const [filter, setFilter] = useState<Filter>("missing");
	const { support, book, error, load } = useReceipts(account.org.id);
	const movements = useMovements(account);

	if (!support) return <ReceiptProblem message="Receipts aren't available on this network." />;
	if (error) return <ReceiptProblem message={error} />;
	if (!book) return <p className={styles.muted}>{t("Loading receipts…")}</p>;

	const filed = new Set(book.marks.map((mark) => mark.ref));
	const isFiled = (ref: string | null) => ref !== null && filed.has(ref);
	const lists = {
		missing: missingReceipts(movements, book.marks),
		received: movements.filter((i) => takesReceipt(i) && i.cents > 0 && !isFiled(i.ref)),
		filed: movements.filter((i) => isFiled(i.ref)),
	};
	const shown = lists[filter];
	return (
		<>
			<Card
				title={t("Payments and receipts")}
				action={support.storage === "simulated" ? <SimulatedTag /> : null}
			>
				<Segmented<Filter>
					label={t("Show")}
					value={filter}
					onChange={setFilter}
					options={[
						{ value: "missing", label: t("Missing"), count: lists.missing.length },
						{ value: "received", label: t("Money in"), count: lists.received.length },
						{ value: "filed", label: t("On file"), count: lists.filed.length },
					]}
				/>
				{shown.length === 0 ? (
					<p className={styles.muted}>{t("Nothing here.")}</p>
				) : (
					<ReceiptList
						account={account}
						support={support}
						book={book}
						items={shown}
						onChanged={load}
					/>
				)}
				<p className={styles.muted}>
					{support.storage === "simulated"
						? t("Sample data: receipts stay in this tab and are gone after a reload.")
						: t(
								"Encrypted on your device before they are stored on servers in the EU; ancora can't read them. Nothing is deleted: a corrected receipt is kept next to the first. This is a test preview, so keep your originals for as long as the law asks.",
							)}
				</p>
			</Card>
			<MissingReceiptsRule
				account={account}
				support={support}
				since={book.requiredSince}
				onChanged={load}
			/>
			{keepsBooks(account.org, me.id) && (
				<DatevExportCard account={account} items={movements} receipts={book.receipts} />
			)}
		</>
	);
}
