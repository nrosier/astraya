/**
 * `server/db.ts`'s migration runner. The property that matters most: a fresh
 * database and one migrated step-by-step end up with the identical schema —
 * `PRAGMA user_version` is the only thing that says how far along a database
 * is, so nothing here should special-case "fresh" vs. "upgraded".
 */
import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../server/db.ts';

interface SchemaRow {
  readonly type: string;
  readonly name: string;
  readonly sql: string | null;
}

function schemaOf(db: DatabaseSync): SchemaRow[] {
  return db
    .prepare("SELECT type, name, sql FROM sqlite_master WHERE type IN ('table', 'index') ORDER BY name")
    .all() as unknown as SchemaRow[];
}

describe('server/db.ts', () => {
  it('creates the users, sessions, ops, corpus_overrides and purged_entities tables', () => {
    const db = openDatabase(':memory:');
    const names = schemaOf(db).map((row) => row.name);
    expect(names).toContain('users');
    expect(names).toContain('sessions');
    expect(names).toContain('ops');
    expect(names).toContain('corpus_overrides');
    expect(names).toContain('purged_entities');
    db.close();
  });

  it('migration 21 adds the TOTP columns on users and the totp_recovery_codes and server_secrets tables (#1500)', () => {
    const db = openDatabase(':memory:');
    const columnsOf = (table: string): string[] =>
      (db.prepare(`PRAGMA table_info(${table})`).all() as unknown as { name: string }[]).map((c) => c.name);
    for (const name of ['totp_secret', 'totp_secret_iv', 'totp_enabled_at', 'totp_last_step']) {
      expect(columnsOf('users')).toContain(name);
    }
    expect(columnsOf('totp_recovery_codes')).toEqual(['user_id', 'code_hash']);
    expect(columnsOf('server_secrets')).toEqual(['name', 'value', 'iv']);
    db.close();
  });

  it('sets PRAGMA user_version to the number of migrations applied', () => {
    const db = openDatabase(':memory:');
    const row = db.prepare('PRAGMA user_version').get() as unknown as { user_version: number };
    expect(row.user_version).toBe(23);
    db.close();
  });

  it('upgrading a v17 database deletes every session and clears pending set-password tokens (#1360)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'astraya-db-test-'));
    const path = join(dir, 'astraya.db');
    try {
      // Migration 18 (#1360) changes no schema. Migrations 19, 20 (#1364) and 21 (#1500) are removed from the fixture below, so a
      // fully migrated file rolled back to user_version 17 is a v17 database.
      const setup = openDatabase(path);
      const now = new Date().toISOString();
      const later = new Date(Date.now() + 3_600_000).toISOString();
      setup
        .prepare('INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)')
        .run('live-user', 'live', 'hash', now);
      setup
        .prepare(
          'INSERT INTO users (id, username, password_hash, created_at, password_set_token, password_set_token_expires_at) VALUES (?, ?, NULL, ?, ?, ?)',
        )
        .run('pending-user', 'pending', now, 'raw-pending-token', later);
      setup
        .prepare('INSERT INTO sessions (id, user_id, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?)')
        .run('raw-live-session', 'live-user', now, later, now);
      setup.exec(
        'ALTER TABLE interpretation_results DROP COLUMN partner_person_id; ALTER TABLE users DROP COLUMN credential_version; DROP INDEX sessions_expires_at; ALTER TABLE users DROP COLUMN last_seen_at; DROP TABLE totp_recovery_codes; DROP TABLE server_secrets; ALTER TABLE users DROP COLUMN totp_secret; ALTER TABLE users DROP COLUMN totp_secret_iv; ALTER TABLE users DROP COLUMN totp_enabled_at; ALTER TABLE users DROP COLUMN totp_last_step; PRAGMA user_version = 17;',
      );
      setup.close();

      const db = openDatabase(path);
      try {
        const version = db.prepare('PRAGMA user_version').get() as unknown as { user_version: number };
        expect(version.user_version).toBe(23);
        expect(db.prepare('SELECT COUNT(*) AS n FROM sessions').get()).toEqual({ n: 0 });
        expect(
          db
            .prepare('SELECT password_set_token, password_set_token_expires_at FROM users WHERE id = ?')
            .get('pending-user'),
        ).toEqual({ password_set_token: null, password_set_token_expires_at: null });
        // The accounts themselves survive.
        expect(db.prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual({ n: 2 });
      } finally {
        db.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('is idempotent: reopening an already-migrated file runs no migration twice', () => {
    const dir = mkdtempSync(join(tmpdir(), 'astraya-db-test-'));
    const path = join(dir, 'astraya.db');
    try {
      const first = openDatabase(path);
      const before = schemaOf(first);
      first.close();

      // Simulates a process restart against the same file: migrations already
      // applied must not run again (and would fail loudly if they tried, since
      // e.g. `CREATE TABLE users` would collide with the existing one).
      const second = openDatabase(path);
      expect(schemaOf(second)).toEqual(before);
      const row = second.prepare('PRAGMA user_version').get() as unknown as { user_version: number };
      expect(row.user_version).toBe(23);
      second.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('a fresh database and a step-by-step migrated one produce the identical schema', () => {
    const fresh = openDatabase(':memory:');
    const freshSchema = schemaOf(fresh);
    fresh.close();

    const dir = mkdtempSync(join(tmpdir(), 'astraya-db-test-'));
    const path = join(dir, 'astraya.db');
    try {
      const stepped = openDatabase(path);
      expect(schemaOf(stepped)).toEqual(freshSchema);
      stepped.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  /** Exactly migration 1's DDL (`server/db.ts`), frozen here so this test always starts from the
   * schema real deployments upgraded from — not from whatever `server/db.ts` currently defines. */
  function createV1Database(path: string): void {
    const db = new DatabaseSync(path);
    db.exec(`
      PRAGMA foreign_keys = ON;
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
      CREATE UNIQUE INDEX ops_user_hlc ON ops(user_id, hlc);
      CREATE INDEX ops_user_seq ON ops(user_id, seq);
      PRAGMA user_version = 1;
    `);
    db.prepare('INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)').run(
      'legacy-user',
      'legacy',
      'legacy-hash',
      new Date().toISOString(),
    );
    db.prepare('INSERT INTO sessions (id, user_id, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?)').run(
      'legacy-session',
      'legacy-user',
      new Date().toISOString(),
      new Date().toISOString(),
      new Date().toISOString(),
    );
    db.prepare(
      'INSERT INTO ops (user_id, hlc, device_id, op_version, payload, received_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run('legacy-user', 'hlc-legacy', 'device-1', 1, Buffer.from('payload'), new Date().toISOString());
    db.close();
  }

  it('upgrades a real v1 database with existing data, without breaking foreign keys or new inserts', () => {
    const dir = mkdtempSync(join(tmpdir(), 'astraya-db-test-'));
    const path = join(dir, 'astraya.db');
    try {
      createV1Database(path);

      const db = openDatabase(path);
      const row = db.prepare('PRAGMA user_version').get() as unknown as { user_version: number };
      expect(row.user_version).toBe(23);

      // The pre-existing row survived the users rebuild intact.
      const legacyUser = db.prepare('SELECT * FROM users WHERE id = ?').get('legacy-user') as
        { password_hash: string; oidc_issuer: string | null } | undefined;
      expect(legacyUser?.password_hash).toBe('legacy-hash');
      expect(legacyUser?.oidc_issuer).toBeNull();

      // A plain login-flow insert into sessions (referencing the rebuilt users table by name)
      // still succeeds — this is the exact failure mode the naive rebuild pattern produces.
      expect(() =>
        db
          .prepare('INSERT INTO sessions (id, user_id, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?)')
          .run(
            'new-session',
            'legacy-user',
            new Date().toISOString(),
            new Date().toISOString(),
            new Date().toISOString(),
          ),
      ).not.toThrow();

      // Cascading delete still works post-rebuild.
      db.prepare('DELETE FROM users WHERE id = ?').run('legacy-user');
      const sessions = db.prepare('SELECT COUNT(*) AS count FROM sessions').get() as { count: number };
      const ops = db.prepare('SELECT COUNT(*) AS count FROM ops').get() as { count: number };
      expect(sessions.count).toBe(0);
      expect(ops.count).toBe(0);

      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('enforces foreign keys with cascading delete from users to sessions, ops and purged_entities (#308)', () => {
    const db = openDatabase(':memory:');
    db.prepare('INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)').run(
      'u1',
      'alice',
      'hash',
      new Date().toISOString(),
    );
    db.prepare('INSERT INTO sessions (id, user_id, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?)').run(
      's1',
      'u1',
      new Date().toISOString(),
      new Date().toISOString(),
      new Date().toISOString(),
    );
    db.prepare(
      'INSERT INTO ops (user_id, hlc, device_id, op_version, payload, received_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run('u1', 'hlc-1', 'device-1', 1, Buffer.from('payload'), new Date().toISOString());
    db.prepare('INSERT INTO purged_entities (user_id, entity, entity_id, purged_at) VALUES (?, ?, ?, ?)').run(
      'u1',
      'person',
      'p-1',
      new Date().toISOString(),
    );

    db.prepare('DELETE FROM users WHERE id = ?').run('u1');

    const sessions = db.prepare('SELECT COUNT(*) AS count FROM sessions').get() as { count: number };
    const ops = db.prepare('SELECT COUNT(*) AS count FROM ops').get() as { count: number };
    const purged = db.prepare('SELECT COUNT(*) AS count FROM purged_entities').get() as { count: number };
    expect(sessions.count).toBe(0);
    expect(ops.count).toBe(0);
    expect(purged.count).toBe(0);
    db.close();
  });

  it('rejects a second purged_entities row for the same (user_id, entity, entity_id)', () => {
    const db = openDatabase(':memory:');
    db.prepare('INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)').run(
      'u1',
      'alice',
      'hash',
      new Date().toISOString(),
    );
    const insertPurge = () =>
      db
        .prepare('INSERT INTO purged_entities (user_id, entity, entity_id, purged_at) VALUES (?, ?, ?, ?)')
        .run('u1', 'person', 'p-1', new Date().toISOString());
    insertPurge();
    expect(insertPurge).toThrow();
    db.close();
  });

  it('rejects a second op with the same (user_id, hlc)', () => {
    const db = openDatabase(':memory:');
    db.prepare('INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)').run(
      'u1',
      'alice',
      'hash',
      new Date().toISOString(),
    );
    const insertOp = () =>
      db
        .prepare(
          'INSERT INTO ops (user_id, hlc, device_id, op_version, payload, received_at) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run('u1', 'hlc-1', 'device-1', 1, Buffer.from('payload'), new Date().toISOString());
    insertOp();
    expect(insertOp).toThrow();
    db.close();
  });

  it('rejects a duplicate username regardless of case', () => {
    const db = openDatabase(':memory:');
    const insertUser = (id: string, username: string) =>
      db
        .prepare('INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)')
        .run(id, username, 'hash', new Date().toISOString());
    insertUser('u1', 'alice');
    expect(() => insertUser('u2', 'ALICE')).toThrow();
    db.close();
  });

  it('allows a password-only user and an OIDC-only user (NULL password_hash) side by side', () => {
    const db = openDatabase(':memory:');
    db.prepare('INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)').run(
      'u1',
      'alice',
      'hash',
      new Date().toISOString(),
    );
    expect(() =>
      db
        .prepare(
          'INSERT INTO users (id, username, password_hash, created_at, oidc_issuer, oidc_subject) VALUES (?, ?, NULL, ?, ?, ?)',
        )
        .run('u2', 'bob', new Date().toISOString(), 'https://issuer.example', 'sub-1'),
    ).not.toThrow();
    db.close();
  });

  it('rejects a second user with the same (oidc_issuer, oidc_subject) but allows many with neither set', () => {
    const db = openDatabase(':memory:');
    const insertOidcUser = (id: string, username: string) =>
      db
        .prepare(
          'INSERT INTO users (id, username, password_hash, created_at, oidc_issuer, oidc_subject) VALUES (?, ?, NULL, ?, ?, ?)',
        )
        .run(id, username, new Date().toISOString(), 'https://issuer.example', 'sub-1');
    insertOidcUser('u1', 'alice');
    expect(() => insertOidcUser('u2', 'bob')).toThrow();

    // Two local-only accounts (oidc_issuer/oidc_subject both NULL) never collide.
    const insertLocalUser = (id: string, username: string) =>
      db
        .prepare('INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)')
        .run(id, username, 'hash', new Date().toISOString());
    expect(() => insertLocalUser('u3', 'carol')).not.toThrow();
    expect(() => insertLocalUser('u4', 'dave')).not.toThrow();
    db.close();
  });

  it('allows only one user with a given password_set_token but many with none set', () => {
    const db = openDatabase(':memory:');
    const insertUser = (id: string, username: string, token: string | null) =>
      db
        .prepare(
          'INSERT INTO users (id, username, password_hash, created_at, password_set_token) VALUES (?, ?, ?, ?, ?)',
        )
        .run(id, username, 'hash', new Date().toISOString(), token);
    insertUser('u1', 'alice', 'token-1');
    expect(() => insertUser('u2', 'bob', 'token-1')).toThrow();
    expect(() => insertUser('u3', 'carol', null)).not.toThrow();
    expect(() => insertUser('u4', 'dave', null)).not.toThrow();
    db.close();
  });

  it('migration 13 removes voice-specific corrections and candidates, keeps neutral ones, and drops the persona column (#429)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'astraya-db-test-'));
    const path = join(dir, 'astraya.db');
    try {
      // Put a current database back into its version-12 shape: the persona column and the old unique indexes.
      const first = openDatabase(path);
      first.exec(`
        INSERT INTO users (id, username, password_hash, created_at) VALUES ('u', 'u', 'h', 'now');
        ALTER TABLE users DROP COLUMN role;
        ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0;
        DROP INDEX corpus_overrides_identity;
        ALTER TABLE corpus_overrides ADD COLUMN persona TEXT NOT NULL DEFAULT '';
        CREATE UNIQUE INDEX corpus_overrides_identity ON corpus_overrides(key, locale, persona);
        DROP INDEX corpus_candidates_identity;
        ALTER TABLE corpus_candidates ADD COLUMN persona TEXT NOT NULL DEFAULT '';
        CREATE UNIQUE INDEX corpus_candidates_identity ON corpus_candidates(key, locale, persona, source);
        INSERT INTO corpus_overrides (id, key, locale, persona, text, tier, tags, created_at, updated_at, updated_by)
          VALUES ('o1', 'k', 'en', '', 'neutral', 'core', '[]', 'now', 'now', 'u'),
                 ('o2', 'k', 'en', 'mystic', 'voiced', 'core', '[]', 'now', 'now', 'u');
        INSERT INTO corpus_candidates (id, key, locale, persona, text, tier, tags, source, created_at)
          VALUES ('c1', 'k', 'en', '', 'neutral', 'core', '[]', 'llm-fill', 'now'),
                 ('c2', 'k', 'en', 'cynic', 'voiced', 'core', '[]', 'llm-fill', 'now');
        -- A real version-12 database never had migration 15's table; drop it so re-running
        -- migrations from here doesn't collide with the one the first openDatabase() created.
        DROP TABLE interpretation_cost_reservations;
        -- Nor migration 16's person column and its index (#768).
        ALTER TABLE interpretation_results DROP COLUMN partner_person_id; ALTER TABLE users DROP COLUMN credential_version;
        DROP INDEX interpretation_results_user_person_created;
        ALTER TABLE interpretation_results DROP COLUMN person_id;
        -- Nor migration 17's submissions table (#1338).
        DROP TABLE corpus_submissions;
        -- Nor migration 19's index or migration 20's column (#1364).
        DROP INDEX sessions_expires_at;
        ALTER TABLE users DROP COLUMN last_seen_at;
        DROP TABLE totp_recovery_codes;
        DROP TABLE server_secrets;
        ALTER TABLE users DROP COLUMN totp_secret;
        ALTER TABLE users DROP COLUMN totp_secret_iv;
        ALTER TABLE users DROP COLUMN totp_enabled_at;
        ALTER TABLE users DROP COLUMN totp_last_step;
        PRAGMA user_version = 12;
      `);
      first.close();

      const db = openDatabase(path);
      expect(db.prepare('SELECT id FROM corpus_overrides').all()).toEqual([{ id: 'o1' }]);
      expect(db.prepare('SELECT id FROM corpus_candidates').all()).toEqual([{ id: 'c1' }]);
      for (const table of ['corpus_overrides', 'corpus_candidates']) {
        const columns = (db.prepare(`PRAGMA table_info(${table})`).all() as unknown as { name: string }[]).map(
          (column) => column.name,
        );
        expect(columns).not.toContain('persona');
      }
      // The rebuilt unique indexes still hold a key to one row per language.
      expect(() =>
        db
          .prepare(
            "INSERT INTO corpus_overrides (id, key, locale, text, tier, tags, created_at, updated_at, updated_by) VALUES ('o3', 'k', 'en', 'x', 'core', '[]', 'now', 'now', 'u')",
          )
          .run(),
      ).toThrow(/UNIQUE/);
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('migration 14 turns every existing admin into a super admin, keeps users as users, and drops is_admin (#431)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'astraya-db-test-'));
    const path = join(dir, 'astraya.db');
    try {
      // Put a current database back into its version-13 shape: the is_admin flag, no role column.
      const first = openDatabase(path);
      first.exec(`
        ALTER TABLE users DROP COLUMN role;
        ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0;
        INSERT INTO users (id, username, password_hash, is_admin, created_at)
          VALUES ('a', 'owner', 'h', 1, 'now'), ('b', 'second-admin', 'h', 1, 'now'), ('c', 'member', 'h', 0, 'now');
        -- A real version-13 database never had migration 15's table; drop it so re-running
        -- migrations from here doesn't collide with the one the first openDatabase() created.
        DROP TABLE interpretation_cost_reservations;
        -- Nor migration 16's person column and its index (#768).
        ALTER TABLE interpretation_results DROP COLUMN partner_person_id; ALTER TABLE users DROP COLUMN credential_version;
        DROP INDEX interpretation_results_user_person_created;
        ALTER TABLE interpretation_results DROP COLUMN person_id;
        -- Nor migration 17's submissions table (#1338).
        DROP TABLE corpus_submissions;
        -- Nor migration 19's index or migration 20's column (#1364).
        DROP INDEX sessions_expires_at;
        ALTER TABLE users DROP COLUMN last_seen_at;
        DROP TABLE totp_recovery_codes;
        DROP TABLE server_secrets;
        ALTER TABLE users DROP COLUMN totp_secret;
        ALTER TABLE users DROP COLUMN totp_secret_iv;
        ALTER TABLE users DROP COLUMN totp_enabled_at;
        ALTER TABLE users DROP COLUMN totp_last_step;
        PRAGMA user_version = 13;
      `);
      first.close();

      const db = openDatabase(path);
      const roles = db.prepare('SELECT username, role FROM users ORDER BY username').all();
      expect(roles).toEqual([
        { username: 'member', role: 'user' },
        { username: 'owner', role: 'super_admin' },
        { username: 'second-admin', role: 'super_admin' },
      ]);
      const columns = (db.prepare('PRAGMA table_info(users)').all() as unknown as { name: string }[]).map(
        (column) => column.name,
      );
      expect(columns).toContain('role');
      expect(columns).not.toContain('is_admin');
      // The CHECK keeps a typo from creating a fourth, unranked role.
      expect(() => db.prepare("UPDATE users SET role = 'root' WHERE username = 'member'").run()).toThrow(/CHECK/);
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('migration 16 adds a nullable person_id to saved results and keeps older rows, unlinked (#768)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'astraya-db-test-'));
    const path = join(dir, 'astraya.db');
    try {
      // Put a current database back into its version-15 shape, with one saved result in it.
      const first = openDatabase(path);
      first.exec(`
        ALTER TABLE interpretation_results DROP COLUMN partner_person_id; ALTER TABLE users DROP COLUMN credential_version;
        DROP INDEX interpretation_results_user_person_created;
        ALTER TABLE interpretation_results DROP COLUMN person_id;
        -- Nor migration 17's submissions table (#1338).
        DROP TABLE corpus_submissions;
        -- Nor migration 19's index or migration 20's column (#1364).
        DROP INDEX sessions_expires_at;
        ALTER TABLE users DROP COLUMN last_seen_at;
        DROP TABLE totp_recovery_codes;
        DROP TABLE server_secrets;
        ALTER TABLE users DROP COLUMN totp_secret;
        ALTER TABLE users DROP COLUMN totp_secret_iv;
        ALTER TABLE users DROP COLUMN totp_enabled_at;
        ALTER TABLE users DROP COLUMN totp_last_step;
        INSERT INTO users (id, username, password_hash, created_at) VALUES ('u', 'owner', 'h', 'now');
        INSERT INTO interpretation_results (id, user_id, mode, locale, sections_json, key_version, iv, created_at)
          VALUES ('r', 'u', 'grounded', 'en', x'00', 1, x'00', 'now');
        PRAGMA user_version = 15;
      `);
      first.close();

      const db = openDatabase(path);
      expect(db.prepare('SELECT id, person_id FROM interpretation_results').all()).toEqual([
        { id: 'r', person_id: null },
      ]);
      const index = db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'interpretation_results_user_person_created'",
        )
        .get();
      expect(index).toEqual({ name: 'interpretation_results_user_person_created' });
      const indexColumns = (
        db.prepare('PRAGMA index_info(interpretation_results_user_person_created)').all() as unknown as {
          name: string;
        }[]
      ).map((column) => column.name);
      expect(indexColumns).toEqual(['user_id', 'person_id', 'created_at']);
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('migration 17 adds corpus_submissions: pending by default, licence acceptance required, decider kept when an admin is deleted (#1338)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'astraya-db-test-'));
    try {
      const db = openDatabase(join(dir, 'astraya.db'));
      db.exec(`
        INSERT INTO users (id, username, password_hash, created_at) VALUES ('u', 'user', 'h', 'now'), ('a', 'admin', 'h', 'now');
        INSERT INTO corpus_submissions (id, key, locale, text, submitted_by, licence_accepted, licence_version, accepted_at, created_at, decided_by)
          VALUES ('s', 'k', 'en', 't', 'u', 1, 'v', 'now', 'now', 'a');
      `);
      expect(db.prepare('SELECT status FROM corpus_submissions').get()).toEqual({ status: 'pending' });
      // A submission without the acceptance cannot be stored.
      expect(() =>
        db
          .prepare(
            "INSERT INTO corpus_submissions (id, key, locale, text, submitted_by, licence_accepted, licence_version, accepted_at, created_at) VALUES ('x', 'k', 'en', 't', 'u', 0, 'v', 'now', 'now')",
          )
          .run(),
      ).toThrow(/CHECK/);
      // Deleting the decider keeps the history row; deleting the submitter removes theirs.
      db.exec("DELETE FROM users WHERE id = 'a'");
      expect(db.prepare('SELECT decided_by FROM corpus_submissions').get()).toEqual({ decided_by: null });
      db.exec("DELETE FROM users WHERE id = 'u'");
      expect(db.prepare('SELECT COUNT(*) AS n FROM corpus_submissions').get()).toEqual({ n: 0 });
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('migration 19 adds the sessions_expires_at index on sessions(expires_at) (#1364)', () => {
    const db = openDatabase(':memory:');
    const index = db
      .prepare("SELECT tbl_name, sql FROM sqlite_master WHERE type = 'index' AND name = 'sessions_expires_at'")
      .get() as { tbl_name: string; sql: string } | undefined;
    expect(index?.tbl_name).toBe('sessions');
    expect(index?.sql).toBe('CREATE INDEX sessions_expires_at ON sessions(expires_at)');
    db.close();
  });

  it('upgrades a v18 database: adds the index and users.last_seen_at, backfilled from the latest session (#1364)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'astraya-db-test-'));
    const path = join(dir, 'astraya.db');
    try {
      // Put a current database back into its version-18 shape (migration 18 applied, #1360), with sessions in it.
      // Starting at 17 would make migration 18 delete these sessions before the backfill reads them.
      const first = openDatabase(path);
      first.exec(`
        DROP INDEX sessions_expires_at;
        ALTER TABLE users DROP COLUMN last_seen_at;
        DROP TABLE totp_recovery_codes;
        DROP TABLE server_secrets;
        ALTER TABLE users DROP COLUMN totp_secret;
        ALTER TABLE users DROP COLUMN totp_secret_iv;
        ALTER TABLE users DROP COLUMN totp_enabled_at;
        ALTER TABLE users DROP COLUMN totp_last_step;
        INSERT INTO users (id, username, password_hash, created_at)
          VALUES ('seen', 'seen', 'h', 'now'), ('never', 'never', 'h', 'now');
        INSERT INTO sessions (id, user_id, created_at, expires_at, last_seen_at) VALUES
          ('s1', 'seen', 'now', '2026-01-01T00:00:00.000Z', '2025-12-01T00:00:00.000Z'),
          ('s2', 'seen', 'now', '2026-02-01T00:00:00.000Z', '2026-01-15T00:00:00.000Z');
        ALTER TABLE interpretation_results DROP COLUMN partner_person_id; ALTER TABLE users DROP COLUMN credential_version;
        PRAGMA user_version = 18;
      `);
      first.close();

      const db = openDatabase(path);
      const row = db.prepare('PRAGMA user_version').get() as unknown as { user_version: number };
      expect(row.user_version).toBe(23);
      expect(db.prepare('SELECT id, last_seen_at FROM users ORDER BY id').all()).toEqual([
        { id: 'never', last_seen_at: null },
        { id: 'seen', last_seen_at: '2026-01-15T00:00:00.000Z' },
      ]);
      expect(
        db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'sessions_expires_at'").get(),
      ).toEqual({ name: 'sessions_expires_at' });
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
