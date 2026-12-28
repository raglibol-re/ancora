import { describe, expect, it } from "vitest";
import { fitsPrivately, isPrivateNote } from "../../domain/privateNote.ts";
import {
	decryptNote,
	encryptNote,
	newKeyPair,
	newOrganizationKey,
	openBytes,
	sealBytes,
	unwrapKey,
	wrapKey,
} from "./privateCrypto.ts";

describe("private details", () => {
	it("reach a member only through their own key", async () => {
		const organizationKey = newOrganizationKey();
		const ana = newKeyPair();
		const outsider = newKeyPair();
		const wrapped = await wrapKey(organizationKey, ana.publicKey);
		expect(wrapped.length).toBeLessThanOrEqual(160);
		expect(await unwrapKey(wrapped, ana.secretKey)).toEqual(organizationKey);
		await expect(unwrapKey(wrapped, outsider.secretKey)).rejects.toThrow();
	});

	it("encrypt notes that fit on-chain and read back only with the epoch's key", async () => {
		const key = newOrganizationKey();
		const text = "Coach fees, October (Ana and Rui)";
		expect(fitsPrivately(text, 1)).toBe(true);
		const note = await encryptNote(text, key, 1);
		expect(isPrivateNote(note)).toBe(true);
		expect(note.length).toBeLessThanOrEqual(140);
		expect(note).not.toContain("Coach");
		expect(await decryptNote(note, new Map([[1, key]]))).toBe(text);
		expect(await decryptNote(note, new Map([[2, key]]))).toBeNull();
		expect(await decryptNote(note, new Map([[1, newOrganizationKey()]]))).toBeNull();
		// Always another character: a fixed one matches the original once in a while.
		const at = note.length - 10;
		const tampered = `${note.slice(0, at)}${note[at] === "A" ? "B" : "A"}${note.slice(at + 1)}`;
		expect(await decryptNote(tampered, new Map([[1, key]]))).toBeNull();
	});

	it("know when a note is too long to encrypt into a reference", () => {
		expect(fitsPrivately("x".repeat(70), 1)).toBe(true);
		expect(fitsPrivately("x".repeat(80), 1)).toBe(false);
	});

	it("open a sealed file only with its key and in its place", async () => {
		const key = newOrganizationKey();
		const file = new TextEncoder().encode("invoice");
		const sealed = await sealBytes(file, key, "org/pay-1/file");
		expect(await openBytes(sealed, key, "org/pay-1/file")).toEqual(file);
		await expect(openBytes(sealed, key, "org/pay-2/file")).rejects.toThrow();
		await expect(openBytes(sealed, newOrganizationKey(), "org/pay-1/file")).rejects.toThrow();
	});
});
