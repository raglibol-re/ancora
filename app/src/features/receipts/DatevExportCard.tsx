import { useMemo, useState } from "react";
import { type DayRates, fetchDayRates } from "../../adapters/fx/dayRates.ts";
import { testnetConfig } from "../../adapters/testnet/testnetConfig.ts";
import type { OrgAccount } from "../../domain/account.ts";
import {
	checkSettings,
	type DatevExport,
	type DatevSettings,
	datevExport,
	dayOf,
} from "../../domain/datevExport.ts";
import { datevFile, datevFileName } from "../../domain/datevFile.ts";
import { paymentDates } from "../../domain/paymentDates.ts";
import type { Receipt } from "../../domain/receipts.ts";
import type { StatementItem } from "../../domain/statement.ts";
import { buttonClass } from "../../ui/buttonClass.ts";
import { Card } from "../../ui/Card.tsx";
import { controlClass, Field } from "../../ui/Field.tsx";
import { formatSignedMoney } from "../../ui/format.ts";
import { useT } from "../../ui/useLanguage.ts";
import { asCurrency, displayParty } from "../activity/statementNames.ts";
import { browserStorage } from "../workspace/preferences.ts";
import { DatevSettingsForm } from "./DatevSettingsForm.tsx";
import { monthTitle, SKIP_LABELS } from "./datevLabels.ts";
import { loadDatevSettings, saveDatevSettings } from "./datevSettings.ts";
import styles from "./receipts.module.css";
import { saveFile } from "./saveFile.ts";

type Props = {
	account: OrgAccount;
	items: readonly StatementItem[];
	receipts: readonly Receipt[];
};

const monthOfDay = (at: number) => dayOf(at).slice(0, 7);

/** The month's bookings as a file for the accountant's DATEV import. */
export function DatevExportCard({ account, items, receipts }: Props) {
	const t = useT();
	const orgId = account.org.id;
	const dates = useMemo(() => paymentDates(account), [account]);
	const paidAt = (item: StatementItem) => dates.get(item.ref ?? "") ?? item.at;
	const months = [...new Set(items.map((item) => monthOfDay(paidAt(item))))].sort().reverse();
	const [picked, setPicked] = useState<string | null>(null);
	const month = picked ?? months[0] ?? monthOfDay(Date.now());
	const [settings, setSettings] = useState(() => loadDatevSettings(browserStorage(), orgId));
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [result, setResult] = useState<DatevExport | null>(null);

	const change = (next: DatevSettings) => {
		setSettings(next);
		saveDatevSettings(browserStorage(), orgId, next);
		setResult(null);
	};

	const create = async () => {
		setResult(null);
		const checked = checkSettings(settings);
		setError(checked.ok ? null : checked.error.message);
		if (!checked.ok) return;
		setBusy(true);
		const url = testnetConfig?.fxRatesUrl;
		const inDollars = items.some(
			(i) => i.row.currency === "USD" && monthOfDay(paidAt(i)) === month,
		);
		const dollars: DayRates | null =
			inDollars && url ? await fetchDayRates(url, "USD", `${month}-01`, `${month}-31`) : null;
		setBusy(false);
		const made = datevExport({
			items,
			receipts,
			settings,
			month,
			createdAt: Date.now(),
			paidAt,
			rateOn: (currency, day) => (currency === "USD" ? (dollars?.(day) ?? null) : null),
		});
		setResult(made);
		if (made.bookings.length === 0) return;
		const file = datevFile(made.batch, made.bookings);
		saveFile(new Blob([file], { type: "text/csv" }), datevFileName(made.batch));
	};

	return (
		<Card title={t("Export for DATEV")}>
			<p className={styles.muted}>
				{t(
					"Creates a CSV file in the DATEV format for your accountant to import. Your accountant gives you the numbers below and checks accounts and tax: the file carries no tax keys, and the receipts themselves aren't in it. Not yet tested with DATEV's own software.",
				)}
			</p>
			<div className={styles.form}>
				<DatevSettingsForm account={account} settings={settings} onChange={change} />
				<Field label={t("Month")} htmlFor="datev-month">
					<select
						id="datev-month"
						className={controlClass}
						value={month}
						onChange={(e) => {
							setPicked(e.target.value);
							setResult(null);
						}}
					>
						{(months.length > 0 ? months : [month]).map((value) => (
							<option key={value} value={value}>
								{monthTitle(value)}
							</option>
						))}
					</select>
				</Field>
				{error && (
					<p className={styles.missing} role="alert">
						{t(error)}
					</p>
				)}
				<button type="button" className={buttonClass()} disabled={busy} onClick={create}>
					{t("Create file")}
				</button>
			</div>
			<div role="status">{result && <Outcome account={account} result={result} />}</div>
			{account.onchain && (
				<p className={styles.muted}>
					{t(
						"Money received is listed for about the last week plus what this device has read before. Compare the month with your account's balance.",
					)}
				</p>
			)}
		</Card>
	);
}

function Outcome({ account, result }: { account: OrgAccount; result: DatevExport }) {
	const t = useT();
	return (
		<>
			<p>
				{result.bookings.length === 0
					? t("No file: nothing in this month can be booked yet.")
					: t("Bookings in the file: {count}.", { count: result.bookings.length })}
			</p>
			{result.skipped.length > 0 && (
				<>
					<p>{t("Not in the file: {count}.", { count: result.skipped.length })}</p>
					<ul className={styles.list}>
						{result.skipped.map(({ item, reason }) => (
							<li key={item.ref}>
								<span className={styles.text}>
									<span className={styles.title}>
										{displayParty(account, item.row.counterparty) || item.row.asset}
										<span className={styles.amount}>
											{formatSignedMoney(item.cents, asCurrency(item.row.currency))}
										</span>
									</span>
									<span className={styles.meta}>{t(SKIP_LABELS[reason])}</span>
								</span>
							</li>
						))}
					</ul>
				</>
			)}
		</>
	);
}
