import { beforeEach, describe, expect, it, vi } from "vitest";
import { sql } from "./database.js";
import { connectionOf, takeShare } from "./usageLimits.js";

vi.mock("./database.js", () => ({ sql: vi.fn() }));

/** Every query answers with `rows`; resolves to the values each query was sent with. */
function databaseAnswers(rows: unknown[] | Error): unknown[][] {
	const sent: unknown[][] = [];
	const query = (_text: TemplateStringsArray, ...values: unknown[]) => {
		sent.push(values);
		return rows instanceof Error ? Promise.reject(rows) : Promise.resolve(rows);
	};
	vi.mocked(sql).mockReturnValue(query as unknown as ReturnType<typeof sql>);
	return sent;
}

const from = (address: string) =>
	new Request("https://ancora.example/api/relay", { headers: { "x-real-ip": address } });

beforeEach(() => vi.stubEnv("DEPLOYER_SECRET", "test-secret"));

describe("a caller's connection", () => {
	it("is the address for IPv4 and the /64 for IPv6", () => {
		expect(connectionOf("203.0.113.7")).toBe("203.0.113.7");
		expect(connectionOf("::ffff:203.0.113.7")).toBe("203.0.113.7");
		expect(connectionOf("2001:DB8:0001:2:3:4:5:6")).toBe("2001:db8:1:2");
		expect(connectionOf("2001:db8:1:2::9")).toBe("2001:db8:1:2");
		expect(connectionOf("2001:db8::9")).toBe("2001:db8:0:0");
	});
});

describe("daily shares", () => {
	it("let a caller through while the booking succeeds", async () => {
		databaseAnswers([{ id: 1 }]);
		await expect(takeShare(from("203.0.113.7"), "fees", 1n)).resolves.toBeUndefined();
	});

	it("refuse with 429 once a share or the total is used up", async () => {
		databaseAnswers([]);
		await expect(takeShare(from("203.0.113.7"), "fees", 1n)).rejects.toMatchObject({
			status: 429,
			message: expect.stringContaining("Try again tomorrow"),
		});
	});

	it("count one connection together, others apart, and never send the address", async () => {
		const sent = databaseAnswers([{ id: 1 }]);
		await takeShare(from("2001:db8:1:2::1"), "fees", 1n);
		await takeShare(from("2001:db8:1:2:9:9:9:9"), "fees", 1n);
		await takeShare(from("2001:db8:1:3::1"), "fees", 1n);
		const callers = sent.map((values) => values[1]);
		expect(callers[0]).toBe(callers[1]);
		expect(callers[2]).not.toBe(callers[0]);
		expect(JSON.stringify(sent)).not.toContain("2001");
	});

	it("don't stop a payment when the database is down, but say so in the log", async () => {
		databaseAnswers(new Error("no connection"));
		const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
		await expect(takeShare(from("203.0.113.7"), "fees", 1n)).resolves.toBeUndefined();
		expect(log).toHaveBeenCalledWith(expect.stringContaining("no connection"));
	});
});
