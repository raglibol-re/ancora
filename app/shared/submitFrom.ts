// Who sends transactions to Stellar: "server" (ancora's relayer, the default) or "device" (the
// person's own device, with a fee key it holds). One setting for both sides: VITE_SUBMIT_FROM is
// built into the client and read by the Vercel Functions. See docs/DECISIONS.md, 2026-12-28.

export type SubmitFrom = "server" | "device";

export function submitFrom(value: unknown): SubmitFrom {
	return value === "device" ? "device" : "server";
}
