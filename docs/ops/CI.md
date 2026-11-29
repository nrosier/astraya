# Continuous integration

What runs on GitHub Actions, and when. The workflow is `.github/workflows/ci.yml`; Docker, Pages, Release and CodeQL have workflows of their own.

## Jobs in `ci.yml`

| Job         | Runs on                            | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `commits`   | pull requests                      | Every commit subject parses as a conventional commit, since the changelog is drafted from them (`docs/ops/RELEASING.md`).                                                                                                                                                                                                                                                                                                                                                   |
| `check`     | pull requests and pushes to `main` | `npm ci`, ephemeris sync (verified against pinned SHA-256), corpus split, generated-constants check, format (Prettier), lint (`oxlint --type-aware .`), typecheck (`tsc -b`), unit tests (including the golden-chart gate), build and the bundle-size check.                                                                                                                                                                                                                |
| `e2e (n/5)` | pull requests and pushes to `main` | The Playwright suite, split into five shards that run in parallel. Each shard runs in Playwright's own container image (`mcr.microsoft.com/playwright`, tag matching the locked `@playwright/test`), so no browser or system library is installed during the job. It builds the app, then runs the spec files `scripts/e2e-shard.mjs n 5` picks for it, balanced by the durations in `e2e/shard-weights.json`. A failing shard uploads its traces as `playwright-report-n`. |
| `e2e`       | after the shards                   | One stable check that passes only when every shard passed.                                                                                                                                                                                                                                                                                                                                                                                                                  |

## Documentation-only pull requests

A `changes` job checks whether a pull request touches anything outside `docs/`, Markdown files and `.claude/`. If it doesn't, the e2e shards are skipped and the `e2e` check still reports success, so branch protection never waits on a check that never runs. The Docker workflow skips its pull-request image build for changes only under `docs/`, `test/`, `e2e/`, `.claude/` or in Markdown files. Pushes to `main` and release tags always run everything.

## Direct documentation pushes

For changes confined to `docs/`, push the intended commit to a branch named `docs-direct/<topic>`. CI runs the same required `check`, `commits`, and `e2e` checks on that commit. The staging branch must be based on current `origin/main`. The `e2e` check verifies the path restriction and reports success without running the browser shards.

After the checks pass, push that exact commit with `git push origin HEAD:main`. If `main` advances before the push, rebase and validate the new commit on the staging branch. Application changes still go through the regular pull-request workflow. Branch protection remains active for both workflows.

## Cancelling superseded runs

A new push to a pull request cancels that pull request's run in progress, so a fix-up push does not queue behind the run it replaces. Pushes to `main` are grouped by commit and are never cancelled.

## Verify image (by hand)

`.github/workflows/verify-image.yml` is run from the Actions tab (`gh workflow run verify-image.yml -f version=0.49.0`) and pushes nothing. It runs `cosign verify` on `latest` and on the version tag against this repository's workflow identity, checks that both tags resolve to one digest, runs `npm run docker:smoke` on a Linux runner and checks the image's revision label equals the commit, and checks that a plain `docker build .` still carries the label as `unknown`. The run log is the evidence the signing and revision issues (#1209, #1198) ask for.

## Security scan

`.github/workflows/security-scan.yml` runs on pushes and pull requests to `main`, weekly on Mondays and by hand. Syft builds a CycloneDX SBOM, Grype scans it, Trivy cross-checks CVEs and adds secret and IaC/Dockerfile checks, and both upload SARIF to Code Scanning. It reports only and does not fail a pull request. See `docs/ops/SECURITY-SCANS.md`.

## Lint

`npm run lint` (`oxlint --type-aware .`) is the gate, in the `check` job above. It replaced ESLint on 2026-11-08 (#1284, #1329): ESLint's `typescript-eslint` dependency pins a `typescript` peer range (`>=4.8.4 <6.1.0`) and throws at import time above it, which is what finally forced the move — `oxlint`'s own rules carry no such ceiling, which is also what let `typescript` move to 7 in the same change.

The rule set lives in `.oxlintrc.json` (`"typescript"` plugin for the type-aware rules, `"react"` for Hooks) plus `oxlint-plugins.js` for the one custom rule, `local/require-module-header` (CLAUDE.md's `@module` header requirement). Three rules the project used to enable under ESLint are nursery-only in oxlint and therefore absent: `@typescript-eslint/no-unnecessary-condition`, `@typescript-eslint/prefer-optional-chain`, `no-useless-assignment`; picked back up if oxlint stabilises them.

`npm run lint:fix` applies oxlint's autofixes. Neither needs `npm run ephe:sync` or `npm run corpus:split` first: linting reads no generated runtime data.

## Timings

Measured on 2026-11-03, before the shards (#1095): the single e2e job's test step took 813 s, and 508 s after #1093 removed an idle wait from the shared navigation helper. `check` takes about 5 minutes, of which the unit tests are about 100 s.

On 2026-11-06 the four shards' summed test time was 591, 658, 485 and 360 s (2,094 s over 72 spec files, `fullyParallel` off, so a file is the unit of sharding), with about a minute of setup per shard (`npm ci` 9 s, Playwright browser 16 s, build 27 s). The uneven split made the longest shard the wait, so the suite now runs as five shards balanced by spec duration (`scripts/e2e-shard.mjs`, weights in `e2e/shard-weights.json`, each modelled for its 4 workers, because a worker takes the next file in alphabetical order, so a long spec that sorts late starts late and sets the shard's end; the first balanced run left one shard at 246 s against 117 to 164 s for the others, so the split now models that and the weights come from that run). The second balanced run left one shard at 269 s (modelled 160 s) because it held four of the heavy specs (85 s or more: chart rendering, axe and viewport sweeps), which slow each other down on the same 4 vCPUs, so each heavy spec beyond the first on a shard now adds a 35 s penalty to its modelled time; a spec with no weight counts as the median, and the weights are worth refreshing from a CI log now and then. With eight shards by Playwright's own `--shard` the slowest shard still took 5m11 (test step 200 s against 88 s for the lightest).
