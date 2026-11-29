/**
 * The sync server's database: `users`, `sessions`, `ops`.
 *
 * Per ADR 0002 the server is an opaque relay — it stores operations, never the
 * domain model they encode. `people` and `charts` are not tables here; they exist
 * only inside `ops.payload`. That is what lets a new domain field ship as a client
 * release with no migration and no server deploy. `users` and `sessions` *are*
 * server tables because the server, not the browser, owns credentials.
 *
 * `node:sqlite` rather than `better-sqlite3`: a native module has to compile per
 * architecture, which complicates the arm64 build. `node:sqlite` ships with Node.
 */

/**
 * @module db
 * @purpose Owns and migrates the sync server's own SQLite database (`users`, `sessions`, `ops`, plus the narrow admin-curated exceptions to ADR 0002's "opaque relay" rule).
 * @conventions Migrations are an ordered, append-only array run inside `PRAGMA user_version`-gated transactions — never edit a past migration in place, only append a new one; a table rebuild needed to change a `REFERENCES` clause (SQLite has no `ALTER COLUMN`) must be added to `REQUIRES_FOREIGN_KEYS_OFF` so foreign keys are toggled off only around that step, and is checked with `PRAGMA foreign_key_check` before committing. Bearer secrets (`sessions.id`, `users.password_set_token`) are stored only as SHA-256 hex from migration 18 on; a migration that changes how a secret is stored clears the old rows rather than converting them.
 * @exports Database, openDatabase
 */
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export type Database = DatabaseSync;

/**
 * Each step takes the schema from version n-1 to n. Kept as an ordered list so the
 * history is data, not something a fresh database happens to match by accident —
 * a fresh open and an upgraded one run the exact same steps.
 */
