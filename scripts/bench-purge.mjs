#!/usr/bin/env node
/**
 * Benchmark for permanent erasure of one person with notes on a large account log (#2094). Not a test and not part of
 * `npm run check`: run it by hand with `npm run bench:purge [-- --rows 50000 --runs 3]`.
 *
 * Each run builds a fresh SQLite log through the real server store (`server/db.ts`) and the real at-rest encryption
 * (`server/ops/crypto.ts`), then times one erasure exactly as the push route does it: the deny-list rows and one
 * `erasePurgedTargets` pass for the person's three purge markers (person, birthNote, consultationNote; see
 * `entitiesPurgedWith` in src/store/notes.ts), inside one transaction. It counts the AES-GCM decryptions the pass really
 * performs (by wrapping `createDecipheriv`) and the rows it removes, and checks the removed set against the expected one.
 * The last line printed is `BENCH_PURGE {json}` so a number can be recorded.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import crypto from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { openDatabase } from '../server/db.ts';
import { CURRENT_KEY_VERSION, encryptPayload } from '../server/ops/crypto.ts';
import { erasePurgedTargets, recordPurge } from '../server/ops/purge.ts';

const AT = '2026-12-04T00:00:00.000Z';
const TARGET_PERSON = 'person-target';

/** Counts every decipher the server creates during one timed pass, so "rows decrypted" is measured and not estimated. */
let decryptions = 0;
const realCreateDecipheriv = crypto.createDecipheriv;
function countDecryptions() {
  decryptions = 0;
  crypto.createDecipheriv = (...args) => {
    decryptions += 1;
    return realCreateDecipheriv(...args);
  };
  syncBuiltinESMExports();
}
function stopCountingDecryptions() {
  crypto.createDecipheriv = realCreateDecipheriv;
  syncBuiltinESMExports();
}

const padHlc = (n) => String(n).padStart(12, '0');

/**
 * Builds the op rows (plaintext bodies) of one account: `rows` in total, of which `targetRows` belong to the target
 * person (its own fields, Birth Record note revisions and Consultation notes, markers excluded) and the rest to
 * `otherPeople` other people, their notes and charts. Pure and deterministic; `seedLog` encrypts and stores them.
 */
export function planLog(rows, targetRows = 600, otherPeople = 400) {
  if (rows < targetRows + 10) throw new RangeError('rows must exceed the target person rows');
  const plan = [];
  const text = 'A consultation note about the client. '.repeat(12);
  const push = (entity, entityId, field, value, mine) => plan.push({ entity, entityId, field, value, mine });
  for (let i = 0; i < targetRows; i += 1) {
    const kind = i % 6;
    if (kind < 2) push('person', TARGET_PERSON, `field${String(i)}`, `value ${String(i)}`, true);
    else if (kind < 4) push('birthNote', TARGET_PERSON, `rev-${String(i)}`, { text }, true);
    else push('consultationNote', TARGET_PERSON, `note-${String(i)}`, { text }, true);
  }
  for (let i = targetRows; i < rows; i += 1) {
    const owner = `person-${String(i % otherPeople)}`;
    const kind = i % 4;
    if (kind === 0) push('person', owner, `field${String(i)}`, `value ${String(i)}`, false);
    else if (kind === 1) push('birthNote', owner, `rev-${String(i)}`, { text }, false);
    else if (kind === 2) push('consultationNote', owner, `note-${String(i)}`, { text }, false);
    else push('chart', `chart-${String(i % 900)}`, `field${String(i)}`, `value ${String(i)}`, false);
  }
  // Interleave deterministically so the target's rows are spread through the log, as in real use.
  const spread = [...plan.slice(targetRows)];
  const mine = plan.slice(0, targetRows);
  const stride = Math.floor(spread.length / targetRows);
  mine.forEach((row, i) => spread.splice(i * (stride + 1), 0, row));
  return spread;
}

