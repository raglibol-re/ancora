// Writes the night's E2E outcome as Markdown for the GitHub run summary (.github/workflows/e2e.yml):
// flows that passed only on their second try are listed, so a recurring one gets looked at before
// it hides a real bug (the Lifeline summary bug, 23 Dec 2026, looked like testnet noise).
// Usage: node e2e/flakySummary.mjs e2e-results.json

import { readFileSync } from "node:fs";

const file = process.argv[2];
if (!file) {
	process.stderr.write("Usage: node e2e/flakySummary.mjs <playwright json report>\n");
	process.exit(1);
}

const report = JSON.parse(readFileSync(file, "utf8"));
const byStatus = { expected: [], flaky: [], unexpected: [], skipped: [] };

function walk(suite) {
	for (const spec of suite.specs ?? []) {
		for (const test of spec.tests ?? []) byStatus[test.status]?.push(`${spec.file}: ${spec.title}`);
	}
	for (const child of suite.suites ?? []) walk(child);
}
for (const suite of report.suites ?? []) walk(suite);

const lines = [
	"## End-to-end flows",
	"",
	`${byStatus.expected.length} passed, ${byStatus.flaky.length} passed only on the second try, ${byStatus.unexpected.length} failed.`,
];
if (byStatus.flaky.length > 0) {
	lines.push("", "**Passed only on the second try** (look into any that recur):", "");
	for (const title of byStatus.flaky) lines.push(`- ${title}`);
}
if (byStatus.unexpected.length > 0) {
	lines.push("", "**Failed twice:**", "");
	for (const title of byStatus.unexpected) lines.push(`- ${title}`);
}
process.stdout.write(`${lines.join("\n")}\n`);
