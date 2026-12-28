import { createHash } from "node:crypto";
import { x25519 } from "@noble/curves/ed25519.js";
import { Address, Keypair, StrKey } from "@stellar/stellar-sdk";
import { type ProvenRequest, provenByCaller, toHex } from "../../shared/callerProof.js";
import { readView } from "./contracts.js";
import { RequestError } from "./http.js";
import { required, type ServerConfig } from "./serverConfig.js";

// The server's side of shared/callerProof.ts: who is asking, proven with the key the person
// published in the keyring contract.

/** Follows from the operator's secret like the channel keys, so there is no secret to add. */
export function callerProofSecret(operator: Keypair): Uint8Array {
	return createHash("sha256")
		.update(operator.rawSecretKey())
		.update("ancora/caller-proof/v1")
		.digest();
}

const serverSecret = () => callerProofSecret(Keypair.fromSecret(required("DEPLOYER_SECRET")));

/** The public half, for the app; it may be known to anyone. */
export function callerProofKey(): string {
	return toHex(x25519.getPublicKey(serverSecret()));
}

function provenRequest(body: Record<string, unknown>): ProvenRequest {
	const { person, at, payload, proof } = body;
	if (
		typeof person !== "string" ||
		!StrKey.isValidContract(person) ||
		typeof at !== "number" ||
		typeof payload !== "string" ||
		typeof proof !== "string"
	) {
		throw new RequestError("Send who is asking, the request and its proof.");
	}
	return { person, at, payload, proof };
}

/** The person behind the request and what they ask for; refuses what they didn't prove. */
export async function requireCaller(
	config: ServerConfig,
	route: string,
	body: Record<string, unknown>,
): Promise<{ person: string; ask: Record<string, unknown> }> {
	const request = provenRequest(body);
	if (!config.keyringContract) throw new RequestError("Private details aren't set up here.", 503);
	const published = (await readView(config, config.keyringContract, "key", [
		new Address(request.person).toScVal(),
	])) as Uint8Array | null;
	if (!published) throw new RequestError("Set up private details on this device first.", 403);
	const proven = await provenByCaller(
		route,
		request,
		serverSecret(),
		new Uint8Array(published),
		Date.now(),
	).catch(() => false);
	if (!proven) {
		throw new RequestError(
			"This device couldn't prove who you are. Set up private details on it under Settings, and check its clock.",
			403,
		);
	}
	const ask: unknown = JSON.parse(request.payload);
	if (!ask || typeof ask !== "object" || Array.isArray(ask)) {
		throw new RequestError("The request must be a JSON object.");
	}
	return { person: request.person, ask: ask as Record<string, unknown> };
}
