import { type FormEvent, useState } from "react";
import type { OrgAccount } from "../../domain/account.ts";
import {
	draftDetails,
	type ReceiptDetails,
	type ReceiptType,
	SPHERES,
	type Sphere,
} from "../../domain/receipts.ts";
import type { StatementItem } from "../../domain/statement.ts";
import { buttonClass } from "../../ui/buttonClass.ts";
import { controlClass, Field } from "../../ui/Field.tsx";
import { useT } from "../../ui/useLanguage.ts";
import { SPHERE_LABELS, TYPE_LABELS } from "./labels.ts";
import { prepareFile } from "./prepareFile.ts";
import styles from "./receipts.module.css";

const TYPES = Object.keys(TYPE_LABELS) as ReceiptType[];

type Props = {
	account: OrgAccount;
	item: StatementItem;
	/** The receipt being corrected, if there is one. */
	current: ReceiptDetails | null;
	busy: boolean;
	onSave: (details: ReceiptDetails, file: File | null) => void;
};

/** File and bookkeeping details for one movement of money. */
export function ReceiptForm({ account, item, current, busy, onSave }: Props) {
	const t = useT();
	const [details, setDetails] = useState(() => draftDetails(account, item, current));
	const [file, setFile] = useState<File | null>(null);
	const [withoutFile, setWithoutFile] = useState(Boolean(current?.missingReason));
	const [error, setError] = useState<string | null>(null);
	const set = (change: Partial<ReceiptDetails>) => setDetails({ ...details, ...change });

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		if (withoutFile) return onSave({ ...details, file: null }, null);
		if (!file) return setError("Choose the receipt, or say that there is none.");
		const prepared = await prepareFile(file);
		if (!prepared.ok) return setError(prepared.error);
		setError(null);
		const { name, type, size } = prepared.value;
		onSave({ ...details, missingReason: "", file: { name, type, size } }, prepared.value);
	};

	return (
		<form className={styles.form} onSubmit={submit} noValidate>
			{!withoutFile && (
				<Field
					label={t("Receipt or invoice")}
					htmlFor="receipt-file"
					error={error}
					hint={t("PDF or photo, up to 3 MB. Keep the original.")}
				>
					<input
						id="receipt-file"
						type="file"
						accept="application/pdf,image/jpeg,image/png,image/webp"
						className={controlClass}
						onChange={(e) => {
							setFile(e.target.files?.[0] ?? null);
							setError(null);
						}}
					/>
				</Field>
			)}
			<label className={styles.check}>
				<input
					type="checkbox"
					checked={withoutFile}
					onChange={(e) => setWithoutFile(e.target.checked)}
				/>
				{t("There is no receipt")}
			</label>
			{withoutFile && (
				<Field
					label={t("Why not?")}
					htmlFor="receipt-reason"
					hint={t("Your accountant decides whether this note is enough.")}
				>
					<input
						id="receipt-reason"
						className={controlClass}
						value={details.missingReason}
						onChange={(e) => set({ missingReason: e.target.value })}
					/>
				</Field>
			)}
			<Field label={t("Paid to or received from")} htmlFor="receipt-party">
				<input
					id="receipt-party"
					className={controlClass}
					value={details.counterparty}
					onChange={(e) => set({ counterparty: e.target.value })}
				/>
			</Field>
			<Field label={t("Invoice number")} htmlFor="receipt-number" hint={t("If there is one.")}>
				<input
					id="receipt-number"
					className={controlClass}
					autoComplete="off"
					value={details.invoiceNumber}
					onChange={(e) => set({ invoiceNumber: e.target.value })}
				/>
			</Field>
			<Field label={t("Type")} htmlFor="receipt-type">
				<select
					id="receipt-type"
					className={controlClass}
					value={details.type}
					onChange={(e) => set({ type: e.target.value as ReceiptType })}
				>
					{TYPES.map((type) => (
						<option key={type} value={type}>
							{t(TYPE_LABELS[type])}
						</option>
					))}
				</select>
			</Field>
			<Field
				label={t("Area")}
				htmlFor="receipt-sphere"
				hint={t("Only for German non-profits, which keep these four areas apart.")}
			>
				<select
					id="receipt-sphere"
					className={controlClass}
					value={details.sphere ?? ""}
					onChange={(e) =>
						set({ sphere: e.target.value ? (Number(e.target.value) as Sphere) : null })
					}
				>
					<option value="">{t("Not needed")}</option>
					{SPHERES.map((sphere) => (
						<option key={sphere} value={sphere}>
							{sphere} · {t(SPHERE_LABELS[sphere])}
						</option>
					))}
				</select>
			</Field>
			<Field
				label={t("Ledger account")}
				htmlFor="receipt-account"
				hint={t("Optional. Empty takes the account set for this type in the export.")}
			>
				<input
					id="receipt-account"
					className={controlClass}
					inputMode="numeric"
					autoComplete="off"
					value={details.ledgerAccount}
					onChange={(e) => set({ ledgerAccount: e.target.value })}
				/>
			</Field>
			<button type="submit" className={buttonClass()} disabled={busy}>
				{t("Save receipt")}
			</button>
		</form>
	);
}
