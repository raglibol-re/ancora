import { Keypair } from "@stellar/stellar-sdk";
import { readDeviceBytes, writeDeviceBytes } from "./deviceStore.ts";

// This device's fee key: a plain Stellar account that pays network fees and carries the sequence
// number of what the device sends. It is no signer on the person's account and no member of any
// organization, so losing it (or having it stolen) costs at most the few XLM on it; a new device
// simply makes its own.

const DATABASE = "ancora-fee-key";
const ENTRY = "this-device";

export type SeedStore = {
	read: () => Promise<Uint8Array | null>;
	write: (seed: Uint8Array) => Promise<void>;
};

const deviceSeeds: SeedStore = {
	read: () => readDeviceBytes(DATABASE, ENTRY),
	write: async (seed) => {
		await writeDeviceBytes(DATABASE, ENTRY, seed);
	},
};

/** The device's fee key, made on first use. */
export async function deviceFeeKey(store: SeedStore = deviceSeeds): Promise<Keypair> {
	const saved = await store.read();
	if (saved) return Keypair.fromRawEd25519Seed(Buffer.from(saved));
	const seed = crypto.getRandomValues(new Uint8Array(32));
	await store.write(seed);
	return Keypair.fromRawEd25519Seed(Buffer.from(seed));
}
