/**
 * The operation-relay endpoints (`server/ops/routes.ts`), exercised through
 * Fastify's `app.inject()` against a temp SQLite file — same shape as
 * `test/server-auth.test.ts`. A couple of tests open a second, independent
 * connection to the same file to simulate a row written or corrupted
 * out-of-band (a duplicate retry race, a tampered payload).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance } from 'fastify';
import { build } from '../server/index.ts';
import { hashPassword } from '../server/auth/passwords.ts';
import { createClock, encodeHlc, randomNodeId, tick } from '../src/store/hlc.ts';
import { CURRENT_KEY_VERSION, encryptPayload } from '../server/ops/crypto.ts';
import { PUSH_BATCH_MAX_BYTES } from '../src/sync/engine.ts';
import { MAX_ROW_BYTES } from '../server/ops/routes.ts';

const BOOTSTRAP_TOKEN = 'test-bootstrap-token';
const SESSION_COOKIE = 'astraya_session';
const ENCRYPTION_KEY = randomBytes(32).toString('base64');

process.env.LOG_LEVEL = 'silent';

let dir: string;
let dbPath: string;
let app: FastifyInstance;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'astraya-ops-test-'));
  dbPath = join(dir, 'astraya.db');
  process.env.ASTRAYA_BOOTSTRAP_TOKEN = BOOTSTRAP_TOKEN;
  process.env.ASTRAYA_ENCRYPTION_KEY = ENCRYPTION_KEY;
  app = await build({ dbPath });
});

afterEach(async () => {
  await app.close();
  delete process.env.ASTRAYA_BOOTSTRAP_TOKEN;
  delete process.env.ASTRAYA_ENCRYPTION_KEY;
  rmSync(dir, { recursive: true, force: true });
});

/** Creates the first admin (via bootstrap) and returns its session cookie value. */
async function setupAdmin(target: FastifyInstance, username = 'alice', password = 'correct-horse-battery') {
  const response = await target.inject({
    method: 'POST',
    url: '/api/setup',
    payload: { token: BOOTSTRAP_TOKEN, username, password },
  });
  const sessionId = response.cookies.find((c) => c.name === SESSION_COOKIE)?.value;
  if (!sessionId) throw new Error('setup did not set a session cookie');
  return sessionId;
}

/** Inserts a second, non-admin user directly (only the first admin can go through /api/setup) and logs in. */
async function createAndLoginUser(target: FastifyInstance, username: string, password: string): Promise<string> {
  const passwordHash = await hashPassword(password);
  const raw = new DatabaseSync(dbPath);
  raw
    .prepare("INSERT INTO users (id, username, password_hash, role, created_at) VALUES (?, ?, ?, 'user', ?)")
    .run(randomUUID(), username, passwordHash, new Date().toISOString());
  raw.close();

  const login = await target.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { username, password },
  });
  const sessionId = login.cookies.find((c) => c.name === SESSION_COOKIE)?.value;
  if (!sessionId) throw new Error('login did not set a session cookie');
  return sessionId;
}

/** A fresh, validly-shaped op, ahead of "now" by `aheadByMs` (default: not ahead at all). */
function makeOp(aheadByMs = 0, overrides: Partial<{ deviceId: string; opVersion: number; payload: string }> = {}) {
  const clock = createClock(randomNodeId());
  const hlc = encodeHlc(tick(clock, Date.now() + aheadByMs).clock);
  return {
    hlc,
    deviceId: overrides.deviceId ?? 'device-1',
    opVersion: overrides.opVersion ?? 1,
    payload: overrides.payload ?? Buffer.from(JSON.stringify({ hello: 'world' })).toString('base64'),
  };
}

/** A field-write op, for tests that need the server to actually parse the op body (#308). */
function makeFieldOp(entity: string, entityId: string, field: string, value: unknown, aheadByMs = 0) {
  return makeOp(aheadByMs, {
    payload: Buffer.from(JSON.stringify({ entity, entityId, field, value })).toString('base64'),
  });
}

/** Names the account a sync request is for (#1378); mirrors `ACCOUNT_HEADER` in `src/sync/engine.ts`. */
const ACCOUNT_HEADER = 'x-astraya-account';

/** The account a session belongs to, the way a client learns it: from `/api/auth/me`. */
async function accountOf(target: FastifyInstance, sessionId: string): Promise<string> {
  const response = await target.inject({
    method: 'GET',
    url: '/api/auth/me',
    cookies: { [SESSION_COOKIE]: sessionId },
  });
  if (response.statusCode !== 200) return 'no-account';
  return response.json<{ user: { id: string } }>().user.id;
}

/** `account` defaults to the session's own; pass another id, or `null` for no header at all (#1378). */
async function appendOps(target: FastifyInstance, sessionId: string, ops: unknown, account?: string | null) {
  const expected = account === undefined ? await accountOf(target, sessionId) : account;
  return target.inject({
    method: 'POST',
    url: '/api/ops',
    cookies: { [SESSION_COOKIE]: sessionId },
    headers: expected === null ? {} : { [ACCOUNT_HEADER]: expected },
    payload: { ops },
  });
}

async function pullOps(target: FastifyInstance, sessionId: string, since?: number, account?: string | null) {
  const expected = account === undefined ? await accountOf(target, sessionId) : account;
  return target.inject({
    method: 'GET',
    url: since === undefined ? '/api/ops' : `/api/ops?since=${since}`,
    cookies: { [SESSION_COOKIE]: sessionId },
    headers: expected === null ? {} : { [ACCOUNT_HEADER]: expected },
  });
}

