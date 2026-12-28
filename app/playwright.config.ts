import { defineConfig } from "@playwright/test";

// End-to-end tests against a deployed ancora on the Stellar testnet (the API functions don't run
// under `vite preview`). Signed flows use Chromium's virtual WebAuthn authenticator, so no real
// device is involved. Locally the installed Edge is used; CI installs Chromium.

export default defineConfig({
	testDir: "./e2e",
	// One flow builds on the previous step (pass → organization → money → payment).
	fullyParallel: false,
	workers: 1,
	// The public testnet RPC fails single flows now and then under load. In CI a flow gets one more
	// try: a real bug fails twice, and a flow that passes only the second time is reported as flaky
	// in the run's summary (.github/workflows/e2e.yml) instead of failing the night.
	retries: process.env.CI ? 1 : 0,
	timeout: 6 * 60_000,
	expect: { timeout: 90_000 },
	reporter: process.env.CI
		? [["list"], ["html", { open: "never" }], ["json", { outputFile: "e2e-results.json" }]]
		: "list",
	use: {
		baseURL: process.env.E2E_BASE_URL ?? "https://ancora-startup.vercel.app",
		channel: process.env.E2E_CHANNEL ?? (process.env.CI ? undefined : "msedge"),
		headless: true,
		viewport: { width: 1280, height: 800 },
		trace: "retain-on-failure",
		screenshot: "only-on-failure",
	},
});
