import { Account, Keypair, type rpc, xdr } from "@stellar/stellar-sdk";

// Used by the browser (testnet adapter) and the Vercel Functions alike.

export type AccountState = { account: Account; balanceStroops: bigint };

/**
 * A classic Stellar account's sequence number and XLM, or null when it doesn't exist. Unlike the
 * SDK's `getAccount`, trouble with the RPC throws instead of looking like a missing account.
 */
export async function accountState(
	server: Pick<rpc.Server, "getLedgerEntries">,
	address: string,
): Promise<AccountState | null> {
	const key = xdr.LedgerKey.account(
		new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(address).xdrPublicKey() }),
	);
	const entry = (await server.getLedgerEntries(key)).entries[0]?.val.account();
	return entry
		? {
				account: new Account(address, entry.seqNum().toString()),
				balanceStroops: BigInt(entry.balance().toString()),
			}
		: null;
}
