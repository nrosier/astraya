# Repository Audit & Review Report — Astraya

## Executive Summary

- **Overall Code Health Score:** 85%
- **Overall Score Justification & Path to 100%:** The largest deductions come from stale authentication decisions, retained interpretations after erasure, unbounded sync work, offline report failure, and release tags moving before smoke verification. First close the credential and erasure races. Then bound relay work, ship and verify offline interpretation, and move verification before image promotion. The remaining steps and acceptance criteria are indexed below.
- **Key Strengths:**
  - Strict TypeScript and type-aware lint run alongside the real Swiss Ephemeris/JPL oracle in CI. The ephemeris data and generated constants have independent integrity checks. `.github/workflows/ci.yml:56–87`, `test/golden-chart.test.ts:88`.
  - Sync checks both authenticated identity and the client’s intended account. The relay scopes queries to that account and refuses sync when the encryption key is absent. `server/ops/routes.ts:93–107, 126–137, 268–296`.
  - The shipped build is 559,009 eager JS bytes against a 665,600-byte ceiling. Swiss Ephemeris, the admin UI, and geocoding dependencies remain lazy. `scripts/check-bundle-size.mjs`, `vite.config.ts:160–174`.
  - Chromium covers real chart, account, accessibility, restore, and multi-device workflows against Fastify and SQLite fixtures. `playwright.config.ts:10–26`, `e2e/accessibility.spec.ts:25–60`, `e2e/global-setup.ts:15–39`, `e2e/multi-device-sync.spec.ts:90–145`.
- **Primary Risk Areas:**
  - A local login can use credentials read before a completed reset. An asynchronous generation can persist a result after the linked record has been erased. **SEC-01, SEC-02**.
  - A sync response can aggregate tens of megabytes of legitimate note data and block the shared server process. A purge scans and decrypts the account’s whole log for each target. **PERF-01, PERF-03**.
  - Offline mode loses static interpretation text, and relay rejections can leave a device with divergent data and a healthy sync indicator. **LF-01, LF-02, LF-04**.
  - Docker publishes consumer tags and signs the digest before smoke and revision verification. **QA-01**.
  - The full Vitest gate hit four timeouts and a fixed-delay durability assertion. **QA-04**.

### Domain Health & Findings Summary

| Domain                                | Score (%) | Critical | High  | Medium |  Low  | Total Findings |
| :------------------------------------ | :-------: | :------: | :---: | :----: | :---: | :------------: |
| Application Security & Data Privacy   |    72%    |    0     |   2   |   1    |   0   |       3        |
| Architectural Integrity & Boundaries  |    92%    |    0     |   0   |   2    |   0   |       2        |
| Code Quality, Maintainability & Types |    92%    |    0     |   0   |   2    |   0   |       2        |
| Performance & Resource Management     |    80%    |    0     |   1   |   2    |   0   |       3        |
| UI, UX & Accessibility (a11y)         |    91%    |    0     |   0   |   2    |   1   |       3        |
| i18n & Local-First Integrity          |    76%    |    0     |   1   |   3    |   0   |       4        |
| Test Coverage & Quality Assurance     |    76%    |    0     |   1   |   3    |   0   |       4        |
| Documentation & Agent Maintainability |    97%    |    0     |   0   |   0    |   3   |       3        |
| **Total**                             |  **85%**  |  **0**   | **5** | **15** | **4** |     **24**     |

**Scoring.** Each domain starts at 100. Deduct 25 per CRITICAL, 12 per HIGH, 4 per MEDIUM, and 1 per LOW. Assign each finding to one domain. The overall score is the equal-weight mean, rounded to the nearest percentage point, with half points rounded up. The scores measure the findings at the audited revision against this rubric.

---

## Gap Analysis & Pathway to 100% by Domain

### 1. Application Security & Data Privacy (72% / 100%)

- **Deduction Reasons** — Password verification spans a mutable credential boundary, interpretation erasure omits later writes, and private API responses remain eligible for HTTP cache storage. **SEC-01–03**.
- **Actionable Remediation to Reach 100%** — (1) Bind session creation to the active credential revision and revoke existing sessions in the password-change transaction. Verify that only current credentials can produce a usable session after reset. (2) Commit saved results through a repository method that honours permanent-erasure markers. Add controlled provider-completion and erase-order tests for both person roles. (3) Apply `private, no-store` to private API responses and verify the application and reverse-proxy behavior.

### 2. Architectural Integrity & Boundaries (92% / 100%)

- **Deduction Reasons** — Source-boundary checks omit import forms that Vite can resolve. A genuinely wedged worker continues holding the sole queued calculator after the client reports a timeout. **ARCH-01–02**.
- **Actionable Remediation to Reach 100%** — (1) Resolve import edges from syntax and enforce each boundary independently. Test static, deferred, side-effect, and type-only forms with small fixture modules. (2) Reset the worker generation on sustained unresponsiveness and prove that a fresh calculation completes after a stuck request. Preserve the existing restart limit and serial execution.

### 3. Code Quality, Maintainability & Type Safety (92% / 100%)

- **Deduction Reasons** — The planetary-hour resolver assumes a maximum 24-hour rise-to-rise interval. Two restore entry points allow earlier file reads to overwrite a later selection. **QUAL-01–02**.
- **Actionable Remediation to Reach 100%** — (1) Search a bounded preceding interval and validate the bracketing solar events. Pin both sides of sunrise with real-engine fixtures. (2) Give each staged selection exclusive ownership of its preview and status. Test out-of-order success and error handling before committing selected records.

### 4. Performance & Resource Management (80% / 100%)

- **Deduction Reasons** — Pull pages and account quota count operations without byte bounds. Restore eagerly materializes and parses arbitrary file sizes on the UI thread. Erasure performs a synchronous full-account decrypt scan per target. **PERF-01–03**.
- **Actionable Remediation to Reach 100%** — (1) Introduce explicit continuation and account byte accounting with backwards-compatible paging. Validate server memory, response bytes, and round-trip convergence on representative large logs. (2) Bound input bytes and candidate counts, then move substantial parse and staging work off the UI thread. (3) Introduce an account-scoped operation-to-entity lookup with a resumable migration, and benchmark erasing a person with notes from large logs.