describe('POST /api/ops and GET /api/ops', () => {
  it('round-trips an op: append assigns a seq, pull decrypts it back unchanged', async () => {
    const sessionId = await setupAdmin(app);
    const op = makeOp();

    const append = await appendOps(app, sessionId, [op]);
    expect(append.statusCode).toBe(200);
    const { seqs } = append.json<{ seqs: number[] }>();
    expect(seqs).toHaveLength(1);
    expect(seqs[0]).toBeGreaterThan(0);

    const pull = await pullOps(app, sessionId);
    expect(pull.statusCode).toBe(200);
    const { ops } = pull.json<{
      ops: { seq: number; hlc: string; deviceId: string; opVersion: number; payload: string }[];
    }>();
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ seq: seqs[0], hlc: op.hlc, deviceId: op.deviceId, opVersion: op.opVersion });
    expect(ops[0]?.payload).toBe(op.payload);
  });

  it("scopes ops to the authenticated user: one user cannot see or affect another user's ops (#80)", async () => {
    const aliceSession = await setupAdmin(app, 'alice', 'correct-horse-battery');
    const bobSession = await createAndLoginUser(app, 'bob', 'another-horse-battery');

    const aliceAppend = await appendOps(app, aliceSession, [makeOp()]);
    const aliceSeq = aliceAppend.json<{ seqs: number[] }>().seqs[0];

    const bobPull = await pullOps(app, bobSession);
    expect(bobPull.json<{ ops: unknown[] }>().ops).toHaveLength(0);

    // Bob pulling "since" a seq lower than Alice's still sees nothing of hers.
    const bobPullSince = await pullOps(app, bobSession, (aliceSeq ?? 1) - 1);
    expect(bobPullSince.json<{ ops: unknown[] }>().ops).toHaveLength(0);

    const bobAppend = await appendOps(app, bobSession, [makeOp()]);
    const bobSeq = bobAppend.json<{ seqs: number[] }>().seqs[0];
    expect(bobSeq).not.toBe(aliceSeq);

    const alicePull = await pullOps(app, aliceSession);
    expect(alicePull.json<{ ops: unknown[] }>().ops).toHaveLength(1);
  });

  it('refuses a request bound to another account than the cookie’s, and writes nothing to either (#1378)', async () => {
    const aliceSession = await setupAdmin(app, 'alice', 'correct-horse-battery');
    const bobSession = await createAndLoginUser(app, 'bob', 'another-horse-battery');
    const aliceId = await accountOf(app, aliceSession);

    // Alice's client, still running after this browser signed in as Bob: Bob's cookie, Alice's account.
    const append = await appendOps(app, bobSession, [makeOp()], aliceId);
    expect(append.statusCode).toBe(403);
    expect(append.json<{ code: string }>().code).toBe('account-mismatch');
    const pull = await pullOps(app, bobSession, undefined, aliceId);
    expect(pull.statusCode).toBe(403);
    expect(pull.json<{ code: string }>().code).toBe('account-mismatch');

    expect((await pullOps(app, bobSession)).json<{ ops: unknown[] }>().ops).toHaveLength(0);
    expect((await pullOps(app, aliceSession)).json<{ ops: unknown[] }>().ops).toHaveLength(0);
    const raw = new DatabaseSync(dbPath, { readOnly: true });
    const { count } = raw.prepare('SELECT COUNT(*) AS count FROM ops').get() as { count: number };
    raw.close();
    expect(count).toBe(0);
  });

  it('refuses a request that names no account, and writes nothing (#1378)', async () => {
    const sessionId = await setupAdmin(app);
    const append = await appendOps(app, sessionId, [makeOp()], null);
    expect(append.statusCode).toBe(400);
    expect(append.json<{ code: string }>().code).toBe('account-required');
    const pull = await pullOps(app, sessionId, undefined, null);
    expect(pull.statusCode).toBe(400);
    expect(pull.json<{ code: string }>().code).toBe('account-required');
    expect((await pullOps(app, sessionId)).json<{ ops: unknown[] }>().ops).toHaveLength(0);
  });

  it('is idempotent on a retried (user, hlc) pair: same seq, no duplicate row', async () => {
    const sessionId = await setupAdmin(app);
    const op = makeOp();

    const first = await appendOps(app, sessionId, [op]);
    const second = await appendOps(app, sessionId, [op]);
    expect(first.json<{ seqs: number[] }>().seqs).toEqual(second.json<{ seqs: number[] }>().seqs);

    const pull = await pullOps(app, sessionId);
    expect(pull.json<{ ops: unknown[] }>().ops).toHaveLength(1);
  });

  it('accepts an op whose clock is ahead but within the skew-tolerance band', async () => {
    const sessionId = await setupAdmin(app);
    const op = makeOp(2 * 60 * 60 * 1000); // 2h ahead: over the 5-minute warn line, under the 24h reject line.
    const response = await appendOps(app, sessionId, [op]);
    expect(response.statusCode).toBe(200);
  });

  it('quarantines an op more than 24h ahead of server time instead of rejecting the whole batch (#105, #312)', async () => {
    const sessionId = await setupAdmin(app);
    const good = makeOp();
    const skewed = makeOp(25 * 60 * 60 * 1000);
    const response = await appendOps(app, sessionId, [good, skewed]);
    expect(response.statusCode).toBe(200);
    const { seqs, skipped } = response.json<{ seqs: number[]; skipped: string[] }>();
    expect(seqs).toHaveLength(1);
    expect(skipped).toEqual([skewed.hlc]);

    const pull = await pullOps(app, sessionId);
    const { ops } = pull.json<{ ops: { hlc: string }[] }>();
    expect(ops).toHaveLength(1);
    expect(ops[0]?.hlc).toBe(good.hlc);
  });

  it('quarantines every op in an all-skewed batch, still with a 200', async () => {
    const sessionId = await setupAdmin(app);
    const skewed = makeOp(25 * 60 * 60 * 1000);
    const response = await appendOps(app, sessionId, [skewed]);
    expect(response.statusCode).toBe(200);
    const { seqs, skipped } = response.json<{ seqs: number[]; skipped: string[] }>();
    expect(seqs).toEqual([]);
    expect(skipped).toEqual([skewed.hlc]);

    const pull = await pullOps(app, sessionId);
    expect(pull.json<{ ops: unknown[] }>().ops).toHaveLength(0);
  });

  it('rejects a malformed op with 400', async () => {
    const sessionId = await setupAdmin(app);
    const response = await appendOps(app, sessionId, [
      { hlc: 'not-a-real-hlc', deviceId: 'd1', opVersion: 1, payload: 'x' },
    ]);
    expect(response.statusCode).toBe(400);
  });

  it('rejects a payload that is not valid base64 with 400 rather than failing mid-batch (#320)', async () => {
    const sessionId = await setupAdmin(app);
    const good = makeOp();
    const bad = makeOp(0, { payload: 'not-valid-base64!!!' });
    const response = await appendOps(app, sessionId, [good, bad]);
    expect(response.statusCode).toBe(400);

    // Rejected up front, alongside the type/shape validation — nothing from
    // this batch (including the otherwise-valid op) was stored.
    const pull = await pullOps(app, sessionId);
    expect(pull.json<{ ops: unknown[] }>().ops).toHaveLength(0);
  });

  it('rejects a batch that would push a user over its op-log quota (#322)', async () => {
    const sessionId = await setupAdmin(app);
    // Directly seed the ops table to just under the quota, rather than actually
    // inserting 200,000 rows through the HTTP layer in a test.
    const raw = new DatabaseSync(dbPath);
    const me = raw.prepare('SELECT id FROM users WHERE username = ?').get('alice') as { id: string };
    const insert = raw.prepare(
      'INSERT INTO ops (user_id, hlc, device_id, op_version, payload, key_version, iv, received_at) VALUES (?, ?, ?, 1, ?, 1, ?, ?)',
    );
    const now = new Date().toISOString();
    raw.exec('BEGIN');
    for (let i = 0; i < 200_000; i++) {
      insert.run(me.id, `seed-${String(i)}`, 'seed-device', Buffer.from('x'), Buffer.from('y'), now);
    }
    raw.exec('COMMIT');
    raw.close();

    const response = await appendOps(app, sessionId, [makeOp()]);
    expect(response.statusCode).toBe(409);
    expect(response.json<{ error: string }>().error).toMatch(/quota/i);
  });

  it('a tampered stored payload fails decryption loudly rather than returning wrong or empty data', async () => {
    const sessionId = await setupAdmin(app);
    const append = await appendOps(app, sessionId, [makeOp()]);
    const seq = append.json<{ seqs: number[] }>().seqs[0];
    if (seq === undefined) throw new Error('append did not return a seq');

    const raw = new DatabaseSync(dbPath);
    raw.prepare('UPDATE ops SET payload = ? WHERE seq = ?').run(Buffer.from('this is not a valid gcm ciphertext'), seq);
    raw.close();

    const pull = await pullOps(app, sessionId);
    expect(pull.statusCode).toBe(500);
  });

  it('returns 401 for both routes with no session cookie', async () => {
    const append = await app.inject({ method: 'POST', url: '/api/ops', payload: { ops: [makeOp()] } });
    const pull = await app.inject({ method: 'GET', url: '/api/ops' });
    expect(append.statusCode).toBe(401);
    expect(pull.statusCode).toBe(401);
  });

  it('returns 503 for both routes when no encryption key is configured', async () => {
    delete process.env.ASTRAYA_ENCRYPTION_KEY;
    const disabledDir = mkdtempSync(join(tmpdir(), 'astraya-ops-disabled-test-'));
    const disabledApp = await build({ dbPath: join(disabledDir, 'astraya.db') });
    try {
      const sessionId = await setupAdmin(disabledApp);
      const append = await appendOps(disabledApp, sessionId, [makeOp()]);
      const pull = await pullOps(disabledApp, sessionId);
      expect(append.statusCode).toBe(503);
      expect(pull.statusCode).toBe(503);
    } finally {
      await disabledApp.close();
      rmSync(disabledDir, { recursive: true, force: true });
    }
  });

  it('throws at startup on a malformed encryption key instead of silently disabling the relay', async () => {
    process.env.ASTRAYA_ENCRYPTION_KEY = 'not-the-right-length';
    const badKeyDir = mkdtempSync(join(tmpdir(), 'astraya-ops-badkey-test-'));
    try {
      await expect(build({ dbPath: join(badKeyDir, 'astraya.db') })).rejects.toThrow();
    } finally {
      rmSync(badKeyDir, { recursive: true, force: true });
    }
  });

  it('refuses a blank or non-numeric `since` rather than reading it as "from the beginning" (#336)', async () => {
    const sessionId = await setupAdmin(app);
    await appendOps(app, sessionId, [makeOp()]);

    // `Number('')` and `Number(' ')` are both 0, and 0 is the one value that means "send
    // the whole log again" — the expensive answer to give a client that meant to send a
    // cursor and built a blank query string instead.
    for (const value of ['', '%20', 'abc', '-1', '1.5', '1e3', '0x1']) {
      const response = await app.inject({
        method: 'GET',
        url: `/api/ops?since=${value}`,
        cookies: { [SESSION_COOKIE]: sessionId },
        headers: { [ACCOUNT_HEADER]: await accountOf(app, sessionId) },
      });
      expect(response.statusCode, `?since=${value}`).toBe(400);
    }

    // An absent `since` still means "from the beginning" — that is a first sync, not a
    // mistake, and is the one case where the default is what the client meant.
    expect((await pullOps(app, sessionId)).json<{ ops: unknown[] }>().ops).toHaveLength(1);
    expect((await pullOps(app, sessionId, 0)).json<{ ops: unknown[] }>().ops).toHaveLength(1);
  });
});

