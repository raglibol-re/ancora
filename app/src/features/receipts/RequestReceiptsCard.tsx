import type { OrgAccount } from "../../domain/account.ts";
import type { ApprovalRequest } from "../../domain/rules/requests.ts";
import { paymentRef } from "../../domain/statement.ts";
import { Card } from "../../ui/Card.tsx";
import { SimulatedTag } from "../../ui/SimulatedTag.tsx";
import { useT } from "../../ui/useLanguage.ts";
import { ReceiptList } from "./ReceiptList.tsx";
import { ReceiptProblem } from "./ReceiptProblem.tsx";
import { useMovements, useReceipts } from "./useReceipts.ts";

type Props = { account: OrgAccount; request: ApprovalRequest };

/** The receipt of a payment that went out, one per line for a batch. */
export function RequestReceiptsCard({ account, request }: Props) {
	const t = useT();
	const { support, book, error, load } = useReceipts(account.org.id);
	const movements = useMovements(account);
	const own = paymentRef(request.id);
	const items = movements.filter((i) => i.ref === own || i.ref?.startsWith(`${own}-`));
	if (!support || items.length === 0) return null;
	if (error) return <ReceiptProblem message={error} />;
	return (
		<Card
			title={items.length === 1 ? t("Receipt") : t("Receipts")}
			action={support.storage === "simulated" ? <SimulatedTag /> : null}
		>
			{book && (
				<ReceiptList
					account={account}
					support={support}
					book={book}
					items={items}
					onChanged={load}
				/>
			)}
		</Card>
	);
}