### 5. UI, UX & Accessibility (91% / 100%)

- **Deduction Reasons** — Clipboard controls offer incomplete error feedback, the person switcher exposes conflicting popup semantics, and the first service worker installation can reload an active form. **UX-01–03**.
- **Actionable Remediation to Reach 100%** — (1) Use one localized clipboard operation with availability, rejection, and success handling, and keep the existing download paths. (2) Align the person switcher’s trigger and popup roles, and test focus on open, Escape, and dismissal by keyboard. (3) Keep the current document during first install and reload only for a deliberately applied update. Verify that activation preserves unsaved input.

### 6. Internationalization & Local-First Integrity (76% / 100%)

- **Deduction Reasons** — Static reports lack offline corpus data, pull diagnostics are lost or hidden, import errors leak English into Dutch, and adoption can treat held-back records as mirrored. **LF-01–04**.
- **Actionable Remediation to Reach 100%** — (1) Cache versioned locale chunks and verify their offline availability. (2) Persist rejected or skipped pull sequences and surface a localized incomplete-sync state with a recovery path. (3) Map interchange errors through structured data into both locales. (4) Reconcile adoptions against per-record relay acknowledgements and preserve any held-back work separately.

### 7. Test Coverage & Quality Assurance (76% / 100%)

- **Deduction Reasons** — Release verification happens after publication, the browser suite only exercises Chromium, actionable scanner results have no PR gate, and timed test cases lose reliability under suite load. **QA-01–04**.
- **Actionable Remediation to Reach 100%** — (1) Verify both platform images before promotion and test failed promotion with a disposable registry. (2) Exercise representative cross-engine and offline-reload journeys, then record manual assistive-technology checks. (3) Gate newly introduced actionable scanner findings with an audited exception policy. Exercise clean, failing, and exception cases in CI. (4) Join durable-write completion and balance the long-running suites within measured worker and timeout budgets. Check that the full gate is repeatable under normal CI load.

### 8. Documentation & Agent Maintainability (97% / 100%)

- **Deduction Reasons** — Product privacy and sync copy misstates network and server behavior, dependency guidance misstates Docker CI, and the module-header rule enforces a weaker contract than the guide. **DOC-01–03**.
- **Actionable Remediation to Reach 100%** — (1) Update the README with the product’s observed data flows. (2) Link dependency and release guidance to the existing PR smoke job, its scope, and the production promotion check. (3) Align header lint or onboarding text with the actual tag and file rules, then automate active map-path checks.

---

## Prioritized Action Plan

### 🚨 Urgent / Immediate Priority (P0)

| ID     | Finding                                                     | Location                                  | Criticality | Effort   | Scope             |
| :----- | :---------------------------------------------------------- | :---------------------------------------- | :---------- | :------- | :---------------- |
| SEC-01 | Login can commit after the verified credential is replaced  | `server/auth/routes.ts:100–137`           | HIGH        | MODERATE | TARGETED_REFACTOR |
| SEC-02 | A delayed interpretation write can undo server-side erasure | `server/interpretation-routes.ts:778–825` | HIGH        | MODERATE | TARGETED_REFACTOR |

### ⚠️ High Priority / Next Release (P1)

| ID      | Finding                                                                       | Location                                                                     | Criticality | Effort   | Scope             |
| :------ | :---------------------------------------------------------------------------- | :--------------------------------------------------------------------------- | :---------- | :------- | :---------------- |
| PERF-01 | Sync pull pages and quota lack a byte limit                                   | `server/ops/routes.ts:27–37, 292–312`                                        | HIGH        | COMPLEX  | TARGETED_REFACTOR |
| LF-01   | Committed interpretation text is unavailable offline                          | `src/pwa/routing.ts:35–54`                                                   | HIGH        | MODERATE | TARGETED_REFACTOR |
| QA-01   | Consumer image tags move before smoke and revision checks                     | `.github/workflows/docker.yml:109–180`                                       | HIGH        | MODERATE | TARGETED_REFACTOR |
| SEC-03  | Private API replies can be stored by HTTP caches                              | `server/index.ts:217–224`                                                    | MEDIUM      | EASY     | QUICK_FIX         |
| ARCH-01 | Import-boundary guards cover an incomplete set of edges                       | `.oxlintrc.json:222–241`, `test/no-runtime-llm-access.test.ts:69–86`         | MEDIUM      | MODERATE | TARGETED_REFACTOR |
| ARCH-02 | A stuck ephemeris request can leave the worker queue blocked                  | `src/ephemeris/client.ts:254–265`                                            | MEDIUM      | MODERATE | TARGETED_REFACTOR |
| QUAL-01 | Planetary hour can report no sunrise shortly before a normal dawn             | `src/domain/planetary-hour.ts:34–45`                                         | MEDIUM      | EASY     | QUICK_FIX         |
| QUAL-02 | A superseded file can replace the active import preview                       | `src/ui/PersonFileActions.tsx:102–136`                                       | MEDIUM      | MODERATE | TARGETED_REFACTOR |
| PERF-03 | Permanent erasure decrypts the whole account log per target                   | `server/ops/purge.ts:100–113`                                                | MEDIUM      | COMPLEX  | TARGETED_REFACTOR |
| UX-01   | Clipboard failure has incomplete feedback and capability checks               | `src/ui/SortableTable.tsx:250–261`, `src/ui/TotpEnrolmentPanel.tsx:204–208`  | MEDIUM      | EASY     | QUICK_FIX         |
| UX-03   | First-visit service worker activation can discard unsaved form input          | `src/pwa/register.ts:67–76`                                                  | MEDIUM      | MODERATE | TARGETED_REFACTOR |
| LF-02   | Pull rejects can disappear behind a healthy sync state                        | `src/sync/engine.ts:443–476`                                                 | MEDIUM      | MODERATE | TARGETED_REFACTOR |
| LF-04   | Adoption commits without reconciling skipped operations                       | `src/sync/engine.ts:312–320`, `src/ui/session-context.tsx:422–438`           | MEDIUM      | MODERATE | TARGETED_REFACTOR |
| QA-02   | PWA and local storage lack a cross-engine browser gate                        | `playwright.config.ts:26`, `.github/workflows/ci.yml:143–149`                | MEDIUM      | MODERATE | TARGETED_REFACTOR |
| QA-03   | PR scans report high-risk results without blocking new regressions            | `.github/workflows/security-scan.yml:124–135, 178–190, 272–295`              | MEDIUM      | MODERATE | TARGETED_REFACTOR |
| QA-04   | Fixed sleeps and timing-sensitive workloads make the test gate load-sensitive | `test/ui-orb-library-editor-1220.test.tsx:163–172`, `vite.config.ts:182–183` | MEDIUM      | MODERATE | TARGETED_REFACTOR |

