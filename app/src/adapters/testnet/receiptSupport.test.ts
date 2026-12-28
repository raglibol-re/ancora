import { beforeEach, describe, expect, it } from "vitest";
import { type ProvenRequest, provenByCaller } from "../../../shared/callerProof.ts";
import type { ReceiptDetails } from "../../domain/receipts.ts";
import { err, ok } from "../../domain/result.ts";
import { ruleError } from "../../domain/rules/model.ts";
import { newKeyPair, newOrganizationKey } from "./privateCrypto.ts";
import { createReceiptSupport } from "./receiptSupport.ts";
import type { postToServer } from "./serverRoutes.ts";

// The device's half against a stand-in for api/receipts.ts that keeps what it is sent.

const server = newKeyPair();
const ana = newKeyPair();
const key = newOrganizationKey();
const details: ReceiptDetails = {
	type: "expense",
	invoiceNumber: "2026-114",
	counterparty: "Boat Supplies",
	sphere: 3,
	ledgerAccount: "",
	missingReason: "",
	file: { name: "oars.pdf", type: "application/pdf", size: 4 },
};
const pdf = new Blob(["oars"], { type: "application/pdf" });

let stored: Record<string, unknown>[] = [];
const post = (async (_path: string, body: ProvenRequest) => {
	const proven = await provenByCaller(
		"receipts",
		body,
		server.secretKey,
		ana.publicKey,
		Date.now(),
	);
	if (!proven) return err(ruleError("not-allowed", "not proven"));
	const ask = JSON.parse(body.payload);
	if (ask.action === "add") stored.push({ ...ask, by: body.person, at: 5 });
	if (ask.action === "file") return ok({ file: stored.find((r) => r.id === ask.id)?.file });
	const receipts = stored.map(({ id, ref, by, at, epoch, details }) => {
		return { id, ref, by, at, epoch, details };
	});
	return ok({ marks: [{ ref: "pay-1", at: 5 }], receipts, requiredSince: null });
}) as unknown as typeof postToServer;

const support = (epoch: number, keys: Map<number, Uint8Array>, secret = ana.secretKey) =>
	createReceiptSupport(
		{
			post,
			failed: (message) => err(ruleError("not-allowed", message)),
			reads: {
				epochOf: async () => epoch,
				keysFor: async () => keys,
				deviceSecret: async () => secret,
			},
		},
		async () => server.publicKey,
	);

describe("receipts on the testnet", () => {
	beforeEach(() => {
		stored = [];
	});

	it("leave the device encrypted and come back readable", async () => {
		const receipts = support(1, new Map([[1, key]]));
		expect(await receipts.add("ORG", "ANA", "pay-1", details, pdf)).toEqual(ok(undefined));
		const sent = JSON.stringify(stored);
		expect(sent).not.toContain("Boat Supplies");
		expect(sent).not.toContain(btoa("oars"));

		const book = await receipts.load("ORG", "ANA");
		if (!book.ok) throw new Error(book.error.message);
		const [receipt] = book.value.receipts;
		expect(receipt).toMatchObject({ ref: "pay-1", by: "ANA", details });
		if (!receipt) throw new Error("no receipt");
		const file = await receipts.open("ORG", "ANA", receipt);
		expect(file.ok && (await file.value.text())).toBe("oars");
	});

	it("show as unreadable without the key, or in another movement's place", async () => {
		await support(1, new Map([[1, key]])).add("ORG", "ANA", "pay-1", details, pdf);
		const without = await support(1, new Map()).load("ORG", "ANA");
		expect(without.ok && without.value.receipts[0]?.details).toBeNull();
		stored = stored.map((one) => ({ ...one, ref: "pay-2" }));
		const moved = await support(1, new Map([[1, key]])).load("ORG", "ANA");
		expect(moved.ok && moved.value.receipts[0]?.details).toBeNull();
	});

	it("are never sent while the organization's details aren't private", async () => {
		const result = await support(0, new Map()).add("ORG", "ANA", "pay-1", details, pdf);
		expect(result.ok).toBe(false);
		expect(stored).toEqual([]);
	});

	it("are refused to a device with another key than the published one", async () => {
		const other = support(1, new Map([[1, key]]), newKeyPair().secretKey);
		expect((await other.load("ORG", "ANA")).ok).toBe(false);
	});
});
