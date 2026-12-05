# src/sync/ — Map

Thin `fetch()` clients mirroring server routes (one function per route). Auth, admin, ops, corpus-overrides/candidates.

- `api-error.ts` — Shared `ApiError` (status plus the server's stable error `code`) and the non-2xx body reader every client throws through (#1365). Deps: none.
- `admin-client.ts` — Admin UI surface: manage users, corpus overrides, corpus candidate triage, view interpretation usage/cost. Typed to mirror `server/auth/admin-routes.ts`, etc. Deps: interpretation/schema, auth-client.
- `submission-client.ts` — Posts a reader's corrected text and licence acceptance to the submissions route (#1338). Deps: interpretation/schema, interpretation/submission-licence.
- `auth-client.ts` — Client's only auth surface (login, logout, session check, OIDC, password set/bootstrap, TOTP enrol/confirm with typed `TotpError`). Treats 401 from `me()` as "not signed in". Stores nothing. Deps: `api-error`.
- `engine.ts` — Keep local op-log ↔ server opaque relay converged (pull also continues on an optional `more` flag, #2091; background push-pull with exponential backoff, decode tolerance, own-record filtering, clock-skew quarantine, quota stop, byte-capped push batches, oversized legacy notes kept out of the push and counted as held back, #919; the one-off adoption push retries relay-skipped records once and returns a per-record outcome (#2093); rows a pull skips are persisted on the cursor and keep the status degraded, #2092; a row the relay refuses as over the per-row limit (`row-too-large`) is quarantined and never resent, #2091); every request names its account in `X-Astraya-Account` and close aborts in-flight work (#1378). Deps: store/hlc, store/notes, store/op-wire, store/ops, store/store, ui/status, trace.