### 📋 Backlog / Technical Debt (P2)

| ID      | Finding                                                   | Location                                  | Criticality | Effort   | Scope             |
| :------ | :-------------------------------------------------------- | :---------------------------------------- | :---------- | :------- | :---------------- |
| PERF-02 | Import reads and stages entire files on the UI thread     | `src/ui/PreferencesView.tsx:225–265`      | MEDIUM      | MODERATE | TARGETED_REFACTOR |
| LF-03   | AAF import errors contain English text in Dutch           | `src/ui/PreferencesView.tsx:247–255`      | MEDIUM      | EASY     | QUICK_FIX         |
| UX-02   | The person switcher announces a menu and opens a dialog   | `src/ui/PersonSwitcher.tsx:86–104`        | LOW         | EASY     | QUICK_FIX         |
| DOC-01  | README misstates demo egress and sync behavior            | `README.md:43–52, 80–84`                  | LOW         | EASY     | QUICK_FIX         |
| DOC-02  | Dependency inventory understates Docker CI smoke coverage | `docs/ops/DEPENDENCIES.md:76–86`          | LOW         | EASY     | QUICK_FIX         |
| DOC-03  | The module-header gate checks only one tag                | `CLAUDE.md:59`, `oxlint-plugins.js:18–25` | LOW         | EASY     | QUICK_FIX         |

---

## Detailed Findings by Theme

### 1. Security & Data Privacy

#### [SEC-01] Login can commit after the verified credential is replaced

- **Location:** `server/auth/routes.ts:100–137, 333–348`, `server/auth/identity.ts:143–155`, `server/auth/sessions.ts:75–87, 143–145`.
- **Classification:** `Criticality: HIGH` | `Urgency: IMMEDIATE` | `Effort: MODERATE` | `Scope: TARGETED_REFACTOR`
- **Issue** — Local login reads the stored hash, awaits Argon2 verification, and uses the earlier credential object to create a session. The subsequent throttle and second-factor checks do not verify that the password hash is still current. Reset conditionally consumes its token and revokes sessions that already exist. Session insertion has no credential-revision condition, so the two handlers do not share an invariant that excludes sessions created from retired credentials.
- **Impact** — A completed password reset does not provide a reliable session-revocation boundary for an overlapping, previously accepted password verification. Enabled TOTP still applies. This finding comes from source and SQL inspection.
- **Recommended Remediation** — Re-read active identity and password revision after the verification await. Put the revision check, second-factor consumption where applicable, and session insertion behind one synchronous write boundary. Consume the reset token, advance the revision, and revoke sessions atomically. Assert that post-reset sessions are issued only against the current revision, including when password verification completes late. The session-insertion path should perform the equivalent of this guard under its write boundary.

  ```typescript
  const active = getUserCredentialsByUsername(db, username);
  const canIssueSession =
    valid &&
    credentials !== null &&
    active !== null &&
    active.user.disabledAt === null &&
    active.passwordHash !== null &&
    active.user.id === credentials.user.id &&
    active.passwordHash === credentials.passwordHash;
  ```

#### [SEC-02] A delayed interpretation write can undo server-side erasure

- **Location:** `server/interpretation-routes.ts:583–591, 778–825`, `server/interpretation/results.ts:57–82`, `server/ops/purge.ts:62–66, 95–98, 115–123`.
- **Classification:** `Criticality: HIGH` | `Urgency: IMMEDIATE` | `Effort: MODERATE` | `Scope: TARGETED_REFACTOR`
- **Issue** — Erasure records a permanent marker and deletes existing results for a primary person, or clears the partner link on results that stay. Generation validates the shape of the identifiers, awaits the provider, and calls an unconditional result insert. The result writer never consults the erasure state. The relay’s deny list protects operation rows. The interpretation table can admit a new link after erasure.
- **Impact** — Server-side retention can diverge from the person-erasure contract. A previously initiated result can become retrievable for an erased primary person, or a partner link can reappear. The issue applies to deployments using both encrypted sync and saved AI history.
- **Recommended Remediation** — Centralize result admission in SQLite where the erasure marker is durable. Suppress storage for an erased primary person and clear an erased partner link in the same transaction as any permitted save. Preserve usage reconciliation for a completed provider call. Check the postcondition that an erased person stays erased across either completion order. The guard belongs inside the persistence transaction.

  ```typescript
  if (personId !== undefined && isEntityPurged(db, userId, 'person', personId)) {
    return;
  }
  const partnerForStorage =
    partnerPersonId !== undefined && !isEntityPurged(db, userId, 'person', partnerPersonId)
      ? partnerPersonId
      : undefined;
  ```

#### [SEC-03] Private API replies can be stored by HTTP caches

- **Location:** `server/index.ts:217–224`, `server/ops/routes.ts:298–312`, `server/interpretation-routes.ts:834–881`, `server/auth/totp-routes.ts:103–110`.
- **Classification:** `Criticality: MEDIUM` | `Urgency: NEXT_RELEASE` | `Effort: EASY` | `Scope: QUICK_FIX`
- **Issue** — The global header hook gives most responses `no-cache`, including authenticated replies carrying decrypted sync data and saved reading content. HTTP `no-cache` allows storage and requires validation before reuse. The TOTP route already demonstrates the route-level mechanism for data requiring `no-store`.
- **Impact** — Browsers and intermediaries may retain representations of private birth records, notes, and reading history outside IndexedDB and the encrypted server database. This is a response policy gap. Evidence establishes the header policy. Shared-cache behavior depends on the deployment.
- **Recommended Remediation** — Default authenticated/private API responses to `private, no-store` and explicitly opt in any public route that can be cached. Cover success and error responses in header tests. Confirm static immutable assets retain their existing policy.

