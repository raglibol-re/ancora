import { x25519 } from "@noble/curves/ed25519.js";
import { describe, expect, it } from "vitest";
import { provenByCaller, proveRequest } from "./callerProof.js";

const server = x25519.keygen();
const ana = x25519.keygen();
const eve = x25519.keygen();
const now = 1_798_000_000_000;
const route = "receipts";

const proven = (secret = ana.secretKey, person = "ANA") =>
	proveRequest(route, person, secret, server.publicKey, '{"action":"list"}', now);

describe("a caller's proof", () => {
	it("holds for the person whose published key made it", async () => {
		const request = await proven();
		expect(await provenByCaller(route, request, server.secretKey, ana.publicKey, now)).toBe(true);
	});

	it("fails when someone else claims to be them", async () => {
		const request = await proven(eve.secretKey);
		expect(await provenByCaller(route, request, server.secretKey, ana.publicKey, now)).toBe(false);
	});

	it("fails for a changed request, person, route or time", async () => {
		const request = await proven();
		const check = (changed: Partial<typeof request>, onRoute = route) =>
			provenByCaller(onRoute, { ...request, ...changed }, server.secretKey, ana.publicKey, now);
		expect(await check({ payload: '{"action":"file"}' })).toBe(false);
		expect(await check({ person: "EVE" })).toBe(false);
		expect(await check({ at: now + 1 })).toBe(false);
		expect(await check({ proof: "zz" })).toBe(false);
		expect(await check({}, "other")).toBe(false);
	});

	it("expires", async () => {
		const request = await proven();
		const later = now + 6 * 60_000;
		expect(await provenByCaller(route, request, server.secretKey, ana.publicKey, later)).toBe(
			false,
		);
	});
});
