import type { OrgAccount } from "../../domain/account.ts";
import { isSetupPhase } from "../../domain/rules/governance.ts";
import { approvalFreeUpTo } from "../../domain/rules/limits.ts";
import { evaluateGovernance } from "../../domain/rules/policy.ts";
import { Card } from "../../ui/Card.tsx";
import { Page } from "../../ui/Page.tsx";
import { useT } from "../../ui/useLanguage.ts";
import { describeEvaluation } from "../requests/describe.ts";
import { OrgRequired } from "../shell/OrgRequired.tsx";
import { useWorkspace } from "../workspace/WorkspaceContext.ts";
import { AllowancesCard } from "./AllowancesCard.tsx";
import { AssetsCard } from "./AssetsCard.tsx";
import { BudgetsRulesCard } from "./BudgetsRulesCard.tsx";
import { ExchangeRatesCard } from "./ExchangeRatesCard.tsx";
import { PeopleCard } from "./PeopleCard.tsx";
import { RecipientsCard } from "./RecipientsCard.tsx";
import { RolesCard } from "./RolesCard.tsx";
import { RulesHashCard } from "./RulesHashCard.tsx";
import { SuccessionCard } from "./SuccessionCard.tsx";
import { TemplateCard } from "./TemplateCard.tsx";
import { TiersCard } from "./TiersCard.tsx";

export function RulesPage() {
	return <OrgRequired>{(account) => <Rules account={account} />}</OrgRequired>;
}

function Rules({ account }: { account: OrgAccount }) {
	const t = useT();
	const { me } = useWorkspace();
	const { org } = account;
	const setup = isSetupPhase(account.org);
	const founder = account.org.founderId === me.id;

	return (
		<Page
			title={t("Rules")}
			lead={t(
				"Who approves what, in {currency}. The organization's contract enforces these rules; payments in another currency take the strictest tier.",
				{ currency: account.org.baseCurrency },
			)}
		>
			<Card title={setup ? t("Setup phase") : t("Changing the rules")}>
				<p>
					{setup && founder
						? t(
								"Nobody else could approve yet, so you can add people and change the rules directly. Once others can approve, changes need their approval.",
							)
						: setup
							? t(
									"The founder is still setting up this organization and can make changes directly.",
								)
							: `${t("Changes to people and rules are requests too.")} ${describeEvaluation(account.org, evaluateGovernance(account.org.policy))}`}
				</p>
				{setup && founder && org.members.length === 1 && approvalFreeUpTo(org.policy) === 0 && (
					<p>
						{t(
							"Until a second person can approve, payments wait. Add someone, or give yourself a spending limit under People.",
						)}
					</p>
				)}
			</Card>
			{/* Keyed so form state resets when the organization or its rules change. */}
			<TiersCard
				key={`${account.org.id}-${JSON.stringify(account.org.policy)}`}
				account={account}
			/>
			<div id="budgets">
				<BudgetsRulesCard key={`budgets-${account.org.id}`} account={account} />
			</div>
			<RulesHashCard account={account} />
			<div id="people">
				<PeopleCard key={`people-${account.org.id}`} account={account} />
			</div>
			<RolesCard key={`roles-${account.org.id}`} account={account} />
			{(!account.onchain || account.onchain.controls) && (
				<>
					<AllowancesCard key={`allowances-${account.org.id}`} account={account} />
					<RecipientsCard
						key={`recipients-${account.org.id}-${JSON.stringify(account.org.recipients ?? null)}`}
						account={account}
					/>
					<ExchangeRatesCard account={account} />
				</>
			)}
			{(!account.onchain || account.onchain.continuity) && (
				<SuccessionCard key={`succession-${account.org.id}`} account={account} />
			)}
			<AssetsCard key={`assets-${account.org.id}`} account={account} />
			<TemplateCard key={`template-${account.org.id}`} account={account} />
		</Page>
	);
}
