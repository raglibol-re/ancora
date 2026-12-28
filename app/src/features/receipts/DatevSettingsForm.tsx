import type { OrgAccount } from "../../domain/account.ts";
import type { DatevSettings } from "../../domain/datevExport.ts";
import type { ReceiptType } from "../../domain/receipts.ts";
import { controlClass, Field } from "../../ui/Field.tsx";
import { useT } from "../../ui/useLanguage.ts";
import { monthName } from "./datevLabels.ts";
import { TYPE_LABELS } from "./labels.ts";
import styles from "./receipts.module.css";

const CHARTS = [
	{ value: "42", label: "SKR42" },
	{ value: "03", label: "SKR03" },
	{ value: "04", label: "SKR04" },
];
const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);
const LENGTHS = [4, 5, 6, 7, 8];
const TYPES = Object.keys(TYPE_LABELS) as ReceiptType[];

type Props = {
	account: OrgAccount;
	settings: DatevSettings;
	onChange: (settings: DatevSettings) => void;
};

/** The numbers the accountant gives the organization. ancora suggests none of them. */
export function DatevSettingsForm({ account, settings, onChange }: Props) {
	const t = useT();
	const set = (change: Partial<DatevSettings>) => onChange({ ...settings, ...change });
	const number = (id: string, label: string, value: string, change: (value: string) => void) => (
		<Field key={id} label={label} htmlFor={id}>
			<input
				id={id}
				className={controlClass}
				inputMode="numeric"
				autoComplete="off"
				value={value}
				onChange={(e) => change(e.target.value.trim())}
			/>
		</Field>
	);
	return (
		<div className={styles.form}>
			<div className={styles.row}>
				{number("datev-adviser", t("Adviser number"), settings.adviserNumber, (value) =>
					set({ adviserNumber: value }),
				)}
				{number("datev-client", t("Client number"), settings.clientNumber, (value) =>
					set({ clientNumber: value }),
				)}
				<Field label={t("Chart of accounts")} htmlFor="datev-chart">
					<select
						id="datev-chart"
						className={controlClass}
						value={settings.chart}
						onChange={(e) => set({ chart: e.target.value })}
					>
						<option value="">{t("Another one")}</option>
						{CHARTS.map((chart) => (
							<option key={chart.value} value={chart.value}>
								{chart.label}
							</option>
						))}
					</select>
				</Field>
				<Field label={t("Digits per account")} htmlFor="datev-length">
					<select
						id="datev-length"
						className={controlClass}
						value={settings.accountLength}
						onChange={(e) => set({ accountLength: Number(e.target.value) })}
					>
						{LENGTHS.map((length) => (
							<option key={length} value={length}>
								{length}
							</option>
						))}
					</select>
				</Field>
				<Field label={t("Fiscal year starts in")} htmlFor="datev-year">
					<select
						id="datev-year"
						className={controlClass}
						value={settings.fiscalYearMonth}
						onChange={(e) => set({ fiscalYearMonth: Number(e.target.value) })}
					>
						{MONTHS.map((month) => (
							<option key={month} value={month}>
								{monthName(month)}
							</option>
						))}
					</select>
				</Field>
			</div>
			<div className={styles.row}>
				{account.org.assets.map(({ token, symbol }) =>
					number(
						`datev-holding-${token}`,
						t("Account for {asset}", { asset: symbol }),
						settings.holdings[token] ?? "",
						(value) => set({ holdings: { ...settings.holdings, [token]: value } }),
					),
				)}
				{TYPES.map((type) =>
					number(
						`datev-default-${type}`,
						t("Account for: {type}", { type: t(TYPE_LABELS[type]) }),
						settings.defaults[type],
						(value) => set({ defaults: { ...settings.defaults, [type]: value } }),
					),
				)}
			</div>
		</div>
	);
}
