import { x25519 } from "@noble/curves/ed25519.js";

// Used by the browser (testnet adapter) and the Vercel Functions alike.
//
// Proves to ancora's server who is asking, without a passkey prompt per request. A person's
// device holds the X25519 secret behind the public key they published in the keyring contract
// with their passkey (private details). Device and server agree on a shared secret from their own
// secret and the other's public key; only these two can make the HMAC over a request. The server
// looks the person's public key up on Stellar, so a claimed identity without its key is refused.

/** How far a request's time may be from the server's: enough for a slow upload and clock drift. */
const VALID_MS = 5 * 60_000;

export type ProvenRequest = {
	person: string;
	at: number;
	/** The request itself as JSON text, exactly as it was proven. */
	payload: string;
	/** Hex HMAC-SHA256 over the time and the payload. */
	proof: string;
};

/** Bytes backed by a plain ArrayBuffer, as WebCrypto takes them. */
const own = (bytes: Uint8Array): Uint8Array<ArrayBuffer> => Uint8Array.from(bytes);
const text = (value: string) => own(new TextEncoder().encode(value));

export const toHex = (bytes: Uint8Array): string =>
	Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

export function fromHex(value: string): Uint8Array<ArrayBuffer> {
	const pairs = value.match(/^(?:[0-9a-f]{2})*$/) ? value.match(/../g) : null;
	return Uint8Array.from(pairs ?? [], (pair) => Number.parseInt(pair, 16));
}

/**
 * The key both sides arrive at, bound to the route and the person. Throws for a public key that
 * would give every caller the same secret.
 */
async function sharedKey(ownSecret: Uint8Array, theirPublic: Uint8Array, scope: string) {
	const agreed = x25519.getSharedSecret(ownSecret, theirPublic);
	const base = await crypto.subtle.importKey("raw", own(agreed), "HKDF", false, ["deriveKey"]);
	return crypto.subtle.deriveKey(
		{
			name: "HKDF",
			hash: "SHA-256",
			salt: new Uint8Array(32),
			info: text(`ancora/caller/v1/${scope}`),
		},
		base,
		{ name: "HMAC", hash: "SHA-256", length: 256 },
		false,
		["sign", "verify"],
	);
}

const scopeOf = (route: string, person: string) => `${route}/${person}`;

export async function proveRequest(
	route: string,
	person: string,
	deviceSecret: Uint8Array,
	serverPublic: Uint8Array,
	payload: string,
	now: number,
): Promise<ProvenRequest> {
	const key = await sharedKey(deviceSecret, serverPublic, scopeOf(route, person));
	const proof = await crypto.subtle.sign("HMAC", key, text(`${now}.${payload}`));
	return { person, at: now, payload, proof: toHex(new Uint8Array(proof)) };
}

export async function provenByCaller(
	route: string,
	request: ProvenRequest,
	serverSecret: Uint8Array,
	personPublic: Uint8Array,
	now: number,
): Promise<boolean> {
	if (Math.abs(now - request.at) > VALID_MS) return false;
	const key = await sharedKey(serverSecret, personPublic, scopeOf(route, request.person));
	return crypto.subtle.verify(
		"HMAC",
		key,
		fromHex(request.proof),
		text(`${request.at}.${request.payload}`),
	);
}