### 2. Architectural Integrity & Boundaries

#### [ARCH-01] Import-boundary guards cover an incomplete set of edges

- **Location:** `.oxlintrc.json:222–241`, `test/no-runtime-llm-access.test.ts:24–32, 69–86`, `CLAUDE.md:47–53`.
- **Classification:** `Criticality: MEDIUM` | `Urgency: NEXT_RELEASE` | `Effort: MODERATE` | `Scope: TARGETED_REFACTOR`
- **Issue** — The source test recognizes `from` and `require(` strings, so its server interpretation rule misses literal deferred and side-effect imports. The lint override that includes the `tools/` restriction excludes `src/ephemeris/` along with the intentionally exempt Swiss Ephemeris imports. Adding deferred entry points or editing an excluded directory can bypass the checks the guide calls universal.
- **Impact** — CI assurance depends on a specific written import form and the caller’s directory. Browser/server layer regressions can pass source checks even if Vite later fails on a Node-only dependency.
- **Recommended Remediation** — Separate the Swiss Ephemeris exception from the global tools and server boundaries. Use syntax-resolved imports, exports, and literal dynamic imports with an explicit type-only rule. Add positive and negative fixture cases, then verify the actual client build graph stays within allowed roots.

#### [ARCH-02] A stuck ephemeris request can leave the worker queue blocked

- **Location:** `src/ephemeris/client.ts:96–107, 194–236, 254–265`, `src/ephemeris/worker.ts:105–119`, `test/worker-bridge.test.ts:210–227`.
- **Classification:** `Criticality: MEDIUM` | `Urgency: NEXT_RELEASE` | `Effort: MODERATE` | `Scope: TARGETED_REFACTOR`
- **Issue** — The worker serializes jobs, so a genuinely non-returning head job prevents progress for every queued job. The client’s 60-second timeout deletes one pending entry and rejects its promise. It never resets that worker generation. Recovery runs for reported errors or an engine abort, which a wedged worker cannot report.
- **Impact** — Following a genuine hang, retrying or navigating to another calculation can incur another timeout on the same worker. Client timeout handling bounds the wait shown by a single request while leaving the underlying calculation queue blocked.
- **Recommended Remediation** — Distinguish a soft per-request deadline from a worker-health deadline. Use the existing bounded restart and reinitialization policy when the worker stops making progress. Reject all requests owned by the retired generation, and test a real serial queue with a never-settling head operation followed by a fresh successful calculation.

### 3. Code Quality, Maintainability & Type Safety

#### [QUAL-01] Planetary hour can report no sunrise shortly before a normal dawn

- **Location:** `src/domain/planetary-hour.ts:31–54`, `src/astrology/planetary-hours.ts:59–74`, `src/ui/PlanetaryHourLine.tsx:51–59`, `test/planetary-hour-at-place.test.ts:29–73`.
- **Classification:** `Criticality: MEDIUM` | `Urgency: NEXT_RELEASE` | `Effort: EASY` | `Scope: QUICK_FIX`
- **Issue** — The search starts at `jd - 1` and returns `no-sunrise` if the first rise after that point is in the future. Consecutive sunrises can be more than one Julian day apart. In that interval the previous sunrise is outside the search even though it still owns the active planetary hour.
- **Impact** — Horary and Timing can show the no-sunrise message at ordinary latitudes. The real Swiss Ephemeris at London (51.5074° N, 0.1278° W, altitude 0) gives consecutive rises `2461305.7406562245` and `2461306.741771182`, with sunset `2461306.249260814` between them. At JD UT `2461306.7412137035`, roughly 48 seconds before the next sunrise, `planetaryHourAtPlace` returned `no-sunrise`. The moment is in the twelfth night hour of the preceding planetary day.
- **Recommended Remediation** — Start the bounded lookback far enough to include the previous rise, then walk consecutive events to bracket `jd`. Check the intervening sunset and keep the polar missing-event result. Add the verified London interval and a shorter-than-24-hour interval to the real-engine test. Keep the existing Lilly rule and interpretation corpus.

#### [QUAL-02] A superseded file can replace the active import preview

- **Location:** `src/ui/PersonFileActions.tsx:102–136, 151–168, 205–212`, `src/ui/PreferencesView.tsx:225–265, 279–326, 565–571`.
- **Classification:** `Criticality: MEDIUM` | `Urgency: NEXT_RELEASE` | `Effort: MODERATE` | `Scope: TARGETED_REFACTOR`
- **Issue** — These file pickers start independent reads and attach callbacks that update preview and status unconditionally. Both can accept a second file while the first read and staging is outstanding. Completion order, including a late error, can replace the preview for the user’s most recent selection.
- **Impact** — A valid selection can appear invalid or be replaced with candidates from the previous file. The confirmation boundary still exists, but the preview can describe the wrong file and allow a valid write based on that stale input.
- **Recommended Remediation** — Associate staging with a selection generation. Discard stale success and failure results after reselection, cancel, or unmount. Show the active file name in the review state and verify with controlled file-read promises that only the last selection can be confirmed.

### 4. Performance & Resource Management

#### [PERF-01] Sync pull pages and quota lack a byte limit

- **Location:** `server/index.ts:109–115`, `server/ops/routes.ts:27–37, 175–184, 292–312`, `src/sync/engine.ts:29–35, 293–303, 443–476`, `src/store/notes.ts:39–46`.
- **Classification:** `Criticality: HIGH` | `Urgency: NEXT_RELEASE` | `Effort: COMPLEX` | `Scope: TARGETED_REFACTOR`
- **Issue** — A push body is limited to 1 MiB and current clients split ordinary pushes at 256 KiB. Pull uses a 500-row limit, materializes all rows from synchronous SQLite, decrypts each, base64-encodes it, and returns one JSON body. A near-limit 50,000-character CJK note revision contributes about 200 KB on the wire. Five hundred such revisions already imply about 100 MB of payload before serialization overhead. The account quota counts 200,000 rows, with no aggregate byte budget.
- **Impact** — Ordinary resync of a sufficiently large archive can multiply memory across ciphertext, plaintext, JSON, and browser representation, while synchronous work delays unrelated requests. The 100 MB figure is a bound derived from row size and count, with no live load test behind it.
- **Recommended Remediation** — Enforce a byte budget per stored row, pull page, and account. Return a continuation indicator so a short byte-limited page can still have successors. Ship reader support before enabling byte-limited pages on the existing protocol, or use a negotiated protocol version. Measure peak memory, response size and convergence against multilingual notes, large legacy rows, and sparse sequences.

