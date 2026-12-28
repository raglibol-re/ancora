import { type FormEvent, useState } from "react";
import type { OrgAccount } from "../../domain/account.ts";
import { parseAmountInput } from "../../domain/money.ts";
import type { Policy, Tier } from "../../domain/rules/model.ts";
import { validatePolicy } from "../../domain/rules/policy.ts";
import { buttonClass } from "../../ui/buttonClass.ts";
import { Card } from "../../ui/Card.tsx";
import { controlClass } from "../../ui/Field.tsx";
import { currencySymbol, formatMoney } from "../../ui/format.ts";
import { useT } from "../../ui/useLanguage.ts";
import { describeRequirements } from "../requests/describe.ts";
import styles from "./TiersCard.module.css";
import { useProposeChange } from "./useProposeChange.ts";

const toInput = (cents: number) => String(cents / 100);

/** A tier as it stands in the form: its approvals, and what is typed for the rest. */
type Draft = { id: string; approvals: Tier["approvals"]; upTo: string | null; window: string };

const toDraft = (tier: Tier): Draft => ({
	id: String(tier.upTo),
	approvals: tier.approvals,
	upTo: tier.upTo === null ? null : toInput(tier.upTo),
	window: String(tier.objectionWindowHours),
});

const FREE_TIER: Draft = { id: "free", approvals: [], upTo: "", window: "0" };

/**
 * Edit tier limits, objection windows and the seal threshold, and choose whether small payments
 * go out without an approval; saving proposes a rule change.
 */
export function TiersCard({ account }: { account: OrgAccount }) {
	const t = useT();
	const { policy, baseCurrency } = account.org;
	const unit = currencySymbol(baseCurrency);
	const { propose, busy } = useProposeChange(account);
	const [tiers, setTiers] = useState(() => policy.tiers.map(toDraft));
	const [seal, setSeal] = useState(() => toInput(policy.sealThreshold));
	const [error, setError] = useState<string | null>(null);

	const edit = (id: string, change: Partial<Draft>) =>
		setTiers((current) => current.map((tier) => (tier.id === id ? { ...tier, ...change } : tier)));
	const smallPaymentsFree = tiers[0]?.approvals.length === 0;

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		const next: Policy = {
			...policy,
			tiers: tiers.map((tier) => ({
				upTo: tier.upTo === null ? null : (parseAmountInput(tier.upTo) ?? Number.NaN),
				approvals: tier.approvals,
				objectionWindowHours: Number(tier.window),
			})),
			sealThreshold: parseAmountInput(seal) ?? Number.NaN,
		};
		const valid = validatePolicy(next, account.org.roles);
		if (!valid.ok) {
			setError(valid.error.message);
			return;
		}
		setError(null);
		await propose({ type: "updatePolicy", policy: next });
	};

	return (
		<Card title={t("Approval tiers")}>
			<form className={styles.form} onSubmit={submit}>
				<ol className={styles.tiers}>
					{tiers.map((tier, i) => {
						const below = parseAmountInput(tiers[i - 1]?.upTo ?? "");
						return (
							<li key={tier.id} className={styles.tier}>
								<div className={styles.range}>
									{tier.upTo === null ? (
										<span>
											{t("Above")} {formatMoney(below ?? 0, baseCurrency)}
										</span>
									) : (
										<label>
											{t("Up to")} {unit}
											<input
												className={`${controlClass} ${styles.small}`}
												inputMode="decimal"
												aria-label={t("Tier {number} upper limit in {currency}", {
													number: i + 1,
													currency: baseCurrency,
												})}
												value={tier.upTo}
												onChange={(e) => edit(tier.id, { upTo: e.target.value })}
											/>
										</label>
									)}
								</div>
								<p className={styles.needs}>
									{t("Needs")} {describeRequirements(account.org, tier.approvals)}
								</p>
								<label className={styles.window}>
									{t("Objection window")}
									<input
										className={`${controlClass} ${styles.tiny}`}
										inputMode="numeric"
										aria-label={t("Tier {number} objection window in hours", { number: i + 1 })}
										value={tier.window}
										onChange={(e) => edit(tier.id, { window: e.target.value })}
									/>
									{t("hours")}
								</label>
							</li>
						);
					})}
				</ol>
				{smallPaymentsFree ? (
					tiers.length > 1 && (
						<button
							type="button"
							className={buttonClass("secondary")}
							onClick={() => setTiers((current) => current.slice(1))}
						>
							{t("Require approval for every payment")}
						</button>
					)
				) : (
					<button
						type="button"
						className={buttonClass("secondary")}
						onClick={() => setTiers((current) => [FREE_TIER, ...current])}
					>
						{t("Allow small payments without approval")}
					</button>
				)}
				<label className={styles.seal}>
					{t("Security seal from")} {unit}
					<input
						className={`${controlClass} ${styles.small}`}
						inputMode="decimal"
						value={seal}
						onChange={(e) => setSeal(e.target.value)}
					/>
				</label>
				{account.org.policy.newRecipientApprovals.length > 0 && (
					<p className={styles.needs}>
						{t("First payment to a new recipient: at least")}{" "}
						{describeRequirements(account.org, account.org.policy.newRecipientApprovals)}.
					</p>
				)}
				{error && (
					<p className={styles.error} role="alert">
						{t(error)}
					</p>
				)}
				<button type="submit" className={buttonClass("secondary")} disabled={busy}>
					{t("Save changes")}
				</button>
			</form>
		</Card>
	);
}
