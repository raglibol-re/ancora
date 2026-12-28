import { createBrowserRouter } from "react-router";
import { ActivityPage } from "./features/activity/ActivityPage.tsx";
import { StatementPage } from "./features/activity/StatementPage.tsx";
import { AdminPage } from "./features/admin/AdminPage.tsx";
import { ApprovalsPage } from "./features/approvals/ApprovalsPage.tsx";
import { RequestDetailPage } from "./features/approvals/RequestDetailPage.tsx";
import { AuditPage } from "./features/audit/AuditPage.tsx";
import { DealDetailPage } from "./features/deals/DealDetailPage.tsx";
import { DealsPage } from "./features/deals/DealsPage.tsx";
import { EscrowPage } from "./features/escrow/EscrowPage.tsx";
import { InboxPage } from "./features/inbox/InboxPage.tsx";
import { LandingPage } from "./features/landing/LandingPage.tsx";
import { LinksPage } from "./features/links/LinksPage.tsx";
import { PayLinkPage } from "./features/links/PayLinkPage.tsx";
import { NoticeProvider } from "./features/notices/NoticeProvider.tsx";
import { NewOrgPage } from "./features/orgs/NewOrgPage.tsx";
import { OverviewPage } from "./features/overview/OverviewPage.tsx";
import { PasskeyProvider } from "./features/passkey/PasskeyProvider.tsx";
import { PayPage } from "./features/pay/PayPage.tsx";
import { PayeesPage } from "./features/payees/PayeesPage.tsx";
import { PotPage } from "./features/pot/PotPage.tsx";
import { ProfilePage } from "./features/profile/ProfilePage.tsx";
import { ReceiptsPage } from "./features/receipts/ReceiptsPage.tsx";
import { RulesPage } from "./features/rules/RulesPage.tsx";
import { SettingsPage } from "./features/settings/SettingsPage.tsx";
import { AppShell } from "./features/shell/AppShell.tsx";
import { NotFoundPage } from "./features/shell/NotFoundPage.tsx";
import { WorkspaceProvider } from "./features/workspace/WorkspaceProvider.tsx";

/** App state, notices and signature prompts exist only under /app; the landing page stays light. */
function AppProviders() {
	return (
		<WorkspaceProvider>
			<NoticeProvider>
				<PasskeyProvider>
					<AppShell />
				</PasskeyProvider>
			</NoticeProvider>
		</WorkspaceProvider>
	);
}

export const router = createBrowserRouter([
	{ path: "/", element: <LandingPage /> },
	{
		path: "/app",
		element: <AppProviders />,
		children: [
			{ index: true, element: <OverviewPage /> },
			{ path: "inbox", element: <InboxPage /> },
			{ path: "approvals", element: <ApprovalsPage /> },
			{ path: "approvals/:requestId", element: <RequestDetailPage /> },
			{ path: "pay", element: <PayPage /> },
			{ path: "payees", element: <PayeesPage /> },
			{ path: "activity", element: <ActivityPage /> },
			{ path: "receipts", element: <ReceiptsPage /> },
			{ path: "links", element: <LinksPage /> },
			{ path: "deals", element: <DealsPage /> },
			{ path: "audit", element: <AuditPage /> },
			{ path: "pot", element: <PotPage /> },
			{ path: "deals/:dealId", element: <DealDetailPage /> },
			{ path: "statement", element: <StatementPage /> },
			{ path: "escrow/:orgId/:requestId", element: <EscrowPage /> },
			{ path: "rules", element: <RulesPage /> },
			{ path: "settings", element: <SettingsPage /> },
			{ path: "me", element: <ProfilePage /> },
			{ path: "new", element: <NewOrgPage /> },
		],
	},
	{ path: "/admin", element: <AdminPage /> },
	{ path: "/pay/:orgId/:linkId", element: <PayLinkPage /> },
	{ path: "*", element: <NotFoundPage /> },
]);