#### [PERF-02] Import reads and stages entire files on the UI thread

- **Location:** `src/ui/PreferencesView.tsx:225–279`, `src/ui/PersonFileActions.tsx:102–126`, `src/ui/primitives/FileInput.tsx:44–54`.
- **Classification:** `Criticality: MEDIUM` | `Urgency: BACKLOG` | `Effort: MODERATE` | `Scope: TARGETED_REFACTOR`
- **Issue** — The pickers use `accept` as a file chooser hint and pass the whole `File` to `text()`. Neither entry point checks `File.size`. The continuation synchronously parses and stages the file in the UI process, which can keep the entire string, parsed archive, and preview alive at once.
- **Impact** — A large valid backup or malformed file can make the app unresponsive while previewing it. Users encounter the cost before the confirmation step and have no cancellation path for parsing.
- **Recommended Remediation** — Share a localized pre-read size policy across both entry points. Use explicit document and record budgets based on valid archive sizes. Move large parse and validation work to a worker with cancellation, and report bounded preview summaries. Check an accepted archive near the limit and a rejected archive above it.

#### [PERF-03] Permanent erasure decrypts the whole account log per target

- **Location:** `server/ops/purge.ts:86–113`, `server/ops/routes.ts:175–184, 200–209, 250–258`, `src/store/store.ts:580–595`.
- **Classification:** `Criticality: MEDIUM` | `Urgency: NEXT_RELEASE` | `Effort: COMPLEX` | `Scope: TARGETED_REFACTOR`
- **Issue** — `recordPurgeAndErase` selects all operation ciphertext for the account and decrypts each row to recover the affected entity. The relay calls it inside the batch write transaction for every marker. A normal person purge also emits markers for related records, so the same account log can be loaded and scanned multiple times inside one synchronous transaction.
- **Impact** — Deleting a person scales with account history and the number of related targets. An account near its quota can hold the write transaction and Node event loop while erasure runs.
- **Recommended Remediation** — Index operations by an account-scoped, keyed entity lookup value. Backfill it in bounded resumable batches and specify how the index handles future operation versions. Preserve atomic visibility of the marker and erased rows. Until then, batch marker targets and match them in a single scan. Benchmark tail latency for large representative archives and verify row removal remains complete.

### 5. UI, UX & Accessibility

#### [UX-01] Clipboard failure has incomplete feedback and capability checks

- **Location:** `src/ui/SortableTable.tsx:250–266`, `src/ui/TotpEnrolmentPanel.tsx:204–233`, `README.md:86–95`.
- **Classification:** `Criticality: MEDIUM` | `Urgency: NEXT_RELEASE` | `Effort: EASY` | `Scope: QUICK_FIX`
- **Issue** — Both controls call `navigator.clipboard.writeText` directly. If the Clipboard API is missing, the access throws before the rejection handlers run. With the API present and permission denied, `SortableTable` suppresses the failure, while the TOTP panel handles the rejection but gives no success acknowledgement for its single-display recovery codes.
- **Impact** — A displayed copy action can do nothing visible on an unsupported deployment or after a denied permission. Users copying recovery codes cannot confirm whether their backup action succeeded. Download remains available in the recovery panel.
- **Recommended Remediation** — Feature-detect `writeText`, handle both missing API and rejected writes, and announce localized success or failure through the existing status primitive. Preserve download and manual text selection where available. Exercise supported, denied, and missing API cases with a browser clipboard fixture.

#### [UX-02] The person switcher announces a menu and opens a dialog

- **Location:** `src/ui/PersonSwitcher.tsx:67–72, 86–109, 111–131`.
- **Classification:** `Criticality: LOW` | `Urgency: BACKLOG` | `Effort: EASY` | `Scope: QUICK_FIX`
- **Issue** — `aria-haspopup="true"` means a menu popup. The switcher opens a named `role="dialog"` with a search input and ordinary links, and moves focus into the search field.
- **Impact** — Assistive technology can announce a menu before the user enters a popup with dialog-style content and interaction.
- **Recommended Remediation**

  ```tsx
  aria-haspopup="dialog"
  ```

  Keep the existing expanded state, focus the filter on open, and verify Escape returns focus to the trigger. Assert the trigger and rendered popup agree in the switcher test.

#### [UX-03] First-visit service worker activation can discard unsaved form input

- **Location:** `src/pwa/register.ts:45–48, 67–76`, `src/pwa/sw-core.ts:97–123`, `src/ui/PersonForm.tsx:261–269`, `e2e/support.ts:36–57`.
- **Classification:** `Criticality: MEDIUM` | `Urgency: NEXT_RELEASE` | `Effort: MODERATE` | `Scope: TARGETED_REFACTOR`
- **Issue** — The install waits for the precache before calling `clients.claim()` during activation. The page’s listener reloads on any first `controllerchange`, including the first install in a fresh profile. By then the page is already interactive. The Playwright `settle()` helper also treats a non-null controller as settled before a scheduled reload has necessarily finished, and its fallback stops waiting after five seconds.
- **Impact** — A new visitor can lose unsaved input when the page reloads. In a fresh Chromium context with the install manifest delayed, the birth-record Name field contained `Unsaved audit draft` before activation and an empty string after the automatic reload at the same birth-record route. The browser suite also observed detached controls and an interrupted axe scan.
- **Recommended Remediation** — Distinguish initial control from updating an existing controller. Reload only for the initiated update path, accounting for a worker replacement triggered from another tab. Test first activation with a delayed manifest and a partially filled form, then separately assert an accepted update still reloads once.

### 6. Internationalization & Local-First Integrity

#### [LF-01] Committed interpretation text is unavailable offline