describe('purge propagation and server-side erasure (#308)', () => {
  it('erases an entity’s already-stored rows the moment its purge marker lands, keeping only the marker', async () => {
    const sessionId = await setupAdmin(app);
    const create = makeFieldOp('person', 'p-1', 'displayName', 'Ada');
    const other = makeFieldOp('person', 'p-1', 'civil', { year: 1960, month: 6, day: 15 }, 1);
    await appendOps(app, sessionId, [create, other]);

    const marker = makeFieldOp('person', 'p-1', 'purged', true, 2);
    const response = await appendOps(app, sessionId, [marker]);
    expect(response.statusCode).toBe(200);

    const pull = await pullOps(app, sessionId);
    const { ops } = pull.json<{ ops: { hlc: string }[] }>();
    expect(ops.map((op) => op.hlc)).toEqual([marker.hlc]);
  });

  it('erases birth and consultation note rows on a person purge, keeping only the marker (#919)', async () => {
    const sessionId = await setupAdmin(app);
    const birthRevision = makeFieldOp('birthNote', 'p-1', 'rev/r-birth', { text: 'Birth text', parents: [] });
    const consultationRevision = makeFieldOp(
      'consultationNote',
      'p-1',
      'rev/n-1/r-1',
      { text: 'Consult text', parents: [] },
      1,
    );
    await appendOps(app, sessionId, [birthRevision, consultationRevision]);

    const marker = makeFieldOp('birthNote', 'p-1', 'purged', true, 2);
    const consultationMarker = makeFieldOp('consultationNote', 'p-1', 'purged', true, 3);
    const response = await appendOps(app, sessionId, [marker, consultationMarker]);
    expect(response.statusCode).toBe(200);

    const pull = await pullOps(app, sessionId);
    const { ops } = pull.json<{ ops: { hlc: string }[] }>();
    expect(ops.map((op) => op.hlc)).toEqual([marker.hlc, consultationMarker.hlc]);
  });

  it('quarantines a later push naming an already-purged entity, rather than storing it', async () => {
    const sessionId = await setupAdmin(app);
    const marker = makeFieldOp('person', 'p-1', 'purged', true);
    await appendOps(app, sessionId, [marker]);

    const stale = makeFieldOp('person', 'p-1', 'displayName', 'Resurrected', 1);
    const response = await appendOps(app, sessionId, [stale]);
    expect(response.statusCode).toBe(200);
    const { seqs, skipped } = response.json<{ seqs: number[]; skipped: string[] }>();
    expect(seqs).toEqual([]);
    expect(skipped).toEqual([stale.hlc]);

    const pull = await pullOps(app, sessionId);
    const { ops } = pull.json<{ ops: { hlc: string }[] }>();
    expect(ops.map((op) => op.hlc)).toEqual([marker.hlc]);
  });

  it('erases and quarantines within the same batch, in order, when the marker arrives before a stale edit', async () => {
    const sessionId = await setupAdmin(app);
    const create = makeFieldOp('person', 'p-1', 'displayName', 'Ada');
    await appendOps(app, sessionId, [create]);

    const marker = makeFieldOp('person', 'p-1', 'purged', true, 1);
    const stale = makeFieldOp('person', 'p-1', 'displayName', 'Resurrected', 2);
    const response = await appendOps(app, sessionId, [marker, stale]);
    const { seqs, skipped } = response.json<{ seqs: number[]; skipped: string[] }>();
    expect(seqs).toHaveLength(1);
    expect(skipped).toEqual([stale.hlc]);

    const pull = await pullOps(app, sessionId);
    const { ops } = pull.json<{ ops: { hlc: string }[] }>();
    expect(ops.map((op) => op.hlc)).toEqual([marker.hlc]);
  });

  it('scopes the deny-list and the erasure per-user: another user’s same-shaped entityId is unaffected', async () => {
    const aliceSession = await setupAdmin(app, 'alice', 'correct-horse-battery');
    const bobSession = await createAndLoginUser(app, 'bob', 'another-horse-battery');

    const bobCreate = makeFieldOp('person', 'p-1', 'displayName', 'Grace');
    await appendOps(app, bobSession, [bobCreate]);

    const aliceMarker = makeFieldOp('person', 'p-1', 'purged', true);
    await appendOps(app, aliceSession, [aliceMarker]);

    const bobPull = await pullOps(app, bobSession);
    const { ops } = bobPull.json<{ ops: { hlc: string }[] }>();
    expect(ops.map((op) => op.hlc)).toEqual([bobCreate.hlc]);

    // Bob's own edit to the same-shaped id, after Alice's purge, is still his to make —
    // the deny-list is per-user, not a global name collision.
    const bobEdit = makeFieldOp('person', 'p-1', 'displayName', 'Grace Hopper', 1);
    const response = await appendOps(app, bobSession, [bobEdit]);
    const { seqs, skipped } = response.json<{ seqs: number[]; skipped: string[] }>();
    expect(seqs).toHaveLength(1);
    expect(skipped).toEqual([]);
  });
});

