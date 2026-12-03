/**
 * Server-side half of a purge (#308): a deny-list of already-erased entities, and the
 * real erasure of their already-stored rows the moment a purge marker itself lands.
 *
 * A deliberate, narrow exception to ADR 0002's "opaque relay" framing, in the same
 * category `deletion-impact.ts` and `corpus_overrides` already are: at push time
 * `server/ops/routes.ts` already holds each op's *plaintext* in hand, transiently, right
 * before encrypting it for storage, so detecting a purge marker there costs nothing
 * beyond a `JSON.parse` of bytes already in memory — no new decryption capability.
 * Erasing rows already written to disk, though, does need to decrypt at-rest ciphertext,
 * exactly as `deletion-impact.ts`'s preview already does.
 */

/**
 * @module purge
 * @purpose Server-side right-to-erasure support: records a permanent per-user deny-list of purged `(entity, entityId)` pairs and erases their already-stored op rows (and, for a person, their saved Tier 2 results) the moment a purge marker op lands.
 * @conventions Another deliberate, narrow exception to ADR 0002's opaque-relay rule, in the same category as `deletion-impact.ts`: push-time parsing of an op's plaintext body costs nothing extra, since `server/ops/routes.ts` already holds that plaintext transiently right before encrypting it, but erasing already-written rows does require decrypting at-rest ciphertext. The purge marker's own row is preserved (matched by its `hlc`) so a later pull still tells every device the entity is gone.
 * @exports OpBody, PurgeTarget, parseOpBody, isPurgeMarker, isEntityPurged, recordPurge, erasePurgedTargets, recordPurgeAndErase
 */
import type { Database } from '../db.ts';
import { decryptPayload } from './crypto.ts';

export interface OpBody {
  readonly entity: string;
  readonly entityId: string;
  readonly field: string;
  readonly value: unknown;
}

/**
 * Mirrors `src/store/fold.ts`'s `PURGED_FIELD`. Duplicated rather than imported — this
 * module reads the *shape* of an op's plaintext body, the one exception ADR 0002 makes
 * for this file, but it still has no business importing the client's domain module for
 * it, the same reasoning `server/corpus-overrides.ts` gives for duplicating its own
 * literal unions instead of importing `src/interpretation/schema.ts`.
 */
const PURGED_FIELD = 'purged';

/** Mirrors `src/store/fold.ts`'s `KNOWN_ENTITIES` entry for a person; duplicated for the same reason as `PURGED_FIELD`. */
const PERSON_ENTITY = 'person';

/** Parses an op's plaintext body just enough to check for a purge, nothing more. */
export function parseOpBody(plaintext: Buffer): OpBody | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(plaintext.toString('utf8'));
  } catch {
    return undefined;
  }
  if (typeof parsed !== 'object' || parsed === null) return undefined;
  const { entity, entityId, field, value } = parsed as Record<string, unknown>;
  if (typeof entity !== 'string' || entity === '') return undefined;
  if (typeof entityId !== 'string' || entityId === '') return undefined;
  if (typeof field !== 'string' || field === '') return undefined;
  return { entity, entityId, field, value };
}

export function isPurgeMarker(body: OpBody): boolean {
  return body.field === PURGED_FIELD && body.value === true;
}

export function isEntityPurged(db: Database, userId: string, entity: string, entityId: string): boolean {
  const row = db
    .prepare('SELECT 1 FROM purged_entities WHERE user_id = ? AND entity = ? AND entity_id = ?')
    .get(userId, entity, entityId);
  return row !== undefined;
}

interface PayloadRow {
  readonly seq: number;
  readonly hlc: string;
  readonly payload: Buffer;
  readonly iv: Buffer | null;
}

/** One purge to carry out: the entity and the `hlc` of the marker row that must survive its erasure. */
export interface PurgeTarget {
  readonly entity: string;
  readonly entityId: string;
  readonly markerHlc: string;
}

/** Records `(entity, entityId)` as permanently purged for this user; the deny-list half, with no log scan. */
export function recordPurge(db: Database, userId: string, entity: string, entityId: string, purgedAt: string): void {
  db.prepare(
    'INSERT INTO purged_entities (user_id, entity, entity_id, purged_at) VALUES (?, ?, ?, ?) ' +
      'ON CONFLICT (user_id, entity, entity_id) DO NOTHING',
  ).run(userId, entity, entityId, purgedAt);
}

/**
 * Erases every already-stored row naming any of `targets`, in one decrypting pass over the
 * user's log (#2094), except each target's own purge marker row (matched by `hlc`), which must
 * survive so a future pull still tells every device "this is gone".
 *
 * Same result as erasing the targets one after another: when one entity is named twice, only
 * the *last* marker's row survives (the later erasure used to delete the earlier marker's row).
 *
 * Not `SCAN_LIMIT`-bounded like `deletion-impact.ts`'s preview: that scan is a best-effort
 * estimate shown to a human, but this one has to be complete or a stale row could survive
 * and resurrect on a later pull. `MAX_OPS_PER_USER` (`server/ops/routes.ts`) already bounds
 * one user's table to a size this can afford to scan in full.
 */
export function erasePurgedTargets(db: Database, userId: string, targets: readonly PurgeTarget[], key: Buffer): void {
  if (targets.length === 0) return;

  // entity -> entityId -> surviving marker hlc (the last one given wins, as in sequential erasure).
  const survivors = new Map<string, Map<string, string>>();
  for (const target of targets) {
    let byId = survivors.get(target.entity);
    if (!byId) {
      byId = new Map();
      survivors.set(target.entity, byId);
    }
    byId.set(target.entityId, target.markerHlc);
  }

  const rows = db
    .prepare('SELECT seq, hlc, payload, iv FROM ops WHERE user_id = ?')
    .all(userId) as unknown as PayloadRow[];
  const del = db.prepare('DELETE FROM ops WHERE seq = ?');
  for (const row of rows) {
    if (!row.iv) continue;
    let body: OpBody | undefined;
    try {
      body = parseOpBody(decryptPayload(row.payload, row.iv, key));
    } catch {
      continue;
    }
    if (body === undefined) continue;
    const survivingHlc = survivors.get(body.entity)?.get(body.entityId);
    if (survivingHlc === undefined || row.hlc === survivingHlc) continue;
    del.run(row.seq);
  }

  // A purged person's saved AI interpretations go with them (#768): same transaction as the
  // op-log erasure above. Scoped by `user_id`, so another user's results are untouched.
  for (const [entity, byId] of survivors) {
    if (entity !== PERSON_ENTITY) continue;
    for (const entityId of byId.keys()) {
      db.prepare('DELETE FROM interpretation_results WHERE user_id = ? AND person_id = ?').run(userId, entityId);
      // A purged *partner* only loses the link (#1852): the reading stays and shows the "no longer in your list" line.
      db.prepare(
        'UPDATE interpretation_results SET partner_person_id = NULL WHERE user_id = ? AND partner_person_id = ?',
      ).run(userId, entityId);
    }
  }
}

/** Records one purge and erases it at once: `recordPurge` then `erasePurgedTargets` for a single target. */
export function recordPurgeAndErase(
  db: Database,
  userId: string,
  entity: string,
  entityId: string,
  purgedAt: string,
  markerHlc: string,
  key: Buffer,
): void {
  recordPurge(db, userId, entity, entityId, purgedAt);
  erasePurgedTargets(db, userId, [{ entity, entityId, markerHlc }], key);
}