- **Location:** `src/interpretation/corpus-client.ts:41–49, 91–100`, `src/pwa/routing.ts:35–54`, `vite.config.ts:31–42`, `src/ui/ReportView.tsx:643–670`.
- **Classification:** `Criticality: HIGH` | `Urgency: NEXT_RELEASE` | `Effort: MODERATE` | `Scope: TARGETED_REFACTOR`
- **Issue** — The report needs a build-generated locale file under `/corpus/`. The worker routes fetched JS and CSS, icons, the manifest, navigation, and ephemeris assets. Locale JSON is outside those routes and the precache plugin filters it out. The production manifest contains only `/assets/corpus-client-…js` among paths containing `corpus`. The emitted locale files are about 4.95 MB for English and 4.88 MB for Dutch. A report read failure reaches a terminal message in the effect with no in-view retry.
- **Impact** — The shell and chart math can be available offline while static reports and interpretation-dependent PDF sections are unavailable. In a fresh Chromium profile controlled by the production worker, the English file returned HTTP 200 with `no-cache` and 4,951,224 bytes. Cache Storage did not contain it, and the fetch failed after an offline reload.
- **Recommended Remediation** — Serve committed locale chunks through a versioned worker cache. Warm the selected language after install or as part of the existing offline preparation flow, signal when it is usable, and add a retry on reconnect. Keep authenticated and server override fetches outside the public static cache. Add an offline reload test for a previously prepared English and Dutch report, including the GitHub Pages base path.

#### [LF-02] Pull rejects can disappear behind a healthy sync state

- **Location:** `src/sync/engine.ts:338–340, 443–476, 523–544`, `src/store/store.ts:456–470, 520–524`, `src/store/oplog.ts:195–219`, `src/ui/status.ts:120–139, 179–198`.
- **Classification:** `Criticality: MEDIUM` | `Urgency: NEXT_RELEASE` | `Effort: MODERATE` | `Scope: TARGETED_REFACTOR`
- **Issue** — The store explicitly returns a rejection list for corrupt operations and timestamp collisions, but the pull loop ignores the return value and advances to the last row’s sequence. Rows that fail before the store are recorded on the current run’s `dropped` field. The status renderer ignores that field and the next run clears the diagnostic list.
- **Impact** — A client can report healthy sync while a remote change was discarded. The cursor prevents an ordinary replay of that row and the user loses the cue needed to recover it. Well-formed future-version operations are already retained by the log and should keep that behavior.
- **Recommended Remediation** — Carry row sequence and rejection reason through store ingestion. Persist a bounded quarantine with the cursor update, expose an incomplete-sync state, and support controlled re-fetch or export for recovery. Verify that corrupt and conflicting rows remain visible across a subsequent successful poll and page reload, while good neighboring rows still converge.

#### [LF-03] AAF import errors contain English text in Dutch

- **Location:** `src/ui/PreferencesView.tsx:247–255`, `src/ui/PersonFileActions.tsx:110–123`, `src/domain/aaf.ts:237–270`, `src/domain/aaf-people.ts:130–149`, `src/ui/PreferencesView.messages.ts:116–117, 255–256`.
- **Classification:** `Criticality: MEDIUM` | `Urgency: BACKLOG` | `Effort: EASY` | `Scope: QUICK_FIX`
- **Issue** — Both import views interpolate the literal `line` and the parser’s English diagnostic into their localized status. The import parser returns free-form strings for malformed records and length limits, so matching catalog keys does not prevent a mixed-language message.
- **Impact** — Dutch readers get English recovery instructions exactly where they need to repair an external chart file.
- **Recommended Remediation** — Return discriminated errors with line, record kind, and necessary values. Format them through the same EN/NL catalog in both views. Verify malformed headers, dates, and overlong notes produce localized text and preserve the source line number.

#### [LF-04] Adoption commits without reconciling skipped operations

- **Location:** `server/ops/routes.ts:154–172, 217–223, 264`, `src/sync/engine.ts:273–290, 312–320, 493–517`, `src/ui/session-context.tsx:309–328, 422–438`.
- **Classification:** `Criticality: MEDIUM` | `Urgency: NEXT_RELEASE` | `Effort: MODERATE` | `Scope: TARGETED_REFACTOR`
- **Issue** — The relay deliberately responds successfully with both acknowledged sequences and skipped HLCs. Regular sync retains skipped HLCs in its cursor. The one-off `pushRecords` call used by adoption discards this information. Adoption then records the decision and merges the original input into the new account store. Those records keep the old device identifier and normal push only selects that account store’s own operations. `src/sync/engine.ts:416–427`, `src/store/store.ts:248–255`.
- **Impact** — Records the relay declined can appear on the adopting device without being recoverable on its peers or appearing in the regular push quarantine. A recovery copy remains in the anonymous local store.
- **Recommended Remediation** — Return a typed per-record outcome from the one-off push. Distinguish server-mirrored records, records intentionally kept local, and refused records. Record adoption as complete only once the outcome is durable and visible. Add coverage for partial acknowledgement and retry after an interrupted switch.

### 7. Test Coverage & Quality Assurance

#### [QA-01] Consumer image tags move before smoke and revision checks

- **Location:** `.github/workflows/docker.yml:68–103, 109–143, 145–184`, `docs/ops/RELEASING.md`.
- **Classification:** `Criticality: HIGH` | `Urgency: NEXT_RELEASE` | `Effort: MODERATE` | `Scope: TARGETED_REFACTOR`
- **Issue** — On release tags, Buildx pushes version tags and the stable alias, then Cosign signs the digest. The workflow only afterward runs the container health/CSP and OCI revision checks. PR smoke builds and runs amd64. The release smoke also runs on the amd64 runner, while its manifest serves both amd64 and arm64.
- **Impact** — A failing tag build can already be public and signed when the gate detects it. A failing arm64 runtime can be missed entirely by the amd64 check.
- **Recommended Remediation** — Build candidate digests without updating consumer tags, then smoke-test both child images by digest and verify their revision labels. Sign/verify the approved index and promote the verified digest only after those jobs succeed. Exercise a deliberately unhealthy local fixture in a disposable promotion test and check that the stable alias stays at its previous digest.