describe('the account preferences entity on the relay (#1066, ADR 0004 test 4)', () => {
  const pulledHlcs = async (sessionId: string): Promise<string[]> =>
    (await pullOps(app, sessionId)).json<{ ops: { hlc: string }[] }>().ops.map((op) => op.hlc);

  it('stores and returns account ops like any other, with no server change', async () => {
    const sessionId = await setupAdmin(app);
    const locale = makeFieldOp('account', 'preferences', 'locale', 'nl');
    const response = await appendOps(app, sessionId, [locale]);
    expect(response.statusCode).toBe(200);
    expect(response.json<{ skipped: string[] }>().skipped).toEqual([]);
    const pulled = (await pullOps(app, sessionId)).json<{ ops: { hlc: string; payload: string }[] }>().ops;
    expect(pulled.map((op) => op.hlc)).toEqual([locale.hlc]);
    expect(pulled[0]?.payload).toBe(locale.payload);
  });

  it('never shows one user the other’s preferences, though both use the same entity id', async () => {
    const aliceSession = await setupAdmin(app, 'alice', 'correct-horse-battery');
    const bobSession = await createAndLoginUser(app, 'bob', 'another-horse-battery');
    const alice = makeFieldOp('account', 'preferences', 'locale', 'nl');
    const bob = makeFieldOp('account', 'preferences', 'locale', 'en', 1);
    await appendOps(app, aliceSession, [alice]);
    await appendOps(app, bobSession, [bob]);
    expect(await pulledHlcs(aliceSession)).toEqual([alice.hlc]);
    expect(await pulledHlcs(bobSession)).toEqual([bob.hlc]);
  });

  it('keeps a user’s account rows when one of their people is purged', async () => {
    const sessionId = await setupAdmin(app);
    const prefs = makeFieldOp('account', 'preferences', 'locale', 'nl');
    const person = makeFieldOp('person', 'p-1', 'displayName', 'Ada', 1);
    await appendOps(app, sessionId, [prefs, person]);
    const marker = makeFieldOp('person', 'p-1', 'purged', true, 2);
    await appendOps(app, sessionId, [marker]);
    expect(await pulledHlcs(sessionId)).toEqual([prefs.hlc, marker.hlc]);
  });

  it('confines a deny-listed account entity to its own user, and recovers as the runbook says', async () => {
    const aliceSession = await setupAdmin(app, 'alice', 'correct-horse-battery');
    const bobSession = await createAndLoginUser(app, 'bob', 'another-horse-battery');
    // A modified client sends an account purge marker for Alice (the app itself refuses to write one).
    await appendOps(app, aliceSession, [makeFieldOp('account', 'preferences', 'purged', true)]);

    const refused = makeFieldOp('account', 'preferences', 'locale', 'nl', 1);
    expect((await appendOps(app, aliceSession, [refused])).json<{ skipped: string[] }>().skipped).toEqual([
      refused.hlc,
    ]);
    const bobWrite = makeFieldOp('account', 'preferences', 'locale', 'en', 2);
    expect((await appendOps(app, bobSession, [bobWrite])).json<{ skipped: string[] }>().skipped).toEqual([]);

    // docs/ops/ACCOUNT-PREFERENCES-RECOVERY.md: delete the deny-list row, then a new write is stored again.
    const raw = new DatabaseSync(dbPath);
    raw
      .prepare(
        "DELETE FROM purged_entities WHERE user_id = (SELECT id FROM users WHERE username = 'alice') AND entity = 'account' AND entity_id = 'preferences'",
      )
      .run();
    raw.close();
    const again = makeFieldOp('account', 'preferences', 'locale', 'nl', 3);
    expect((await appendOps(app, aliceSession, [again])).json<{ skipped: string[] }>().skipped).toEqual([]);
  });
});

