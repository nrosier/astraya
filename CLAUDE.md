# CLAUDE.md — Astraya

## Onboarding

1. Read `CLAUDE.md` + `docs/ops/DEPENDENCIES.md`.
2. Check local `MAP.md` in target directory before inspecting files.
3. For UI work, read `docs/ui/UI-UX_GUIDELINES.md` before designing or changing a feature.
4. For UI shell, navigation, settings, chart-workspace, or migration work, also follow `docs/ui/UI-UX_IMPLEMENTATION_PLAN.md`.
5. Use `.claudeignore` to exclude search paths; every major directory maintains its own `MAP.md`.

## Documentation Maintenance

### MAP.md Format (Ultra-Lean Index)

Every directory's `MAP.md` is a fast-lookup index, **not** a narrative guide. Each file entry must fit on one line:

```markdown
- `filename.ts` — Domain purpose. Brief responsibility. Deps: `dep1`, `dep2`.
```

**Strict rules:**

- **One bullet per file** in flat Markdown list (no nested sections).
- **1–2 sentences max** per entry (combine purpose + responsibility concisely).
- **No code signatures, implementation details, or internal mechanics.** Include only what answers: "What domain does this file belong to?" and "What are its external dependencies?"
- **Dependency format:** Minimal path references (relative or module shorthand; e.g., `sync/auth-client`, `astro-names.messages`), comma-separated, no full paths.
- **Remove stale entries** and **add newly created files** on every significant change.
- **Target reduction:** 50–70% compression vs. verbose narrative style (e.g., 481 lines → ~180 for `src/ui/MAP.md`).

### File Changes Workflow

When creating/deleting/renaming files with significant responsibility:

- Update local `MAP.md`: add entry (one line) or remove stale reference.
- Add/verify JSDoc `@module` header: `@purpose`, `@conventions`, `@exports`.
- Update `docs/ops/DEPENDENCIES.md` if external dependencies change.

## Critical Commands

- `npm install` (Node >=26; use npm, not yarn/pnpm).
- `npm run check` (format/lint/typecheck/test gate; must pass before PR).
- `npm run test` (Vitest + **non-waivable NASA JPL 0.2″ golden-chart gate**).
- `npm run test:e2e` (Playwright against `dist/`; separate runner from `.test.ts`). Run it for UI/UX changes (the affected specs) and at releases; otherwise `npm run check` is the gate.
- `npm run docker:smoke` (release safety gate: Docker image + CSP/health check).
- `npm run corpus:audit` (tools/corpus-gen/; API keys required, costs money, never in CI).

## Strictly Enforced Boundaries

These cause build/CI failures if violated:

1. **`sweph-wasm` import boundary:** Only `src/ephemeris/`. All other code → `EphemerisProvider`.
2. **`tools/` import boundary:** `src/` CANNOT import from `tools/` (prevents shipping LLM tools in bundle).
3. **Tier 2 LLM import boundary:** Only `server/interpretation/llm-client.ts` calls LLM. `src/` can never import it (`test/no-runtime-llm-access.test.ts` enforces).

## Code Standards (Build/Lint Enforced)

