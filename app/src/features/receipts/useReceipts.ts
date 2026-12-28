import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { OrgAccount } from "../../domain/account.ts";
import type { ReceiptBook } from "../../domain/receipts.ts";
import { statementItems } from "../../domain/statement.ts";
import { statementNames } from "../activity/statementNames.ts";
import { useWorkspace } from "../workspace/WorkspaceContext.ts";

/** The organization's receipts as this person may see them, with a reload. */
export function useReceipts(orgId: string) {
	const { dataSource, me } = useWorkspace();
	const support = dataSource.receipts;
	const [book, setBook] = useState<ReceiptBook | null>(null);
	const [error, setError] = useState<string | null>(null);
	// Only the latest load may publish its result.
	const latest = useRef(0);

	const load = useCallback(() => {
		if (!support) return;
		const request = ++latest.current;
		void support.load(orgId, me.id).then((result) => {
			if (request !== latest.current) return;
			setBook(result.ok ? result.value : null);
			setError(result.ok ? null : result.error.message);
		});
	}, [support, orgId, me.id]);

	useEffect(() => {
		load();
		return () => {
			latest.current += 1;
		};
	}, [load]);

	return { support, book, error, load };
}

/** The account's movements, newest first, with the names people know. */
export function useMovements(account: OrgAccount) {
	const { personName } = useWorkspace();
	return useMemo(
		() => statementItems(account, statementNames(account, personName)).reverse(),
		[account, personName],
	);
}