describe('GET /api/ops byte-limited pages (#2091)', () => {
  const PAGE_BYTES = 256 * 1024;

  interface PulledOp {
    seq: number;
    hlc: string;
    payload: string;
  }
  interface Page {
    ops: PulledOp[];
    more?: boolean;
  }

  /** A field-write op whose value is `chars` characters of mixed CJK, Latin and emoji text, so its plaintext is about 3 bytes a character. */
  function makeLargeOp(label: string, chars: number) {
    const unit = '占星術の手紙 Astraya 星 ✨ ';
    const value = `${label}:${unit.repeat(Math.ceil(chars / unit.length)).slice(0, chars)}`;
    return makeFieldOp('person', label, 'note', value);
  }

  /** Pushes `ops` three at a time, so each request stays under the server's 1 MB body limit. */
  async function pushAll(session: string, ops: ReturnType<typeof makeOp>[]) {
    for (let i = 0; i < ops.length; i += 3) {
      const response = await appendOps(app, session, ops.slice(i, i + 3));
      expect(response.statusCode).toBe(200);
    }
  }

  /**
   * Writes an op straight into the ops table, encrypted the way the relay does, so a row over the per-row push limit
   * (#2091) can exist on the server without going through POST /api/ops, which now refuses it.
   */
  function seedOversizedOp(op: ReturnType<typeof makeLargeOp>) {
    const raw = new DatabaseSync(dbPath);
    const me = raw.prepare('SELECT id FROM users WHERE username = ?').get('alice') as { id: string };
    const plaintext = Buffer.from(op.payload, 'base64');
    const { ciphertext, iv } = encryptPayload(plaintext, Buffer.from(ENCRYPTION_KEY, 'base64'));
    raw
      .prepare(
        'INSERT INTO ops (user_id, hlc, device_id, op_version, payload, key_version, iv, received_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(me.id, op.hlc, op.deviceId, op.opVersion, ciphertext, CURRENT_KEY_VERSION, iv, new Date().toISOString());
    raw.close();
  }

  async function pullPage(session: string, since: number): Promise<{ page: Page; bytes: number }> {
    const response = await pullOps(app, session, since);
    expect(response.statusCode).toBe(200);
    return { page: response.json<Page>(), bytes: Buffer.byteLength(response.body) };
  }

  /** A reader that follows `more` (the post-#2249 client): one run, pages until no more rows are promised. */
  async function pullWithMore(
    session: string,
  ): Promise<{ ops: PulledOp[]; sizes: number[]; flags: (boolean | undefined)[] }> {
    const ops: PulledOp[] = [];
    const sizes: number[] = [];
    const flags: (boolean | undefined)[] = [];
    let since = 0;
    for (let guard = 0; guard < 100; guard += 1) {
      const { page, bytes } = await pullPage(session, since);
      sizes.push(bytes);
      flags.push(page.more);
      ops.push(...page.ops);
      const last = page.ops[page.ops.length - 1];
      if (!last || page.more !== true) break;
      since = last.seq;
    }
    return { ops, sizes, flags };
  }

  it('cuts a page of large multilingual rows at 256 KiB with `more: true`, and a reader following `more` gets every row', async () => {
    const session = await setupAdmin(app);
    const pushed = Array.from({ length: 9 }, (_, i) => makeLargeOp(`n${String(i)}`, 65_000));
    await pushAll(session, pushed);

    const first = await pullPage(session, 0);
    expect(first.bytes).toBeLessThanOrEqual(PAGE_BYTES);
    expect(first.page.more).toBe(true);
    expect(first.page.ops).toHaveLength(1);

    const { ops, sizes, flags } = await pullWithMore(session);
    for (const size of sizes) expect(size).toBeLessThanOrEqual(PAGE_BYTES);
    expect(sizes.length).toBeGreaterThan(1);
    expect(flags.slice(0, -1).every((flag) => flag === true)).toBe(true);
    expect(flags[flags.length - 1]).not.toBe(true);
    expect(ops.map((op) => op.hlc)).toEqual(pushed.map((op) => op.hlc));
    expect(ops.map((op) => op.payload)).toEqual(pushed.map((op) => op.payload));
  });

  it('packs several smaller rows into one page up to the budget and never splits a row', async () => {
    const session = await setupAdmin(app);
    const pushed = Array.from({ length: 12 }, (_, i) => makeLargeOp(`s${String(i)}`, 20_000));
    await pushAll(session, pushed);

    const { ops, sizes } = await pullWithMore(session);
    expect(sizes.length).toBeGreaterThan(1);
    for (const size of sizes) expect(size).toBeLessThanOrEqual(PAGE_BYTES);
    const firstPage = await pullPage(session, 0);
    expect(firstPage.page.ops.length).toBeGreaterThan(1);
    expect(ops.map((op) => op.payload)).toEqual(pushed.map((op) => op.payload));
  });

  it('returns a single row larger than 256 KiB alone, and a reader still reaches the rows after it', async () => {
    const session = await setupAdmin(app);
    const huge = makeLargeOp('huge', 120_000);
    const small = makeFieldOp('person', 'small', 'note', 'tiny');
    // Over the per-row push limit (#2091), so seeded directly: POST /api/ops now refuses it.
    seedOversizedOp(huge);
    await pushAll(session, [small]);

    const first = await pullPage(session, 0);
    expect(first.bytes).toBeGreaterThan(PAGE_BYTES);
    expect(first.page.ops).toHaveLength(1);
    expect(first.page.ops[0]?.hlc).toBe(huge.hlc);
    expect(first.page.more).toBe(true);

    const { ops } = await pullWithMore(session);
    expect(ops.map((op) => op.hlc)).toEqual([huge.hlc, small.hlc]);
  });

  it('a lone oversized row with nothing after it has no `more`', async () => {
    const session = await setupAdmin(app);
    seedOversizedOp(makeLargeOp('huge', 120_000));

    const { page } = await pullPage(session, 0);
    expect(page.ops).toHaveLength(1);
    expect(page.more).toBeUndefined();
  });

  it('omits `more` when no rows are left, for an empty account and at the end of the log', async () => {
    const session = await setupAdmin(app);
    const empty = await pullPage(session, 0);
    expect(empty.page).toEqual({ ops: [] });

    await pushAll(session, [makeOp(), makeOp()]);
    const all = await pullPage(session, 0);
    expect(all.page.ops).toHaveLength(2);
    expect(all.page.more).toBeUndefined();
    const last = all.page.ops[1];
    const after = await pullPage(session, last?.seq ?? 0);
    expect(after.page).toEqual({ ops: [] });
  });

  it('keeps the 500-row ceiling and says `more` when the 501st row exists', async () => {
    const session = await setupAdmin(app);
    // Two pushes of 500 and 1 would do; the batch cap is 500, so push 501 as two requests.
    expect(
      (
        await appendOps(
          app,
          session,
          Array.from({ length: 500 }, () => makeOp()),
        )
      ).statusCode,
    ).toBe(200);
    expect((await appendOps(app, session, [makeOp()])).statusCode).toBe(200);
    const first = await pullPage(session, 0);
    expect(first.page.ops).toHaveLength(500);
    expect(first.page.more).toBe(true);
  });

  it('keeps every existing response field on a row unchanged', async () => {
    const session = await setupAdmin(app);
    await pushAll(session, [makeOp()]);
    const { page } = await pullPage(session, 0);
    expect(Object.keys(page)).toEqual(['ops']);
    expect(Object.keys(page.ops[0] ?? {}).sort()).toEqual(
      ['deviceId', 'hlc', 'opVersion', 'payload', 'receivedAt', 'seq'].sort(),
    );
  });

  it('an old-style reader (no `more`, stops on fewer than 500 rows) reaches the same final set over repeated polls', async () => {
    const session = await setupAdmin(app);
    const pushed = Array.from({ length: 7 }, (_, i) => makeLargeOp(`o${String(i)}`, 65_000));
    await pushAll(session, pushed);

    // Each poll is one pull run: the old rule ends it after the first page, because fewer than 500 rows came back.
    const seen: PulledOp[] = [];
    let polls = 0;
    for (; polls < 50; polls += 1) {
      const last = seen[seen.length - 1];
      const { page } = await pullPage(session, last?.seq ?? 0);
      if (page.ops.length === 0) break;
      seen.push(...page.ops);
    }
    expect(polls).toBeGreaterThan(1);
    expect(seen.map((op) => op.hlc)).toEqual(pushed.map((op) => op.hlc));
    expect(seen.map((op) => op.payload)).toEqual(pushed.map((op) => op.payload));

    const withMore = await pullWithMore(session);
    expect(withMore.ops.map((op) => op.payload)).toEqual(seen.map((op) => op.payload));
  });
});

describe('POST /api/ops per-row limit (#2091)', () => {
  const ROW_LIMIT = 262_059;

  /** Encoded size of an op exactly as the client sends it, which is what the server measures. */
  function wireBytes(op: ReturnType<typeof makeOp>): number {
    return Buffer.byteLength(JSON.stringify(op));
  }

  /** A field-write op whose encoded size is the largest that is still `<= limit` (binary search over the value length). */
  function opAtMost(limit: number, label: string) {
    let low = 0;
    let high = limit;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (wireBytes(makeFieldOp('person', label, 'note', 'a'.repeat(mid))) <= limit) low = mid;
      else high = mid - 1;
    }
    return makeFieldOp('person', label, 'note', 'a'.repeat(low));
  }

  /** Every stored seq, following `more` because a page is byte-limited (#2091). */
  async function storedSeqs(session: string): Promise<number[]> {
    const seqs: number[] = [];
    let since = 0;
    for (let guard = 0; guard < 20; guard += 1) {
      const page = (await pullOps(app, session, since)).json<{ ops: { seq: number }[]; more?: boolean }>();
      seqs.push(...page.ops.map((op) => op.seq));
      const last = page.ops[page.ops.length - 1];
      if (page.more !== true || last === undefined) break;
      since = last.seq;
    }
    return seqs;
  }

  it('uses the same figure as the client push budget', () => {
    expect(MAX_ROW_BYTES).toBe(ROW_LIMIT);
    expect(MAX_ROW_BYTES).toBe(PUSH_BATCH_MAX_BYTES);
  });

  it('stores a row at the limit and a row just under it', async () => {
    const session = await setupAdmin(app);
    const atLimit = opAtMost(ROW_LIMIT, 'at');
    expect(wireBytes(atLimit)).toBeLessThanOrEqual(ROW_LIMIT);
    expect(wireBytes(atLimit)).toBeGreaterThan(ROW_LIMIT - 4);
    const under = makeFieldOp('person', 'under', 'note', 'a'.repeat(ROW_LIMIT / 2));
    expect(wireBytes(under)).toBeLessThan(ROW_LIMIT);

    const response = await appendOps(app, session, [atLimit, under]);

    expect(response.statusCode).toBe(200);
    expect(response.json<{ seqs: number[] }>().seqs).toHaveLength(2);
    expect(await storedSeqs(session)).toHaveLength(2);
  });

  it('refuses the smallest row over the limit with row-too-large and stores nothing', async () => {
    const session = await setupAdmin(app);
    const atLimit = opAtMost(ROW_LIMIT, 'edge');
    const body = JSON.parse(Buffer.from(atLimit.payload, 'base64').toString()) as { value: string };
    // One character more than the largest accepted value: base64 grows by at most 4 bytes, so this is just over.
    const over = makeFieldOp('person', 'edge', 'note', `${body.value}a`);
    expect(wireBytes(over)).toBeGreaterThan(ROW_LIMIT);
    expect(wireBytes(over)).toBeLessThanOrEqual(ROW_LIMIT + 4);

    const response = await appendOps(app, session, [over]);

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: 'row-too-large', hlcs: [over.hlc] });
    expect(await storedSeqs(session)).toEqual([]);
  });

  it('refuses the whole batch when one row is oversized: no partial write, the oversized row is named', async () => {
    const session = await setupAdmin(app);
    const good = makeFieldOp('person', 'good', 'displayName', 'Ada');
    const huge = makeFieldOp('person', 'huge', 'note', 'a'.repeat(ROW_LIMIT));
    const alsoGood = makeFieldOp('person', 'good2', 'displayName', 'Grace');

    const response = await appendOps(app, session, [good, huge, alsoGood]);

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: 'row-too-large', hlcs: [huge.hlc] });
    expect(await storedSeqs(session)).toEqual([]);

    // The client resends the rest without the named row, and that batch is stored.
    const retry = await appendOps(app, session, [good, alsoGood]);
    expect(retry.statusCode).toBe(200);
    expect(await storedSeqs(session)).toHaveLength(2);
  });

  it('accepts a 50,000-character CJK note revision, the owner Q1 case of about 200 KB', async () => {
    const session = await setupAdmin(app);
    const note = makeOp(0, {
      payload: Buffer.from(
        JSON.stringify({
          entity: 'birthNote',
          entityId: 'p'.repeat(36),
          field: `rev/${'r'.repeat(40)}`,
          value: { text: '漢'.repeat(50_000), parents: ['x'.repeat(40)] },
        }),
      ).toString('base64'),
    });
    expect(wireBytes(note)).toBeGreaterThan(190_000);
    expect(wireBytes(note)).toBeLessThan(ROW_LIMIT);

    const response = await appendOps(app, session, [note]);

    expect(response.statusCode).toBe(200);
    expect(await storedSeqs(session)).toHaveLength(1);
  });

  it('keeps the other validation errors as they were', async () => {
    const session = await setupAdmin(app);
    const response = await appendOps(app, session, [{ hlc: 'nope' }]);
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: 'invalid-request' });
  });
});