#### [QA-02] PWA and local storage lack a cross-engine browser gate

- **Location:** `playwright.config.ts:10–26`, `.github/workflows/ci.yml:122–149`, `e2e/multi-device-sync.spec.ts:90–145`, `e2e/note-save-states.spec.ts:72–81`, `src/store/tab-lock.ts:48–65`.
- **Classification:** `Criticality: MEDIUM` | `Urgency: NEXT_RELEASE` | `Effort: MODERATE` | `Scope: TARGETED_REFACTOR`
- **Issue** — The suite has one Chromium project. Existing offline browser tests flip connectivity after loading active sessions or notes. They cover useful IndexedDB and sync behavior while leaving cold/hard reload through the service worker and storage coordination on WebKit and Firefox outside the required gate.
- **Impact** — Upgrade, eviction, or worker-registration differences on the other browser engines can break return visits and local work while the Chromium gate passes.
- **Recommended Remediation** — Run a small browser-engine matrix for startup, offline reload with a prepared chart and corpus, a two-tab IndexedDB writer, and an update activation. Assert durable data survives a navigation and reload. Keep the larger visual and numerical scenarios on the existing Chromium shards.

#### [QA-03] PR scans report high-risk results without blocking new regressions

- **Location:** `.github/workflows/security-scan.yml:1–14, 124–135, 178–190, 257–295`.
- **Classification:** `Criticality: MEDIUM` | `Urgency: NEXT_RELEASE` | `Effort: MODERATE` | `Scope: TARGETED_REFACTOR`
- **Issue** — Grype uses `fail-build: false` and Trivy exits zero on findings. SARIF uploads provide visibility, but the aggregate policy and issue update run only on schedule. Within the repository’s workflows, neither a newly detected secret nor an actionable high-risk dependency finding is a test failure by itself.
- **Impact** — The scan job can succeed and allow the ordinary checks to pass while a new finding still requires manual triage. Repository rules or organization policies outside the checkout could add a separate gate.
- **Recommended Remediation** — Reuse the scanner results to fail a dedicated PR job on newly introduced confirmed secrets and actionable high/critical runtime issues. Define a reviewed baseline with owner, reason, and expiry. Validate scanner output parsing and ensure a missing report is distinguishable from a clean scan.

#### [QA-04] Fixed sleeps and timing-sensitive workloads make the test gate load-sensitive

- **Location:** `test/ui-orb-library-editor-1220.test.tsx:163–172`, `test/ui-cycles-preset-pill.test.tsx:104`, `test/interpretation-coverage.test.ts:75–85`, `test/interpretation-dedupe.test.ts:78–81`, `test/ephemeris-calc-no-leak.test.ts:129–141`, `vite.config.ts:175–191`.
- **Classification:** `Criticality: MEDIUM` | `Urgency: NEXT_RELEASE` | `Effort: MODERATE` | `Scope: TARGETED_REFACTOR`
- **Issue** — The orb library’s durable-write test clicks Remove, waits 20 ms, and reads the op log without waiting for the transaction or a store notification. Under the full suite it saw `[]` in place of `['orbProfile.profile-1', 'orbContextSource']`. The same run timed out the cycle preset, corpus coverage, corpus dedupe, and 20,000-call real-WASM leak checks at their 30 s or 120 s deadlines. All five affected files passed when rerun with two workers.
- **Impact** — Valid changes can be blocked by scheduler timing, and a red run provides limited evidence about the underlying data or numerical invariant. The same durability assertion passed in the reduced-concurrency rerun.
- **Recommended Remediation** — Wait for the actual store notification or durable completion, then assert the batched records and their reopened state. Profile the corpus and WASM workloads with cold caches and a representative CI worker count. Put heavy deterministic workloads in a separately budgeted required job if necessary, keeping the full corpus checks and real-engine leak assertion.

### 8. Documentation & Agent Maintainability

#### [DOC-01] README misstates demo egress and sync behavior

- **Location:** `README.md:43–52, 80–84, 99–102`, `src/ui/geocode-provider.ts:23–45`, `src/ui/BirthPlaceSearch.tsx:75–98, 247`, `server/auth/routes.ts:79–104`, `server/ops/routes.ts:209–217`, `server/ops/purge.ts:42–56`.
- **Classification:** `Criticality: LOW` | `Urgency: BACKLOG` | `Effort: EASY` | `Scope: QUICK_FIX`
- **Issue** — The demo section says that nothing entered leaves the device even though the earlier design section documents geocoder egress and the demo uses the same geocoder. The sync description identifies only OIDC and says the server never interprets operations, while the local sign-in route exists and the purge handler inspects transient plaintext for operation identity and a marker. The volume description lists accounts and sessions but omits account-backed records.
- **Impact** — Demo users and operators can infer the wrong network and storage boundaries. The README already contains some of the correct details, but they are distributed across conflicting statements.
- **Recommended Remediation** — Put geocoding, optional AI, local and OIDC sign-in, sync erasure, and volume contents in one data-flow summary. Cover the demo geocoder exception where the demo is linked. Check the summary against configured fetch destinations and the API’s persisted tables.

#### [DOC-02] Dependency inventory understates Docker CI smoke coverage

- **Location:** `docs/ops/DEPENDENCIES.md:76–86`, `.github/workflows/docker.yml:105–119, 145–169`.
- **Classification:** `Criticality: LOW` | `Urgency: BACKLOG` | `Effort: EASY` | `Scope: QUICK_FIX`
- **Issue** — The image-update guide says CI does not exercise the built image before merge. The Docker PR workflow loads and runs the amd64 image and checks its CSP header. Its source comments classify that job as optional, and the release also smoke-tests the image after pushing it.
- **Impact** — Reviewers following the dependency upgrade guide have an inaccurate picture of which check already runs and which architecture, publication stage, or required status still needs attention.
- **Recommended Remediation** — Document the existing optional PR amd64 smoke, its health/CSP scope, and the release promotion sequence. Link the workflow directly and update the text when QA-01 lands.

#### [DOC-03] The module-header gate checks only one tag