/** Inserts the planned rows, encrypted for real, then the three purge markers; returns the markers as purge targets. */
export function seedLog(db, userId, key, plan) {
  const insert = db.prepare(
    'INSERT INTO ops (user_id, hlc, device_id, op_version, payload, key_version, iv, received_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  );
  let n = 0;
  const store = ({ entity, entityId, field, value }) => {
    n += 1;
    const hlc = padHlc(n);
    const { ciphertext, iv } = encryptPayload(Buffer.from(JSON.stringify({ entity, entityId, field, value })), key);
    insert.run(userId, hlc, 'device-1', 1, ciphertext, CURRENT_KEY_VERSION, iv, AT);
    return hlc;
  };
  db.exec('BEGIN');
  for (const row of plan) store(row);
  const targets = ['person', 'birthNote', 'consultationNote'].map((entity) => ({
    entity,
    entityId: TARGET_PERSON,
    markerHlc: store({ entity, entityId: TARGET_PERSON, field: 'purged', value: true }),
  }));
  db.exec('COMMIT');
  return targets;
}

/** One measured run. Returns the figures; throws if the removed rows are not exactly the expected set. */
export function runOnce(rows, targetRows) {
  const dir = mkdtempSync(join(tmpdir(), 'bench-purge-'));
  const db = openDatabase(join(dir, 'bench.sqlite'));
  try {
    const key = randomBytes(32);
    const userId = randomUUID();
    db.prepare("INSERT INTO users (id, username, password_hash, role, created_at) VALUES (?, ?, ?, 'user', ?)").run(
      userId,
      'bench',
      'irrelevant-hash',
      AT,
    );
    const plan = planLog(rows, targetRows);
    const targets = seedLog(db, userId, key, plan);
    const before = db.prepare('SELECT COUNT(*) AS n FROM ops WHERE user_id = ?').get(userId).n;

    countDecryptions();
    const started = performance.now();
    try {
      db.exec('BEGIN IMMEDIATE');
      for (const target of targets) recordPurge(db, userId, target.entity, target.entityId, AT);
      erasePurgedTargets(db, userId, targets, key);
      db.exec('COMMIT');
    } finally {
      stopCountingDecryptions();
    }
    const ms = performance.now() - started;
    const decrypted = decryptions;

    const after = db.prepare('SELECT COUNT(*) AS n FROM ops WHERE user_id = ?').get(userId).n;
    const expectedRemoved = plan.filter((row) => row.mine).length;
    const survivors = db
      .prepare('SELECT hlc FROM ops WHERE user_id = ?')
      .all(userId)
      .map((row) => row.hlc);
    const markerHlcs = new Set(targets.map((t) => t.markerHlc));
    const expectedSurvivors = before - expectedRemoved;
    const ok =
      before - after === expectedRemoved &&
      after === expectedSurvivors &&
      targets.every((t) => survivors.includes(t.markerHlc)) &&
      markerHlcs.size === 3;
    if (!ok) throw new Error(`removed ${String(before - after)} rows, expected ${String(expectedRemoved)}`);
    return { ms, decrypted, removed: before - after, before, after, expectedRemoved };
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? fallback : Number(process.argv[i + 1]);
}

function main() {
  const rows = arg('rows', 50_000);
  const runs = arg('runs', 3);
  const targetRows = arg('target-rows', 600);
  const results = [];
  for (let i = 0; i < runs; i += 1) {
    const r = runOnce(rows, targetRows);
    results.push(r);
    console.log(
      `run ${String(i + 1)}: ${r.ms.toFixed(1)} ms, decrypted ${String(r.decrypted)}, removed ${String(r.removed)} of ${String(r.before)}`,
    );
  }
  const sorted = results.map((r) => r.ms).sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  const first = results[0];
  const summary = {
    rows: first.before,
    targetPersonRows: first.expectedRemoved,
    runs,
    medianMs: Math.round(median * 10) / 10,
    minMs: Math.round(sorted[0] * 10) / 10,
    maxMs: Math.round(sorted[sorted.length - 1] * 10) / 10,
    decrypted: first.decrypted,
    removed: first.removed,
    loadAvg: loadavg().map((n) => Math.round(n * 100) / 100),
    node: process.version,
  };
  console.log(`BENCH_PURGE ${JSON.stringify(summary)}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