const MIGRATIONS: readonly ((db: DatabaseSync) => void)[] = [
  // 1: users, sessions, and the opaque operation log.
  (db) => {
    db.exec(`
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        is_admin INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        disabled_at TEXT
      );

      CREATE TABLE sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        last_seen_at TEXT NOT NULL
      );
      CREATE INDEX sessions_user_id ON sessions(user_id);

      -- key_version/iv stay nullable so #92 (at-rest encryption) and #108 (optional
      -- end-to-end encryption) can land with no migration. Null means plaintext.
      CREATE TABLE ops (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        hlc TEXT NOT NULL,
        device_id TEXT NOT NULL,
        op_version INTEGER NOT NULL,
        payload BLOB NOT NULL,
        key_version INTEGER,
        iv BLOB,
        received_at TEXT NOT NULL
      );
      -- Unique so a retried push is idempotent; an HLC is globally unique by
      -- construction, so this costs nothing on the write path.
      CREATE UNIQUE INDEX ops_user_hlc ON ops(user_id, hlc);
      CREATE INDEX ops_user_seq ON ops(user_id, seq);
    `);
  },
  // 2: OIDC identity columns (#75). Plain `ALTER TABLE ADD COLUMN` — no rebuild,
  // no foreign-key hazard. A NULL/NULL pair never collides in a UNIQUE index, so
  // every existing local-only row is unaffected.
  (db) => {
    db.exec(`
      ALTER TABLE users ADD COLUMN oidc_issuer TEXT;
      ALTER TABLE users ADD COLUMN oidc_subject TEXT;
      CREATE UNIQUE INDEX users_oidc_identity ON users(oidc_issuer, oidc_subject);
    `);
  },
  // 3: `password_hash` becomes nullable (an OIDC-only account has no password),
  // and sessions gain the OIDC id token they were minted from (#77). SQLite has
  // no ALTER COLUMN, so this rebuilds `users` — but under a *temporary* name,
  // dropping the *original* and renaming the temp table back, rather than
  // renaming the original away — otherwise `sessions`/`ops`'s
  // `REFERENCES users(id)` clauses would keep pointing at a name that no longer
  // exists. See `migrate()`'s foreign-key handling around this step.
  (db) => {
    db.exec(`
      CREATE TABLE users_new (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT,
        is_admin INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        disabled_at TEXT,
        oidc_issuer TEXT,
        oidc_subject TEXT
      );
      INSERT INTO users_new (id, username, password_hash, is_admin, created_at, disabled_at, oidc_issuer, oidc_subject)
        SELECT id, username, password_hash, is_admin, created_at, disabled_at, oidc_issuer, oidc_subject FROM users;
      -- Dropping users drops its users_oidc_identity index along with it, so
      -- the name is free to reuse on users_new below, before the rename.
      DROP TABLE users;
      ALTER TABLE users_new RENAME TO users;
      CREATE UNIQUE INDEX users_oidc_identity ON users(oidc_issuer, oidc_subject);

      ALTER TABLE sessions ADD COLUMN oidc_id_token TEXT;
    `);
  },
  // 4: a durable, admin-issued, single-use link for both "create a local
  // account" and "reset a password" (#135) — a plain ALTER TABLE ADD COLUMN,
  // no rebuild. A NULL token never collides with another NULL in the unique
  // index, same reasoning as users_oidc_identity above.
  (db) => {
    db.exec(`
      ALTER TABLE users ADD COLUMN password_set_token TEXT;
      ALTER TABLE users ADD COLUMN password_set_token_expires_at TEXT;
      CREATE UNIQUE INDEX users_password_set_token ON users(password_set_token);
    `);
  },
  // 5: admin corrections to a committed interpretation-corpus entry's displayed
  // text/tier/tags (#292). Deliberate, narrow exception to this file's own
  // "never the domain model" rule above: this is admin-curated, shared
  // interpretation content, not a person's private data — the same kind of
  // exception `users`/`sessions` already are for credentials. The committed
  // JSON under src/interpretation/corpus/ never changes; this table is the
  // only thing that does. `persona` defaults to '' rather than staying
  // nullable so the unique index below treats "no persona" as one shared
  // value across rows — a NULL/NULL pair never collides in a UNIQUE index
  // (see users_oidc_identity above), which would let two "neutral" overrides
  // for the same (key, locale) coexist. `tags` is JSON-encoded text:
  // node:sqlite has no array column type.
  (db) => {
    db.exec(`
      CREATE TABLE corpus_overrides (
        id TEXT PRIMARY KEY,
        key TEXT NOT NULL,
        locale TEXT NOT NULL,
        persona TEXT NOT NULL DEFAULT '',
        text TEXT NOT NULL,
        tier TEXT NOT NULL,
        tags TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        updated_by TEXT NOT NULL REFERENCES users(id)
      );
      CREATE UNIQUE INDEX corpus_overrides_identity ON corpus_overrides(key, locale, persona);
    `);
  },
  // 6: the deny-list that makes a purge (#308) a real, permanent, cross-device erasure
  // rather than a client-side hidden flag. A push naming an `(entity, entity_id)` already
  // in here is refused rather than stored (`server/ops/purge.ts`), and the row it names
  // is checked against this table the moment the purge marker itself lands — see that
  // module for why the marker's own op is still allowed through despite the deny-list.
  (db) => {
    db.exec(`
      CREATE TABLE purged_entities (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        entity TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        purged_at TEXT NOT NULL,
        PRIMARY KEY (user_id, entity, entity_id)
      );
    `);
  },
  // 7: `corpus_overrides.updated_by` gains `ON DELETE CASCADE` (#352) — every
  // other user-referencing table (`sessions.user_id`, `ops.user_id`) already
  // has it; this one was missed when the table shipped in step 5, so
  // deleting a user who ever edited a correction threw a live foreign-key
  // violation instead of taking their overrides with them. SQLite has no
  // ALTER COLUMN and can't change an existing REFERENCES clause in place, so
  // this rebuilds the table under a temporary name, same pattern as step 3's
  // `users` rebuild. Unlike step 3, nothing else references corpus_overrides,
  // so this rebuild doesn't need foreign keys off.
  (db) => {
    db.exec(`
      CREATE TABLE corpus_overrides_new (
        id TEXT PRIMARY KEY,
        key TEXT NOT NULL,
        locale TEXT NOT NULL,
        persona TEXT NOT NULL DEFAULT '',
        text TEXT NOT NULL,
        tier TEXT NOT NULL,
        tags TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        updated_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE
      );
      INSERT INTO corpus_overrides_new (id, key, locale, persona, text, tier, tags, created_at, updated_at, updated_by)
        SELECT id, key, locale, persona, text, tier, tags, created_at, updated_at, updated_by FROM corpus_overrides;
      DROP TABLE corpus_overrides;
      ALTER TABLE corpus_overrides_new RENAME TO corpus_overrides;
      CREATE UNIQUE INDEX corpus_overrides_identity ON corpus_overrides(key, locale, persona);
    `);
  },
  // 8: per-call cost accounting for Tier-2 LLM-customized interpretation
  // (#360). One row per successful `/api/interpretation/generate` call, used
  // to enforce a real daily spend cap (`server/interpretation-routes.ts`) —
  // not just a request-count rate limit. Deliberate, narrow exception to
  // this file's own "never the domain model" rule, same category as
  // `corpus_overrides` above (migration 5's comment): this is server
  // operating data (tokens/cost), never the person's chart or the
  // interpretation text itself.
  (db) => {
    db.exec(`
      CREATE TABLE interpretation_usage (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        prompt_tokens INTEGER NOT NULL,
        output_tokens INTEGER NOT NULL,
        cost_cents REAL NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX interpretation_usage_user_created ON interpretation_usage(user_id, created_at);
    `);
  },
  // 9: a pending-candidate queue for bulk-generated corpus text (#370), separate from
  // `corpus_overrides` (migration 5) on purpose — an override is live and publicly visible the
  // instant it's saved (#292's own resolved "every reader sees a correction immediately"
  // decision), but a freshly-generated candidate must stay invisible to every reader until an
  // admin accepts it. Reusing `corpus_overrides` for this would mean threading a visibility
  // flag through the one public, unauthenticated read route every visitor hits; a separate
  // table keeps that route untouched by construction — nothing here is ever read by it.
  // `source` is part of the identity (unlike `corpus_overrides`'s `(key, locale, persona)`):
  // a classical-seed candidate and an LLM-fill candidate for the same placement are meant to
  // coexist as two rows, surfacing the collision for a reviewer to resolve rather than one
  // silently overwriting the other.
  (db) => {
    db.exec(`
      CREATE TABLE corpus_candidates (
        id TEXT PRIMARY KEY,
        key TEXT NOT NULL,
        locale TEXT NOT NULL,
        persona TEXT NOT NULL DEFAULT '',
        text TEXT NOT NULL,
        tier TEXT NOT NULL,
        tags TEXT NOT NULL,
        source TEXT NOT NULL,
        triage_signal TEXT,
        triage_score REAL,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL,
        decided_at TEXT,
        decided_by TEXT REFERENCES users(id) ON DELETE CASCADE
      );
      CREATE UNIQUE INDEX corpus_candidates_identity ON corpus_candidates(key, locale, persona, source);
      CREATE INDEX corpus_candidates_status ON corpus_candidates(status);
    `);
  },
  // 10: persists a Tier 2 (#360) generation's own output so a user can reopen it later without
  // regenerating (and re-spending quota) — #392. Deliberately NOT `interpretation_usage`
  // (migration 8, token/cost metadata only, by design "never the interpretation text itself")
  // — this table holds the one thing that one doesn't, so it needs the same at-rest encryption
  // `ops.payload` gets (`server/ops/crypto.ts`), not plaintext: `sections_json` is the encrypted
  // ciphertext (iv/key_version alongside, same shape as `ops`), never read by the server for any
  // reason other than returning it to the user who generated it. Written only when
  // `ASTRAYA_ENCRYPTION_KEY` is configured — same "disabled, not unencrypted" rule the sync relay
  // already enforces for the exact same key; unlike the relay, failing to save this is not fatal
  // to the request, since generating and returning the text is this route's primary job and
  // saving it for later is additive.
  (db) => {
    db.exec(`
      CREATE TABLE interpretation_results (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        mode TEXT NOT NULL,
        locale TEXT NOT NULL,
        sections_json BLOB NOT NULL,
        key_version INTEGER NOT NULL,
        iv BLOB NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX interpretation_results_user_created ON interpretation_results(user_id, created_at);
    `);
  },
  // 11: the model's short description of each Tier 2 request (#423) — a few words such as "Short
  // and warm, focus on family" that label the entry in the reader's history. It summarises the
  // reader's own instruction, so it is stored encrypted like `sections_json` (same key and
  // `key_version`, its own iv), never in plaintext. Both columns are nullable: entries from before
  // this migration have none, and a label that failed validation is simply not stored.
  (db) => {
    db.exec(`
      ALTER TABLE interpretation_results ADD COLUMN description_json BLOB;
      ALTER TABLE interpretation_results ADD COLUMN description_iv BLOB;
    `);
  },
  // 12: what each Tier 2 result was based on (#423): its `kind` (see `src/interpretation/result-basis.ts`)
  // and a small `basis` record (the body, the perspective, the placements). Both are rebuilt by the
  // server from the closed-set-validated request and hold no reader-written text, so they are plain
  // columns like `mode`, not encrypted. Nullable: entries from before this have only a `mode`, and
  // the history derives their kind from it and says the basis was not recorded.
  (db) => {
    db.exec(`
      ALTER TABLE interpretation_results ADD COLUMN kind TEXT;
      ALTER TABLE interpretation_results ADD COLUMN basis_json TEXT;
    `);
  }, // 13: the advisor voices are gone (#429), so a correction or a candidate is just a key and a
  // language. Rows written for a particular voice have nothing left to apply to and are removed
  // (the neutral ones, which are what every reader sees, are kept); the `persona` column goes and
  // each unique index is rebuilt without it. SQLite refuses to drop a column an index uses, so the
  // index is dropped first.
  (db) => {
    db.exec(`
      DELETE FROM corpus_overrides WHERE persona <> '';
      DELETE FROM corpus_candidates WHERE persona <> '';
      DROP INDEX corpus_overrides_identity;
      ALTER TABLE corpus_overrides DROP COLUMN persona;
      CREATE UNIQUE INDEX corpus_overrides_identity ON corpus_overrides(key, locale);
      DROP INDEX corpus_candidates_identity;
      ALTER TABLE corpus_candidates DROP COLUMN persona;
      CREATE UNIQUE INDEX corpus_candidates_identity ON corpus_candidates(key, locale, source);
    `);
  }, // 14: two levels of administrator (#431). `users.is_admin` becomes `users.role` ('user', 'admin' or
  // 'super_admin'): every existing admin becomes a super admin, so nobody loses anything on upgrade
  // (the owner can demote others afterwards). The CHECK keeps a typo from creating a fourth, unranked
  // role. `is_admin` is dropped rather than kept beside `role`, so there is one source of truth; it
  // has no index or constraint, which is what lets SQLite drop it in place.
  (db) => {
    db.exec(`
      ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin', 'super_admin'));
      UPDATE users SET role = 'super_admin' WHERE is_admin = 1;
      ALTER TABLE users DROP COLUMN is_admin;
    `);
  },
  // 15: a short-lived hold on Tier 2 spend (#461), separate from `interpretation_usage`
  // (migration 8, a permanent ledger row per completed call). The two daily cost caps in
  // `server/interpretation-routes.ts` used to read `interpretation_usage` once, before any
  // provider call, with no recheck between a request's two possible chargeable calls and no
  // visibility between concurrent requests — so the caps were only advisory under ordinary
  // concurrent usage. A reservation closes that: before each chargeable call, a conservative
  // worst-case cost is inserted here inside a `BEGIN IMMEDIATE` transaction that also sums every
  // other active reservation, so a concurrent request sees it immediately; it is deleted and
  // replaced by the real `interpretation_usage` row once the call's actual cost is known
  // (`server/interpretation/cost-reservation.ts`). `expires_at` exists only so a reservation
  // abandoned by a crashed process or a hung provider call eventually stops counting against the
  // cap — the common path always deletes the row itself and never relies on expiry.
  (db) => {
    db.exec(`
      CREATE TABLE interpretation_cost_reservations (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        reserved_cents REAL NOT NULL,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );
      CREATE INDEX interpretation_cost_reservations_expires ON interpretation_cost_reservations(expires_at);
    `);
  },
  // 16: the person each saved Tier 2 result was generated for (#768), so the Past tab can show a
  // person's own results. Ownership stays `user_id`; `person_id` is only a filter, deliberately not
  // a foreign key (people live in the encrypted op-log, not in a table). Nullable: entries from
  // before this have none and are listed only through the explicit "unlinked" group.
  (db) => {
    db.exec(`
      ALTER TABLE interpretation_results ADD COLUMN person_id TEXT;
      CREATE INDEX interpretation_results_user_person_created ON interpretation_results(user_id, person_id, created_at);
    `);
  },
  // 17: corrections that signed-in users submit to the admins (#1338, slice 2). Its own table, not
  // `corpus_candidates` (migration 9) or `corpus_overrides` (migration 5): a submission is not live and
  // not an admin's bulk candidate, and nothing here is read by the public override route. A row is kept
  // after a decision (status and decider), unlike a candidate (#1338 D4); only 'pending' exists until the
  // approval slice. `submitted_by` is for the admin queue only and never leaves it. `accepted_at` and
  // `licence_version` record the licence notice the submitter accepted (D7). `decided_by` is SET NULL so
  // deleting an admin keeps the history row. Deleting the submitter removes their submissions.
  (db) => {
    db.exec(`
      CREATE TABLE corpus_submissions (
        id TEXT PRIMARY KEY,
        key TEXT NOT NULL,
        locale TEXT NOT NULL,
        text TEXT NOT NULL,
        submitted_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
        licence_accepted INTEGER NOT NULL CHECK (licence_accepted = 1),
        licence_version TEXT NOT NULL,
        accepted_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        decided_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        decided_at TEXT
      );
      CREATE INDEX corpus_submissions_status ON corpus_submissions(status);
      CREATE INDEX corpus_submissions_submitted_by ON corpus_submissions(submitted_by, status, created_at);
    `);
  },
  // 18: set-password tokens and session ids are stored as SHA-256 hex (#1360), so a database read
  // (backup, SQL injection, a leaked file) no longer yields a usable credential. Same columns, no table
  // rebuild. Existing rows hold the raw values and are never hashed in place: every session is deleted
  // (everyone signs in once more) and every pending set-password link is cleared (an admin re-issues it
  // with reset-password), per the owner's decision on #1360.
  (db) => {
    db.exec(`
      DELETE FROM sessions;
      UPDATE users SET password_set_token = NULL, password_set_token_expires_at = NULL WHERE password_set_token IS NOT NULL;
    `);
  },
  // 19: an index on `sessions.expires_at` (#1364), so the periodic expired-session sweep
  // (`sweepExpiredSessions` in `auth/sessions.ts`) is a range scan, not a full table scan. A plain
  // index: no rebuild, no foreign-key toggle.
  (db) => {
    db.exec('CREATE INDEX sessions_expires_at ON sessions(expires_at);');
  },
  // 20: `users.last_seen_at` (#1364), so the admin user list keeps a user's last activity after the
  // sweep deletes their expired sessions (it used to be derived as MAX over `sessions`). Nullable: a
  // user with no session ever stays unseen. Backfilled from the sessions present at upgrade time;
  // from here on it is written in the same throttled path as `sessions.last_seen_at`.
  (db) => {
    db.exec(`
      ALTER TABLE users ADD COLUMN last_seen_at TEXT;
      UPDATE users SET last_seen_at = (SELECT MAX(last_seen_at) FROM sessions WHERE sessions.user_id = users.id);
    `);
  },
  // 21: TOTP two-factor storage (#1500, slice 2). The secret is AES-256-GCM ciphertext under a per-user
  // subkey; recovery codes are stored only as HMAC-SHA256 hashes under a random pepper kept encrypted in
  // `server_secrets`. Secret set with `totp_enabled_at` NULL is pending, both set is enabled, secret NULL is off.
  (db) => {
    db.exec(`
      ALTER TABLE users ADD COLUMN totp_secret BLOB;
      ALTER TABLE users ADD COLUMN totp_secret_iv BLOB;
      ALTER TABLE users ADD COLUMN totp_enabled_at TEXT;
      ALTER TABLE users ADD COLUMN totp_last_step INTEGER;

      CREATE TABLE totp_recovery_codes (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        code_hash TEXT NOT NULL,
        PRIMARY KEY (user_id, code_hash)
      );

      CREATE TABLE server_secrets (
        name TEXT PRIMARY KEY,
        value BLOB NOT NULL,
        iv BLOB NOT NULL
      );
    `);
  },
  // 22: the other person of a two-person reading (#1852), so a saved composite's history entry can
  // name them. Like `person_id` (migration 16) it is only a filter: not a foreign key (people live in
  // the encrypted op-log), never sent to the model, and nullable (older and one-person rows have
  // none). The name is looked up on the device; only the id is stored. No index: nothing filters on it.
  (db) => {
    db.exec(`ALTER TABLE interpretation_results ADD COLUMN partner_person_id TEXT;`);
  },
  // 23: the credential revision (#2081). A password reset advances it and ends every session in one transaction, and a
  // login re-reads it after the password hash, so a session can't outlive a reset that completed during the hash.
  // Existing rows start at 0; nothing else reads it.
  (db) => {
    db.exec(`ALTER TABLE users ADD COLUMN credential_version INTEGER NOT NULL DEFAULT 0;`);
  },
];