- **Location:** `CLAUDE.md:30–43, 55–59`, `.oxlintrc.json:336–341`, `oxlint-plugins.js:14–25`, `src/ui/MAP.md:159–161`.
- **Classification:** `Criticality: LOW` | `Urgency: BACKLOG` | `Effort: EASY` | `Scope: QUICK_FIX`
- **Issue** — The guide describes an enforced top-of-file JSDoc contract with `@module`, `@purpose`, `@conventions`, and `@exports`. The plugin checks whether any comment anywhere has `@module`. It does not verify the rest of the header, its position or its format. The lint override also names only `.mjs` files under `tools/`. The related map policy has measurable drift: `src/ui/MAP.md` covers the three technique views but omits `TrutineView.messages.ts`, `RiseSetView.messages.ts`, and `LunarPhaseReturnView.messages.ts`.
- **Impact** — Adding a module without describing its responsibility or public boundary can pass the gate that reviewers rely on for agent onboarding. This finding concerns enforcement and allows for existing files that already follow the convention.
- **Recommended Remediation** — Decide whether the full header is mandatory. If so, have the plugin validate all four tags in the leading JSDoc block, with fixture coverage and the same source glob as the guide. Keep exemptions explicit. Add the omitted message modules and validate active map entries after renames, including the shorthand `+ .messages.ts` used elsewhere in the map.

---

## Verification Evidence & Review Boundaries

**Revision and scope.** Astraya `0.59.0`, branch `main`, commit `f5f2fc3f6c94469930ea8a6b9685e9899eb63b0c`, reviewed on 2026-11-29. The tracked-file inventory had 1,724 entries before this report. The worktree was clean at the start. Findings are grounded in current code, with earlier audits used to select regression paths for reinspection.

| Surface                         | Evidence inspected                                                                                                                                                                                                                                                                                                                                  |
| :------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HTTP and privacy                | Route registrations and authorization, login/reset and TOTP, OIDC and cookies, cache and CSP policy, rate controls, SQLite user scoping, deletion, encryption, geocoding and provider consent. `server/index.ts`, `server/auth/`, `server/ops/`, `server/interpretation-routes.ts`, `server/db.ts`, `server/csp.ts`, `server/csrf.ts`.              |
| Browser, domain, and rendering  | Entry and route structure, representative chart/report/export/import workflows, strict external validation, worker and real-engine boundaries, accessibility primitives, and current chart additions. `src/MAP.md`, `src/ui/MAP.md`, `src/ui/app.css`, `src/ui/primitives/`, `src/domain/MAP.md`, `src/chart/`, `src/ephemeris/`, `src/astrology/`. |
| Local and portable data         | IndexedDB migrations and ops, HLC fold, sync account binding and paging, import staging, cache routing and offline response, bilingual error handling. `src/store/`, `src/sync/`, `src/pwa/`, `src/domain/full-export-importer.ts`, `src/domain/aaf.ts`.                                                                                            |
| Build, tooling, and delivery    | TS and lint configuration, locked dependencies, client chunk graph, container stages, GitHub workflows, test gates, and corpus tooling isolation. `package.json`, `package-lock.json`, `vite.config.ts`, `.oxlintrc.json`, `.github/workflows/`, `Dockerfile`, `Dockerfile.alpine`, `scripts/`, `tools/MAP.md`.                                     |
| Documentation and agent context | Product claims, module and domain maps, archive conventions, dependency inventory, ADRs and release guidance. `README.md`, `CLAUDE.md`, `MAP.md`, `docs/MAP.md`, `docs/ops/`, `docs/adr/`.                                                                                                                                                          |

### Executed checks

- Formatting, type-aware lint and `tsc -b --noEmit` passed. The full Vitest run returned **7,698 passed, 5 failed, 1 skipped, and 1 todo** across 638 files. The five affected files then passed all 59 tests with two workers. The failure signatures are recorded in QA-04. Six focused Vitest files passed **184 tests**, covering the JPL numerical oracle, authentication, relay sync, the ephemeris worker, service-worker routing and planetary hours.
- The broad Chromium sweep reported **114 passed, 8 failed, 4 interrupted, and 467 unrun** before it was stopped in favor of targeted verification. The failures include interrupted axe evaluation and detached controls in first-visit cases. The counts cover the sweep with its own artifacts directory. A focused Chromium run of AAF, two-factor enrolment and multi-device sync finished with **7 passed and 1 timed out**. The timeout occurred in the delete-versus-edit scenario at `e2e/multi-device-sync.spec.ts:203`. The runner also reported a trace-recording timeout during setup. The same scenario passed on a one-worker rerun.
- `npm run build` and `npm run check:bundle-size` passed. The eager graph is **559,009 / 665,600 bytes (84.0%)**, with **106,591 bytes** of headroom. `node scripts/gen-constants.mjs --check` confirmed 275 numeric constants and 12 file names against `sweph-wasm 2.6.9`.
- `npm audit`, with and without `--omit=dev`, returned zero advisories from the registry against the locked production and development inventory. The dependency guide names all 35 direct dependencies. All 42 GitHub Actions `uses` entries specify a full commit SHA.
- The production Dockerfile built from the audited tracked tree. The local `linux/arm64` image returned `{"status":"ok"}` from `/healthz` and HTTP 200 with CSP on `/`. Image inspection confirmed UID/GID `1000:1000` and the audited OCI revision.
- Gitleaks 8.30.1 scanned the committed tree with redaction. Its one `generic-api-key` match is a synthetic error string in a test fixture at `test/server-request-body-guard.test.ts:240`.
- The local built app served HTTP 200 with CSP, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: no-referrer` in a loopback probe. Chromium reproduced the first-install draft reset and the offline corpus failure. The planetary-hour error was reproduced with the real Swiss Ephemeris and the repository’s synced assets.

### Verification still required

- Production TLS and reverse-proxy behavior, registry promotion on live runners, released image health and amd64 smoke, organization/branch protection and Code Scanning rules, and a live OIDC provider were outside the verified environment. Provider-backed behavior was reviewed through source and repository fixtures.
- The review used inventory-level checks across tracked code and focused traces at integration boundaries. Numerical checks cover the existing fixtures and the independent planetary-hour probe. Accessibility evidence covers the sampled routes and states. Manual assistive-technology and cross-engine validation remain open.
