# The `startup` branch

`startup` is where the product develops further. `main` is the original and stays as it was on 24 December 2026. The two share a repository and nothing else.

| | Original (`main`) | `startup` |
|---|---|---|
| Vercel project | `ancora` | `ancora-startup` (`prj_0FwI82sGrRB7roNGZZt8GpA6ecyS`) |
| Address | ancora-gray.vercel.app | ancora-startup.vercel.app |
| Database | Neon project `ancora` | its own, empty Neon project |
| Operator key (Stellar CLI) | `ancora-deployer` | `ancora-startup` |
| Release names on the Stellar Registry | `ancora-*` | `ancora-startup-*` |
| Contracts | ids in `main`'s `app/.env.testnet` | not deployed yet |

Passkeys belong to an address, so a pass from one app does not work in the other.

## Rules

- **Pull requests for this work go to `startup`**, never to `main`.
- **Bring changes from `main` over one by one** (`git cherry-pick`), not by merging. `main` contains reverts of pull requests 1 to 3, which live on here; a normal merge of them would silently remove those changes. The reverts up to `2c18d0c` are already recorded here as merged without their content (`git merge -s ours`), so an accidental merge doesn't undo them, but check the diff all the same.

- **Never run `pnpm db:schema`, `db:restore` or the scripts with the original's `app/.env.local`.** Use a separate checkout for `startup`.

## How the separation holds

- `app/vercel.json` skips the build unless `ANCORA_STAGE=startup` is set, which only the `ancora-startup` project does. The original project therefore never builds this branch. In `ancora-startup` the project setting skips every branch whose `vercel.json` doesn't opt in, `main` included.
- The build applies `app/db/schema.sql` when `DATABASE_URL` is set. It stops before writing anything if the connection belongs to the original's Neon project or to a copy branched from it (`app/db/applySchema.mjs`). Every statement there can run again, and previews share the branch's one database, so keep changes additive.
- `scripts/setup-testnet.sh` ignores contract ids in `app/.env.testnet` that another operator deployed, and names the Vercel project itself.

## Still to do

1. Make `startup` the production branch of `ancora-startup` (Vercel → Settings → Environments → Production → Branch Tracking).
2. Connect a new Neon database to `ancora-startup` through the Vercel Marketplace, for production and preview.
3. On the computer with the Stellar CLI, in a separate checkout: `scripts/setup-testnet.sh --sync-vercel` creates the operator key and the contracts, writes `app/.env.testnet` and sets the server settings. Commit that file.
4. Publish the first release: `scripts/publish-registry.sh`, then with `--publish`.

Until step 3, `app/.env.testnet` still names the original's contracts. The branch's server has no operator key, so it cannot send anything.