- **TypeScript strict flags:** `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `noFallthroughCasesInSwitch`.
- **oxlint:** `.oxlintrc.json` mirrors ESLint's former `strictTypeChecked` + `stylisticTypeChecked` rule-for-rule, plus the `sweph-wasm`/`tools/` import boundaries, the `local/require-module-header` rule (`oxlint-plugins.js`) and the React Hooks rules. No `!` assertions; `interface` not `type`; no floating promises. `npm run lint` runs `oxlint --type-aware .` (syntactic rules plus the type-aware ones, via `tsgolint`); `npm run lint:fix` applies its autofixes.
- **JSDoc:** Every `src/`, `server/`, and `tools/` `.ts`/`.tsx`/`.mjs` file must have an `@module` header (`@purpose`, `@conventions`, `@exports`) — lint-enforced (`.oxlintrc.json`/`oxlint-plugins.js`'s `local/require-module-header`); the header must come before the first import or statement (prose comments may precede it). `test/`/`e2e/`/`scripts/`/config files are exempt; most already carry their own descriptive top-of-file prose instead.
- **Pattern:** Pure TS (`.ts`), thin React (`.tsx`); test math directly in `.ts`.
- **Domain Integrity:** No invented numbers/orbs; cite sources or reference tests for all house systems/conventions.
- **Dependencies:** AGPL-3.0 compatible only (MIT/BSD/Apache-2.0/ISC/CC0/BlueOak-1.0.0); MPL-2.0 is allowed for development-only dependencies that are not shipped in the client bundle or the runtime image; fonts may also be SIL OFL 1.1 or the Bitstream Vera licence (#655). Heavy deps use dynamic `import()`. `scripts/check-bundle-size.mjs` enforces lazy loading.
- **Zero tolerance (purist standard):** All code must build with no errors and no warnings — `npm run check` clean, not just passing; a warning left in place is a defect, not a nit. Docs are Markdown only: no HTML counterparts of `.md` files. Every `.md` file must be valid Markdown with no non-standard syntax and no editor-only shortcuts.

## i18n & Testing

- **i18n:** Co-located `*.messages.ts` with `{ en, nl }` pairs; both locales must have parity.
- **Testing:** Real Swiss Ephemeris via `test/engine-harness.ts` (no mocks). Never hit paid APIs in automated runs.

## Git Workflow

- **Commits:** `type(scope): subject` where scope is issue # (e.g., `feat(#441): ...`). Release automation parses this.
- **Issues:** Close an issue once its fix is merged to main and every checkbox in its body is ticked (`- [x]`); no release is needed. Tick checklist items as PRs land.
  - Labels: `partially-fixed` when work starts; `fixed` when merged; add `waiting-for-release` to a `fixed` issue until the release containing it is tagged.
  - Labels must match the issue state. Once every box is ticked and the fix is merged, `fixed` replaces `partially-fixed`. Once the release containing the fix is tagged, `waiting-for-release` is removed.
  - Before closing, count unticked `- [ ]` lines in the body; do not close if any remain. Use the `astraya-issue-close` skill for this sequence.
  - **Dependencies:** when creating or triaging an issue, link every hard dependency on a still-open issue with a native GitHub "blocked by" link (`gh api -X POST repos/nrosier/astraya/issues/<blocked>/dependencies/blocked_by -F issue_id=<blocker database id>`; the id comes from `gh api repos/nrosier/astraya/issues/<n> --jq .id`, not the issue number). Link only stated or code-justified dependencies, check for cycles first, and keep soft relations ("coordinate with") as prose. Keep a "Blocked by #N" line in the body too.
  - **Decisions:** ask every question and record every decision through the AskUserQuestion dialogue box, never as free text in chat. Once the owner answers, post the question and the chosen answer as a comment on the GitHub issue (`gh issue comment <#> --body ...`) before acting on it.
- **Record everything on the issue:** every decision, owner review verdict (verbatim), blocker, question, test or assertion change and the pull request that answers it goes on the issue as a comment, not only in chat. Anything that needs the owner is noted there and the work moves on to another issue.
- **UI visual sign-off:** the "checked at 390x844, 1280x800 and 3440x1440 in light and dark" box is ticked from the owner's own review, not the coder's look. Follow `docs/ops/VISUAL-REVIEW.md`: capture the screens, build the screenshot review page, publish it as a private artifact, record each verdict on its issue, fix what is marked "needs a change", and review again. Check the visual coherence rules in that doc (aligned, equal-sized controls, content in cards with the title inside, time selector and Export right-aligned) before showing anything.
- **PR bodies:** write "Part of #N" or "Refs #N", never "Fixes", "Closes" or "Resolves" (GitHub auto-closes on merge). Commit scope for several issues is `fix(#580/#581)`, not with a comma.
- **Stacked PRs:** do not use `gh pr merge --delete-branch` on a base PR that has stacked PRs; GitHub closes them.
- **Releases:** Touch `package.json`, `package-lock.json`, `CHANGELOG.md`, `README.md` badge. Semantic versioning.

## Multi-Agent Routing & Verification

### Deterministic gates decide, not model voting

- The arbiter for a change is deterministic: `tsc -b`, `npm run lint`, the Vitest files it touches, the Playwright spec for a UI change, and the bundle budget (`node scripts/check-bundle-size.mjs`, `EAGER_JS_BUDGET_BYTES` 665600, never raised). Prose agreement between agents is not evidence.
- A single implementing agent is paired with those gates. Do not ask several agents to vote on a fix.

### Agent mapping (existing agents only)

Use the agents that exist in `~/.claude/agents/` and `.claude/agents/`. The shorthand names in older notes map as follows; no agent file's `model:` is changed by this section.

- `haiku-explorer` = `explorer` (Haiku): read-only discovery.
- `haiku-coder` = `coder` (Haiku): scoped implementation.
- `sonnet-engineer` = `engineer` (Sonnet): root-cause work and specs where the issue is ambiguous.
- `opus-architect` = `architect` (Opus): design and cross-layer trade-offs.
- `opus-code-reviewer` = `deep-reviewer` (Opus): final review of a non-trivial diff.

### Pipeline

1. **Fan-out discovery (explorer):** run two or three `explorer` agents at once, each on a distinct, non-overlapping file or subsystem. They return paths, line numbers and raw findings. They never design fixes.
2. **Lock the spec:** if the issue spec is explicit (exact tokens, geometry, DOM structure, target files), skip to step 3. If it is ambiguous or spans layers, have `engineer` or `architect` write a file-by-file spec first.
3. **Implement and verify (coder):** dispatch one `coder` with the locked spec. It runs `tsc`, `vitest`, the Playwright spec for a UI change and the bundle gate in a loop until green. It must not modify or weaken an existing test assertion unless the spec says to, and it reports any assertion it changed.
4. **Circuit breaker:** if `coder` cannot make the gates green after two iterations, stop retrying. Escalate the exact error output and the diff to `engineer`.
5. **Final review (deep-reviewer):** run `deep-reviewer` on the final `git diff` for a multi-file change, or when bundle headroom is under about 2,000 bytes. It audits token drift, accidental eager imports and layout regressions before merge.

## Environment (macOS / BSD)

- **Host:** macOS (BSD userland, NOT GNU/Linux).
- **CLI Rules:** Avoid GNU flags (`cat -A`, `grep -P`, `date -d`, `readlink -f`).
- **BSD Equivalents:** `od -c` (non-printables), `grep -E` (regex), `sed -i ''` (in-place edit), `stat -f` / `realpath` (dates/paths).
- **rtk (Rust Token Killer):** the owner runs shell commands through rtk, which filters and compresses command output, so output can differ from what the tool normally prints (shortened, summarised, or with lines dropped). Do not rely on a summarised result: check the exit code, and re-run the raw command when output looks truncated or a check seems to pass or fail without detail. Run it unfiltered with `rtk bypass <cmd>`.
