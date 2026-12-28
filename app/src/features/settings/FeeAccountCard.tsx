import { useEffect, useState } from "react";
import { Card } from "../../ui/Card.tsx";
import { ExplorerLink } from "../../ui/ExplorerLink.tsx";
import { useT } from "../../ui/useLanguage.ts";
import { useWorkspace } from "../workspace/WorkspaceContext.ts";
import styles from "./TestnetDeployments.module.css";

/** Expert mode: the account this device pays network fees with, where it sends for itself. */
export function FeeAccountCard() {
	const t = useT();
	const { feeAccount } = useWorkspace().dataSource;
	const [address, setAddress] = useState<string | null>(null);
	const [problem, setProblem] = useState<string | null>(null);

	useEffect(() => {
		feeAccount?.().then(setAddress, (error: unknown) =>
			setProblem(error instanceof Error ? error.message : String(error)),
		);
	}, [feeAccount]);

	if (!feeAccount) return null;
	return (
		<Card title={t("Sent from this device")}>
			<p>
				{t(
					"This device sends your transactions to Stellar itself. It pays the network fees from its own small account, which akkeri tops up. That account can't move your organization's money.",
				)}
			</p>
			{problem && <p role="alert">{t(problem)}</p>}
			{address && (
				<dl className={styles.list}>
					<div className={styles.row}>
						<dt>{t("Fee account of this device")}</dt>
						<dd>
							<ExplorerLink target={address}>{address}</ExplorerLink>
						</dd>
					</div>
				</dl>
			)}
		</Card>
	);
}
