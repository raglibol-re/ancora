import { Link } from "react-router";
import { Card } from "../../ui/Card.tsx";
import { useT } from "../../ui/useLanguage.ts";
import styles from "./receipts.module.css";

/** Why receipts can't be shown, with the way to the setting that usually fixes it. */
export function ReceiptProblem({ message }: { message: string }) {
	const t = useT();
	return (
		<Card title={t("Receipts")}>
			<p className={styles.muted}>{t(message)}</p>
			<p>
				<Link to="/app/settings">{t("Open settings")}</Link>
			</p>
		</Card>
	);
}