/** Migration steps whose table rebuild would otherwise break `REFERENCES` clauses pointing at the table being rebuilt. */
const REQUIRES_FOREIGN_KEYS_OFF = new Set<number>([3]);

interface UserVersionRow {
  readonly user_version: number;
}

interface ForeignKeyViolation {
  readonly table: string;
}

function migrate(db: DatabaseSync): void {
  const row = db.prepare('PRAGMA user_version').get() as unknown as UserVersionRow;
  for (let version = row.user_version + 1; version <= MIGRATIONS.length; version++) {
    const step = MIGRATIONS[version - 1];
    if (!step) throw new Error(`No migration registered for schema version ${version}`);
    // SQLite no-ops this pragma inside an active transaction, so a step that
    // rebuilds a referenced table must have it turned off *before* BEGIN and
    // back on *after* COMMIT (or ROLLBACK) — never inside the transaction itself.
    const toggleForeignKeys = REQUIRES_FOREIGN_KEYS_OFF.has(version);
    if (toggleForeignKeys) db.exec('PRAGMA foreign_keys = OFF');
    db.exec('BEGIN');
    try {
      step(db);
      if (toggleForeignKeys) {
        // Fails loudly rather than committing a rebuild that quietly orphaned a
        // row — same "never silently wrong" precedent as the GCM auth-tag check
        // in `server/ops/crypto.ts`.
        const violations = db.prepare('PRAGMA foreign_key_check').all() as unknown as ForeignKeyViolation[];
        if (violations.length > 0) {
          throw new Error(
            `Migration to schema version ${version} left foreign-key violations in: ${violations.map((v) => v.table).join(', ')}`,
          );
        }
      }
      // Not a bound parameter: PRAGMA doesn't accept one, and `version` is this
      // module's own loop counter, never external input.
      db.exec(`PRAGMA user_version = ${version}`);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    } finally {
      if (toggleForeignKeys) db.exec('PRAGMA foreign_keys = ON');
    }
  }
}

/**
 * Opens (creating if needed) the database at `path` and runs pending migrations.
 * Safe to call on every process start.
 *
 * `path` may be `:memory:` for tests. WAL mode is skipped there — SQLite ignores
 * it for in-memory databases anyway — and is otherwise required: the database
 * lives on a mounted volume, and WAL's `-wal`/`-shm` siblings need that directory,
 * not merely the file, to be writable.
 */
export function openDatabase(path: string): DatabaseSync {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON');
  if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
  migrate(db);
  return db;
}
