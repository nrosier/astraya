/**
 * Erasing several purge targets in one pass over the account log (#2094) leaves exactly the
 * rows, deny-list and saved results that erasing them one target at a time did. The reference
 * below is the previous per-target algorithm, kept verbatim as the oracle.
 */
import { describe, expect, it } from 'vitest';
import { randomBytes, randomUUID } from 'node:crypto';
import { openDatabase, type Database } from '../server/db.ts';
import { decryptPayload, encryptPayload, CURRENT_KEY_VERSION } from '../server/ops/crypto.ts';
import { saveInterpretationResult } from '../server/interpretation/results.ts';
import { erasePurgedTargets, parseOpBody, recordPurge, type PurgeTarget } from '../server/ops/purge.ts';

const KEY = randomBytes(32);
const AT = '2026-12-03T00:00:00.000Z';

interface Seed {
  readonly hlc: string;
  readonly entity: string;
  readonly entityId: string;
  readonly field: string;
  readonly value: unknown;
}

function makeUser(db: Database, username: string): string {
  const id = randomUUID();
  db.prepare("INSERT INTO users (id, username, password_hash, role, created_at) VALUES (?, ?, ?, 'user', ?)").run(
    id,
    username,
    'irrelevant-hash',
    AT,
  );
  return id;
}

