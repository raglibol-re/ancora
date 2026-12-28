import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The browser blocks what vercel.json doesn't allow, and only in the deployed app: a new address
// in the network settings has to be added there too, which this test catches first.

const read = (file: string) => readFileSync(new URL(`../../../${file}`, import.meta.url), "utf8");

type VercelConfig = { headers: { source: string; headers: { key: string; value: string }[] }[] };

const policy = new Map(
	(JSON.parse(read("vercel.json")) as VercelConfig).headers
		.flatMap((rule) => (rule.source === "/(.*)" ? rule.headers : []))
		.find((header) => header.key === "Content-Security-Policy")
		?.value.split("; ")
		.map((directive) => {
			const [name = "", ...sources] = directive.split(" ");
			return [name, sources] as const;
		}),
);

const setting = (name: string) =>
	new RegExp(`^${name}=(.+)$`, "m").exec(read(".env.testnet"))?.[1]?.trim() ?? "";

describe("the content security policy", () => {
	it("lets the app reach every service of the network settings", () => {
		const services = [
			setting("VITE_STELLAR_RPC_URL"),
			setting("VITE_STELLAR_HORIZON_URL"),
			setting("VITE_FX_RATES_URL"),
			`https://${setting("VITE_ANCHOR_HOME_DOMAIN")}`,
		];
		for (const service of services) {
			expect(policy.get("connect-src")).toContain(new URL(service).origin);
		}
	});

	it("runs only akkeri's own scripts and lets nobody frame the app", () => {
		expect(policy.get("script-src")).toEqual(["'self'", "'wasm-unsafe-eval'"]);
		expect(policy.get("frame-ancestors")).toEqual(["'none'"]);
		expect(policy.get("default-src")).toEqual(["'self'"]);
	});
});