describe('per-account byte quota (#2091)', () => {
  const CAP = 16 * 1024 * 1024;

  /** Stored bytes the quota counts for one row: the encrypted payload (tag included) plus the IV. */
  function storedBytesOf(payloadBase64: string): number {
    const plaintext = Buffer.from(payloadBase64, 'base64');
    const { ciphertext, iv } = encryptPayload(plaintext, Buffer.from(ENCRYPTION_KEY, 'base64'));
    return ciphertext.length + iv.length;
  }

  /** Seeds rows straight into the ops table for one account, encrypted as the relay does, to reach the cap cheaply. */
  function seedRows(userId: string, count: number, payloadBase64: string) {
    const raw = new DatabaseSync(dbPath);
    const insert = raw.prepare(
      'INSERT INTO ops (user_id, hlc, device_id, op_version, payload, key_version, iv, received_at) VALUES (?, ?, ?, 1, ?, ?, ?, ?)',
    );
    const now = new Date().toISOString();
    const plaintext = Buffer.from(payloadBase64, 'base64');
    raw.exec('BEGIN');
    for (let i = 0; i < count; i++) {
      const { ciphertext, iv } = encryptPayload(plaintext, Buffer.from(ENCRYPTION_KEY, 'base64'));
      const hlc = encodeHlc(tick(createClock(randomNodeId()), Date.now() + i).clock);
      insert.run(userId, hlc, 'seed-device', ciphertext, CURRENT_KEY_VERSION, iv, now);
    }
    raw.exec('COMMIT');
    raw.close();
  }

  function storedRowCount(userId: string): number {
    const raw = new DatabaseSync(dbPath);
    const { count } = raw.prepare('SELECT COUNT(*) AS count FROM ops WHERE user_id = ?').get(userId) as {
      count: number;
    };
    raw.close();
    return count;
  }

  function userIdOf(username: string): string {
    const raw = new DatabaseSync(dbPath);
    const { id } = raw.prepare('SELECT id FROM users WHERE username = ?').get(username) as { id: string };
    raw.close();
    return id;
  }

  /** A row whose stored size is `storedBytes` exactly: the value is padded until the encrypted row is that big. */
  function rowWithStoredBytes(label: string, storedBytes: number) {
    // Stored bytes are payload bytes + 16 (tag) + 12 (IV) for a payload of plaintext length; plaintext is the op JSON.
    const base = storedBytesOf(makeFieldOp('person', label, 'note', '').payload);
    const padding = storedBytes - base;
    if (padding < 0) throw new Error('row too small for the requested size');
    return makeFieldOp('person', label, 'note', 'a'.repeat(padding));
  }

  it('lets an account under the cap push a batch', async () => {
    const session = await setupAdmin(app);
    const small = makeFieldOp('person', 'p1', 'displayName', 'Ada');

    const response = await appendOps(app, session, [small]);

    expect(response.statusCode).toBe(200);
    expect(storedRowCount(userIdOf('alice'))).toBe(1);
  });

  it('refuses a push that crosses 16 MiB with account-too-large, and stores nothing from it', async () => {
    const session = await setupAdmin(app);
    const userId = userIdOf('alice');
    // Fill to exactly 16 MiB less one row of 1 KiB, so the next batch crosses the cap.
    const filler = makeFieldOp('person', 'filler', 'note', 'b'.repeat(200_000));
    const fillerStored = storedBytesOf(filler.payload);
    const count = Math.floor((CAP - 1024) / fillerStored);
    seedRows(userId, count, filler.payload);
    const before = storedRowCount(userId);
    const nearFull = rowWithStoredBytes('near', CAP - count * fillerStored - 8 * 1024);
    const crossing = rowWithStoredBytes('cross', 9 * 1024);

    const response = await appendOps(app, session, [nearFull, crossing]);

    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({ code: 'account-too-large' });
    expect(storedRowCount(userId)).toBe(before);
  });

  it('pins that an account already over 16 MiB can still pull every row, and is not blocked from pulling', async () => {
    const session = await setupAdmin(app);
    const userId = userIdOf('alice');
    // Seeded over the cap directly: the relay would refuse this growth, but it exists already (grandfathered).
    const filler = makeFieldOp('person', 'over', 'note', 'c'.repeat(300_000));
    const count = Math.ceil((CAP + 1024 * 1024) / storedBytesOf(filler.payload));
    seedRows(userId, count, filler.payload);
    const total = storedRowCount(userId);

    const seen: number[] = [];
    let since = 0;
    for (let guard = 0; guard < 2_000; guard += 1) {
      const page = (await pullOps(app, session, since)).json<{ ops: { seq: number }[]; more?: boolean }>();
      expect(page.ops.length).toBeGreaterThan(0);
      seen.push(...page.ops.map((op) => op.seq));
      const last = page.ops[page.ops.length - 1];
      if (page.more !== true || last === undefined) break;
      since = last.seq;
    }
    expect(seen).toHaveLength(total);
  }, 60_000);

  it('pins the grandfathering rule: an over-cap account can push a batch that adds no bytes, and is refused one that adds bytes', async () => {
    const session = await setupAdmin(app);
    const userId = userIdOf('alice');
    // Small enough to push back as a duplicate under the per-row push limit (#2091, step 3).
    const filler = makeFieldOp('person', 'over', 'note', 'c'.repeat(150_000));
    seedRows(userId, Math.ceil((CAP + 1024 * 1024) / storedBytesOf(filler.payload)), filler.payload);
    const before = storedRowCount(userId);

    // A retried duplicate of a row already stored adds no bytes, so it is not refused.
    const { hlc } = (await pullOps(app, session, 0)).json<{
      ops: { hlc: string; payload: string; deviceId: string; opVersion: number }[];
    }>().ops[0] as { hlc: string; payload: string; deviceId: string; opVersion: number };
    const duplicate = { hlc, deviceId: 'seed-device', opVersion: 1, payload: filler.payload };
    const retried = await appendOps(app, session, [duplicate]);
    expect(retried.statusCode).toBe(200);
    expect(storedRowCount(userId)).toBe(before);

    // A new row that adds bytes is refused.
    const grows = makeFieldOp('person', 'grows', 'note', 'd'.repeat(1000));
    const refused = await appendOps(app, session, [grows]);
    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toMatchObject({ code: 'account-too-large' });
    expect(storedRowCount(userId)).toBe(before);
  }, 60_000);

  it('leaves the row quota as it was: a batch over MAX_OPS_PER_USER is still refused quota-exceeded (409)', async () => {
    const session = await setupAdmin(app);
    const userId = userIdOf('alice');
    const raw = new DatabaseSync(dbPath);
    const insert = raw.prepare(
      'INSERT INTO ops (user_id, hlc, device_id, op_version, payload, key_version, iv, received_at) VALUES (?, ?, ?, 1, ?, 1, ?, ?)',
    );
    raw.exec('BEGIN');
    for (let i = 0; i < 200_000; i++) {
      insert.run(
        userId,
        `rowq-${String(i)}`,
        'seed-device',
        Buffer.from('x'),
        Buffer.from('y'),
        new Date().toISOString(),
      );
    }
    raw.exec('COMMIT');
    raw.close();

    const response = await appendOps(app, session, [makeOp()]);

    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({ code: 'quota-exceeded' });
  }, 60_000);
});