function seedOps(db: Database, userId: string, seeds: readonly Seed[]): void {
  const insert = db.prepare(
    'INSERT INTO ops (user_id, hlc, device_id, op_version, payload, key_version, iv, received_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  );
  for (const s of seeds) {
    const { entity, entityId, field, value } = s;
    const { ciphertext, iv } = encryptPayload(Buffer.from(JSON.stringify({ entity, entityId, field, value })), KEY);
    insert.run(userId, s.hlc, 'device-1', 1, ciphertext, CURRENT_KEY_VERSION, iv, AT);
  }
}

/** The pre-#2094 algorithm: record, then scan and decrypt the whole log, once per target. */
function erasePerTarget(db: Database, userId: string, target: PurgeTarget): void {
  recordPurge(db, userId, target.entity, target.entityId, AT);
  const rows = db.prepare('SELECT seq, hlc, payload, iv FROM ops WHERE user_id = ?').all(userId) as unknown as {
    seq: number;
    hlc: string;
    payload: Buffer;
    iv: Buffer | null;
  }[];
  for (const row of rows) {
    if (row.hlc === target.markerHlc || !row.iv) continue;
    const body = parseOpBody(decryptPayload(row.payload, row.iv, KEY));
    if (body?.entity === target.entity && body.entityId === target.entityId) {
      db.prepare('DELETE FROM ops WHERE seq = ?').run(row.seq);
    }
  }
  if (target.entity === 'person') {
    db.prepare('DELETE FROM interpretation_results WHERE user_id = ? AND person_id = ?').run(userId, target.entityId);
    db.prepare(
      'UPDATE interpretation_results SET partner_person_id = NULL WHERE user_id = ? AND partner_person_id = ?',
    ).run(userId, target.entityId);
  }
}

function seedResult(db: Database, userId: string, personId: string, partnerPersonId?: string): void {
  saveInterpretationResult(
    db,
    {
      userId,
      mode: 'grounded',
      locale: 'en',
      sections: [{ heading: 'Overview', body: 'Text.' }],
      personId,
      ...(partnerPersonId === undefined ? {} : { partnerPersonId }),
    },
    KEY,
  );
}

function snapshot(db: Database, userId: string): unknown {
  const ops = (
    db.prepare('SELECT seq, hlc, payload, iv FROM ops WHERE user_id = ? ORDER BY seq').all(userId) as unknown as {
      seq: number;
      hlc: string;
      payload: Buffer;
      iv: Buffer;
    }[]
  ).map((row) => ({ seq: row.seq, hlc: row.hlc, body: decryptPayload(row.payload, row.iv, KEY).toString('utf8') }));
  const purged = db
    .prepare('SELECT entity, entity_id, purged_at FROM purged_entities WHERE user_id = ? ORDER BY entity, entity_id')
    .all(userId);
  const results = db
    .prepare(
      'SELECT person_id, partner_person_id FROM interpretation_results WHERE user_id = ? ORDER BY person_id, partner_person_id',
    )
    .all(userId);
  return { ops, purged, results };
}

const LOG: readonly Seed[] = [
  { hlc: 'h01', entity: 'person', entityId: 'p-a', field: 'name', value: 'A' },
  { hlc: 'h02', entity: 'person', entityId: 'p-b', field: 'name', value: 'B' },
  { hlc: 'h03', entity: 'note', entityId: 'n-1', field: 'text', value: 'about A' },
  { hlc: 'h04', entity: 'person', entityId: 'p-a', field: 'birth', value: '1990' },
  { hlc: 'h05', entity: 'chart', entityId: 'c-1', field: 'title', value: 'kept' },
  { hlc: 'h06', entity: 'person', entityId: 'p-c', field: 'name', value: 'C' },
  { hlc: 'h10', entity: 'person', entityId: 'p-c', field: 'note', value: 'later edit' },
];

function markerSeed(target: PurgeTarget): Seed {
  return { hlc: target.markerHlc, entity: target.entity, entityId: target.entityId, field: 'purged', value: true };
}

function run(targets: readonly PurgeTarget[], mode: 'per-target' | 'one-pass'): unknown {
  const db = openDatabase(':memory:');
  const userId = makeUser(db, 'alice');
  const other = makeUser(db, 'bob');
  seedOps(db, userId, LOG);
  seedOps(db, other, [{ hlc: 'h01', entity: 'person', entityId: 'p-a', field: 'name', value: 'bob’s A' }]);
  seedResult(db, userId, 'p-a');
  seedResult(db, userId, 'p-b', 'p-a');
  seedResult(db, userId, 'p-c', 'p-b');
  seedResult(db, userId, 'p-d', 'p-c');
  seedResult(db, other, 'p-a', 'p-a');
  if (mode === 'per-target') {
    // As the route used to: each marker row lands, then its own full erasure runs.
    for (const target of targets) {
      seedOps(db, userId, [markerSeed(target)]);
      erasePerTarget(db, userId, target);
    }
  } else {
    seedOps(db, userId, targets.map(markerSeed));
    for (const target of targets) recordPurge(db, userId, target.entity, target.entityId, AT);
    erasePurgedTargets(db, userId, targets, KEY);
  }
  const result = { alice: snapshot(db, userId), bob: snapshot(db, other) };
  db.close();
  return result;
}

describe('one pass over the log erases every target (#2094)', () => {
  it('leaves the same rows, deny-list and results as erasing target by target, for several targets', () => {
    const targets: PurgeTarget[] = [
      { entity: 'note', entityId: 'n-1', markerHlc: 'h07' },
      { entity: 'person', entityId: 'p-a', markerHlc: 'h08' },
      { entity: 'person', entityId: 'p-b', markerHlc: 'h09' },
    ];
    const expected = run(targets, 'per-target');
    expect(run(targets, 'one-pass')).toEqual(expected);
    // Sanity: the oracle really erased something and kept the markers.
    expect(JSON.stringify(expected)).toContain('h08');
    expect(JSON.stringify(expected)).not.toContain('about A');
  });

  it('keeps only the last marker row when the same entity is purged twice in one batch', () => {
    const targets: PurgeTarget[] = [
      { entity: 'person', entityId: 'p-a', markerHlc: 'h08' },
      { entity: 'person', entityId: 'p-c', markerHlc: 'h12' },
      { entity: 'person', entityId: 'p-a', markerHlc: 'h11' },
    ];
    expect(run(targets, 'one-pass')).toEqual(run(targets, 'per-target'));
  });

  it('is a no-op for an empty target list', () => {
    expect(run([], 'one-pass')).toEqual(run([], 'per-target'));
  });
});
