import {
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useState,
	useSyncExternalStore,
} from "react";
import { SampleDataSource } from "../../adapters/sample/sampleDataSource.ts";
import {
	fetchSiteHealth,
	loadCachedHealth,
	saveCachedHealth,
} from "../../adapters/site/siteHealth.ts";
import { testnetConfig } from "../../adapters/testnet/testnetConfig.ts";
import { accountsOf, type Person, shortAddress } from "../../domain/account.ts";
import type { DataSource } from "../../domain/dataSource.ts";
import { useT } from "../../ui/useLanguage.ts";
import { SignInPage } from "../identity/SignInPage.tsx";
import {
	browserStorage,
	loadPreferences,
	type Preferences,
	savePreferences,
} from "./preferences.ts";
import { resolveDataSource, type SiteHealth } from "./resolveDataSource.ts";
import { type SourceStatus, WorkspaceContext, type WorkspaceValue } from "./WorkspaceContext.ts";
import styles from "./WorkspaceProvider.module.css";

const storage = browserStorage();
const sample = new SampleDataSource(storage);
let testnet: DataSource | null = null;

/**
 * The testnet adapter pulls in the Stellar SDK and smart-account-kit, so it loads on demand and
 * sample-data visitors never download it. Only builds with testnet deployment IDs offer it.
 */
async function loadTestnet(): Promise<DataSource | null> {
	if (!testnetConfig) return null;
	if (!testnet) {
		const { TestnetDataSource } = await import("../../adapters/testnet/testnetDataSource.ts");
		testnet = TestnetDataSource.open(storage, testnetConfig);
	}
	return testnet;
}

const REFRESH_MS = 30_000;

export function WorkspaceProvider({ children }: { children: ReactNode }) {
	const t = useT();
	const [preferences, setPreferences] = useState(() => loadPreferences(storage));
	// A remembered healthy answer starts the app at once; the live check follows behind.
	const [health, setHealth] = useState<SiteHealth | null>(() => loadCachedHealth(storage));
	const [testnetSource, setTestnetSource] = useState(testnet);

	const checkHealth = useCallback(() => {
		void fetchSiteHealth().then((answer) => {
			saveCachedHealth(storage, answer);
			setHealth(answer);
		});
	}, []);
	useEffect(checkHealth, [checkHealth]);

	// The testnet adapter (SDK, passkey kit) downloads while the health check runs.
	useEffect(() => {
		if (testnetConfig && preferences.dataSource !== "sample" && !testnet) void loadTestnet();
	}, [preferences.dataSource]);

	// Once this page runs on the testnet, a failed check no longer swaps in sample data.
	const [ranOnTestnet, setRanOnTestnet] = useState(false);
	const resolution = resolveDataSource(
		preferences.dataSource,
		health,
		testnetConfig !== null,
		ranOnTestnet,
	);
	const wantsTestnet = resolution?.effective === "testnet";
	useEffect(() => {
		if (wantsTestnet) setRanOnTestnet(true);
	}, [wantsTestnet]);

	useEffect(() => {
		if (wantsTestnet && !testnetSource) void loadTestnet().then(setTestnetSource);
	}, [wantsTestnet, testnetSource]);

	const updatePreferences = useCallback((patch: Partial<Preferences>) => {
		setPreferences((current) => {
			const next = { ...current, ...patch };
			savePreferences(storage, next);
			return next;
		});
	}, []);

	useEffect(() => {
		const root = document.documentElement;
		if (preferences.theme === "system") delete root.dataset.theme;
		else root.dataset.theme = preferences.theme;
	}, [preferences.theme]);

	if (!resolution) return <p className={styles.connecting}>{t("Checking the Stellar testnet…")}</p>;
	const dataSource = wantsTestnet ? testnetSource : sample;
	if (!dataSource)
		return <p className={styles.connecting}>{t("Connecting to Stellar testnet…")}</p>;

	return (
		<WorkspaceState
			dataSource={dataSource}
			sourceStatus={{
				demoMode: resolution.demoMode,
				fallbackReason: resolution.fallbackReason,
				degraded: resolution.degraded,
				retry: checkHealth,
			}}
			preferences={preferences}
			updatePreferences={updatePreferences}
		>
			{children}
		</WorkspaceState>
	);
}

type WorkspaceStateProps = {
	dataSource: DataSource;
	sourceStatus: SourceStatus;
	preferences: Preferences;
	updatePreferences: (patch: Partial<Preferences>) => void;
	children: ReactNode;
};

function WorkspaceState({
	dataSource,
	sourceStatus,
	preferences,
	updatePreferences,
	children,
}: WorkspaceStateProps) {
	const t = useT();
	const workspace = useSyncExternalStore(dataSource.subscribe, dataSource.getSnapshot);
	const identity = dataSource.identity;
	const restoring = useSyncExternalStore(
		dataSource.subscribe,
		() => identity?.restoring() ?? false,
	);
	const current = useSyncExternalStore(dataSource.subscribe, () => identity?.current() ?? null);

	// On-chain state changes outside the app (incoming transfers, other people's approvals).
	useEffect(() => {
		if (dataSource.kind !== "testnet" || !current) return;
		const timer = setInterval(() => {
			if (document.visibilityState === "visible") void dataSource.refresh();
		}, REFRESH_MS);
		return () => clearInterval(timer);
	}, [dataSource, current]);

	const value = useMemo<WorkspaceValue>(() => {
		const people = new Map(workspace.people.map((p) => [p.id, p]));
		const me: Person = current
			? (people.get(current.id) ?? {
					id: current.id,
					name: current.name ?? shortAddress(current.id),
					avatarUrl: current.avatarUrl,
				})
			: (people.get(preferences.personId) ??
				workspace.people[0] ?? { id: preferences.personId, name: "You" });
		const myAccounts = accountsOf(workspace, me.id);
		const active =
			myAccounts.find((a) => a.org.id === preferences.activeOrgId) ?? myAccounts[0] ?? null;
		const personOf = (personId: string): Person =>
			people.get(personId) ?? {
				id: personId,
				name: personId.length > 20 ? shortAddress(personId) : t("Unknown person"),
			};
		return {
			dataSource,
			sourceStatus,
			workspace,
			preferences,
			updatePreferences,
			me,
			myAccounts,
			active,
			personName: (personId) => personOf(personId).name,
			personOf,
		};
	}, [dataSource, sourceStatus, workspace, preferences, updatePreferences, current, t]);

	if (identity && restoring) {
		return <p className={styles.connecting}>{t("Restoring your session…")}</p>;
	}
	if (identity && !current) {
		return (
			<SignInPage
				identity={identity}
				onUseSampleData={() => updatePreferences({ dataSource: "sample", activeOrgId: null })}
			/>
		);
	}
	return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}
