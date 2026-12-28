# CLAUDE.md: working rules for ancora

## Product
- Name: always **ancora**: lowercase, plain "a", no accent, also at sentence start, in UI, README, manifest. Never "Ancora", "ANCORA", "Âncora".
- ancora is a programmable stablecoin business account for organizations (clubs, companies, NGOs, teams) on Stellar. Neobank UX, Stellar in the background. Orgs set rules; the account enforces them.
- HackMeridian 2026, Genesis path, both tracks. **Hard deadline: Mon 26 Oct 2026, 12:00 Lisbon (UTC+0).** Then SCF #46 (8 Nov 2026), so code and docs must be build-on-able.
- Testnet only. Non-custodial: neither the platform nor the demo admin ever controls org funds. Fiat/KYB is the licensed partner's job.
- Legal wording: not a bank; no "interest" / "savings account"; balances not deposit-insured. Use "account", "Reserve", "earnings, variable".
- Everything simulated is labeled "Simulated" in UI and README. UI copy in English and German (`t()` from `ui/i18n.ts`, English text as the key, German in `ui/messages/de.ts` with the formal "Sie"; new text ships with its German), plain language, no crypto jargon (expert mode shows on-chain refs).
- Accessible: keyboard focus, contrast, `prefers-reduced-motion`.

## Layout
- `app/`: Vite + React + TS PWA **and** Vercel Functions (`app/api/`). Vercel Root Directory = `app`. One Vercel project serves `/`, `/app/*`, `/admin`, `/api/*`.
- `contracts/`: Rust Soroban workspace, one crate per contract, shared test vectors in one place.
- `scripts/`: testnet setup and ops. `docs/`: ROADMAP, ARCHITECTURE, DECISIONS. `design/`: Claude Design package (when it arrives).
- `app/src` layering (strict):
  - `domain/`: pure logic (rules engine, money, request lifecycle). No React, network, or Stellar SDK. Fully unit-tested.
  - `adapters/`: the only code touching the outside world (RPC, smart-account-kit, DeFindex, ramps, ancora's own API), each behind an interface defined next to the domain. Sample-data and testnet implementations are interchangeable; the sample adapter stays as demo fallback.
  - `features/<name>/`: UI per feature with its components, hooks, styles.
  - `ui/`: shared presentational components only.
  - `styles/tokens.css`: the **only** place for colors, fonts, radii, spacing, shadows (light + dark via `light-dark()`). Components use tokens only.
  - Brand assets only in `app/public/brand/`: final exports from `design/brand/` (see its README). Use them as they are; below 40 px use the small cut (`favicon.svg`), never scale the master. Colour pairs only: brass shield + starlight star on dark, night shield + brass star on light.
  - `design/` holds the Claude Design package (source of record, not shipped). Brass text uses `--color-accent-text`; `--color-accent` is for lines and marks.
- No barrel files, no `utils` dumping ground; name modules by what they do.

## Code rules
- TS strict, `noUncheckedIndexedAccess`, no `any`, no non-null assertions without an explaining comment. Biome is the only formatter/linter; zero warnings.
- Money = integer minor units everywhere, never floats; format only at the UI edge.
- Errors: typed results or explicit error classes; user-facing messages say what happened and how to fix it. No silent catches.
- Files past ~250 lines get split. Small functions, intent-revealing names, comments explain *why*.
- No dead code, commented-out code, `console.log`, or TODO without a `docs/ROADMAP.md`/issue reference. Delete mocks once real code replaces them (except the sample-data adapter).
- Dependencies: minimal, exact versions (`.npmrc save-exact`). Remove unused ones immediately.
- Rust: `cargo fmt`, `cargo clippy -- -D warnings`; no unwrap/expect in contract code; `#[contracterror]` errors; every public fn has a doc comment, an auth note, and tests incl. a strict-auth test without `mock_all_auths`.
- Never guess APIs: check official docs/source (developers.stellar.org, OpenZeppelin/stellar-contracts, stellar/smart-account-kit, paltalabs/defindex, apidocs.bridge.xyz, vercel.com/docs). Pinned: smart-account-kit 0.8.x, @stellar/stellar-sdk 16.4.x (not 17; 16.4 reads protocol 30), OZ stellar-contracts 0.8.0 → soroban-sdk 28.
- Stellar is the source of truth. The few off-chain records (discussions, encrypted receipts, pictures, push subscriptions, registry names, the scheduler's organization list) live in one Neon Postgres database: schema in `app/db/schema.sql` (apply with `pnpm db:schema`), access only through `app/api/_lib/database.ts`. No Vercel Blob. Anything new stored off-chain needs a justification in `docs/DECISIONS.md`.

## Workflow
- Before every push: `cd app && pnpm verify` (biome ci, tsc, vitest, build) and, once crates exist, `cd contracts && cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test`.
- Small conventional commits (`feat(rules): …`, `fix(pay): …`); never mix refactor and feature. Push to `main` after each meaningful step; Vercel deploys production from `main`. Confirm the deploy and live site after each push; a red CI blocks feature work.
- Demo admin: `/admin`, passphrase in `app/.env.local` (`ADMIN_PASSPHRASE`, set on Vercel by `scripts/setup-testnet.sh --sync-vercel`). The site-wide default data source is the `DEFAULT_DATA_SOURCE` env var (sample or testnet; changing it takes a redeploy).
- Secrets only in Vercel env vars / gitignored `.env*` files; `app/.env.example` documents them. `VITE_*` vars are public.
- **Frontend follows backend:** every technical change (engine, adapter, contract, relayer) ships with its UI in the same task: new states, errors, labels, expert-mode references, Simulated/Real tags.
- Update docs in the same commit as the feature: README (feature status table), `docs/ROADMAP.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `CHANGELOG.md`.
- Self-review the diff before committing (dead code, duplication, names).
- After each task: report what's real, simulated, unverified, and the live URL.
- Blocked > 30 min → stop and report options.

## Working notes for agents
- Start every session with `docs/HANDOFF.md` (state, accounts, runbook, open work); keep it current when state or open work changes. Human-facing rules are in `CONTRIBUTING.md`; keep both in step with this file.
- Gate commits on `pnpm verify`'s exit code, never on grepping its output.
- Git Bash heredocs break on backticks: write file content with the editor tools, not `cat <<EOF`.
- Reserved for the account owner (prepare the exact command, hand it over): uploading production secrets to GitHub or Vercel, deleting stores or branches with data, `curl | bash` installers, `cargo install`. Don't work around a refusal.
- Neon is reachable through its MCP server (project `twilight-breeze-67785613`); ask before any destructive call.