describe('multilingual convergence across pages (#2091)', () => {
  const PAGE_BYTES = 256 * 1024;

  interface PulledOp {
    seq: number;
    hlc: string;
    deviceId: string;
    payload: string;
  }
  interface Page {
    ops: PulledOp[];
    more?: boolean;
  }

  /** One script per row, so the set mixes CJK (3 bytes a character), Latin (1), emoji (4) and a blend of all three. */
  const SCRIPTS = [
    Array.from('占星術の手紙漢字星座'),
    Array.from('Astraya natal chart ñ é ü ø '),
    Array.from('✨🌙🪐😀🔭'),
    Array.from('占星 Astraya 🌙 ✨ 手紙 é '),
  ];

  /** Bytes of the op as the client sends it, which is what the push limit measures. */
  function wireBytes(op: ReturnType<typeof makeOp>): number {
    return Buffer.byteLength(JSON.stringify(op));
  }

  /** The largest note of `script` text whose encoded op is still at most `target` bytes (binary search over code points). */
  function noteAtMost(target: number, label: string, deviceId: string, script: readonly string[]) {
    const build = (codePoints: number) => {
      const text = Array.from({ length: codePoints }, (_, i) => script[i % script.length] ?? '').join('');
      return makeOp(0, {
        deviceId,
        payload: Buffer.from(
          JSON.stringify({ entity: 'person', entityId: label, field: 'note', value: `${label}:${text}` }),
        ).toString('base64'),
      });
    };
    let low = 0;
    let high = target;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (wireBytes(build(mid)) <= target) low = mid;
      else high = mid - 1;
    }
    return build(low);
  }

  /** Three devices, 24 rows: 16 within a few bytes of the 256 KiB row limit and 8 of about 100 KB, rotating through the scripts. */
  function buildRows() {
    const rows: ReturnType<typeof makeOp>[] = [];
    for (let i = 0; i < 24; i += 1) {
      const script = SCRIPTS[i % SCRIPTS.length] ?? [];
      const target = i % 3 === 2 ? 100_000 : MAX_ROW_BYTES - 8;
      rows.push(noteAtMost(target, `n${String(i)}`, `device-${String(i % 3)}`, script));
    }
    return rows;
  }

  /** Pushes one row per request (a near-limit row is a whole request), the way separate devices would, in `ops` order. */
  async function pushEach(session: string, ops: ReturnType<typeof makeOp>[]) {
    for (const op of ops) {
      const response = await appendOps(app, session, [op]);
      expect(response.statusCode).toBe(200);
    }
  }

  async function pullPage(session: string, since: number): Promise<{ page: Page; bytes: number }> {
    const response = await pullOps(app, session, since);
    expect(response.statusCode).toBe(200);
    return { page: response.json<Page>(), bytes: Buffer.byteLength(response.body) };
  }

  /** A reader that follows `more` until it is false, recording every page's encoded body size. */
  async function readFollowingMore(session: string) {
    const ops: PulledOp[] = [];
    const sizes: number[] = [];
    let since = 0;
    for (let guard = 0; guard < 200; guard += 1) {
      const { page, bytes } = await pullPage(session, since);
      sizes.push(bytes);
      ops.push(...page.ops);
      const last = page.ops[page.ops.length - 1];
      if (last === undefined || page.more !== true) return { ops, sizes };
      since = last.seq;
    }
    throw new Error('reader did not finish within 200 pages');
  }

  it('rows really are near the limit, under it, and cover every script', () => {
    const rows = buildRows();
    expect(rows).toHaveLength(24);
    const near = rows.filter((_, i) => i % 3 !== 2);
    for (const op of near) {
      expect(wireBytes(op)).toBeLessThanOrEqual(MAX_ROW_BYTES);
      expect(wireBytes(op)).toBeGreaterThan(MAX_ROW_BYTES - 16);
    }
    const text = rows.map((op) => Buffer.from(op.payload, 'base64').toString('utf8')).join('');
    expect(text).toMatch(/[一-鿿]/);
    expect(text).toMatch(/[A-Za-z]/);
    expect(text).toContain('🌙');
    expect(new Set(rows.map((op) => op.deviceId)).size).toBe(3);
    expect(rows.reduce((sum, op) => sum + wireBytes(op), 0)).toBeGreaterThan(4 * PAGE_BYTES);
  });

  it('a reader that follows `more` reaches exactly the full set over several pages, each at most 256 KiB', async () => {
    const session = await setupAdmin(app);
    const rows = buildRows();
    await pushEach(session, rows);

    const { ops, sizes } = await readFollowingMore(session);

    expect(sizes.length).toBeGreaterThan(8);
    for (const size of sizes) expect(size).toBeLessThanOrEqual(PAGE_BYTES);
    const hlcs = ops.map((op) => op.hlc);
    expect(new Set(hlcs).size).toBe(hlcs.length);
    expect(new Set(ops.map((op) => op.seq)).size).toBe(ops.length);
    expect([...hlcs].sort()).toEqual(rows.map((op) => op.hlc).sort());
    expect(ops.map((op) => op.payload)).toEqual(rows.map((op) => op.payload));
  });

  it('an old-style reader (ignores `more`, stops on fewer than 500 rows) converges over a bounded number of polls', async () => {
    const session = await setupAdmin(app);
    const rows = buildRows();
    const firstWave = rows.slice(0, 12);
    const secondWave = rows.slice(12);
    await pushEach(session, firstWave);

    // Each poll is one pull run: the old rule ends it after one page, since fewer than 500 rows come back.
    const seen: PulledOp[] = [];
    const sizes: number[] = [];
    let polls = 0;
    async function poll(): Promise<number> {
      polls += 1;
      const { page, bytes } = await pullPage(session, seen[seen.length - 1]?.seq ?? 0);
      sizes.push(bytes);
      seen.push(...page.ops);
      return page.ops.length;
    }

    // A few polls, then a second wave arrives while the reader is still catching up.
    await poll();
    await poll();
    await pushEach(session, secondWave);

    while ((await poll()) > 0) {
      expect(polls).toBeLessThanOrEqual(rows.length + 3);
    }

    const followed = await readFollowingMore(session);
    // Every page holds at least one row and the rows are never split, so the old reader needs at most one productive
    // poll per row, plus the final empty one that tells it nothing is left; and it needs exactly one per page the
    // `more`-following reader read.
    expect(polls).toBeLessThanOrEqual(rows.length + 1);
    expect(polls - 1).toBeGreaterThanOrEqual(followed.sizes.length);
    expect(polls - 1).toBeLessThanOrEqual(rows.length);
    for (const size of sizes) expect(size).toBeLessThanOrEqual(PAGE_BYTES);
    expect(seen.map((op) => op.hlc)).toEqual(followed.ops.map((op) => op.hlc));
    expect([...seen.map((op) => op.hlc)].sort()).toEqual(rows.map((op) => op.hlc).sort());
    expect(new Set(seen.map((op) => op.hlc)).size).toBe(rows.length);
  });

  it('no pull response over the whole run exceeds 256 KiB, at any cursor', async () => {
    const session = await setupAdmin(app);
    const rows = buildRows();
    await pushEach(session, rows);
    const all = await readFollowingMore(session);

    // Every row's seq as a cursor, including the start and the very end: no starting point yields an oversized body.
    const cursors = [0, ...all.ops.map((op) => op.seq)];
    let largest = 0;
    for (const since of cursors) {
      const { bytes } = await pullPage(session, since);
      largest = Math.max(largest, bytes);
      expect(bytes).toBeLessThanOrEqual(PAGE_BYTES);
    }
    expect(largest).toBeGreaterThan(PAGE_BYTES / 2);
  });
});
