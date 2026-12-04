/**
 * The operation-relay endpoints (#102): append and pull against the opaque
 * `ops` log. The server never interprets a payload's contents (ADR 0002) — it
 * only assigns each one a sequence number, encrypts it at rest (#92), and scopes
 * every row to the authenticated user (#80).
 */

/**
 * @module routes
 * @purpose The op-log sync relay's HTTP surface (#102): append (`POST /api/ops`) and pull (`GET /api/ops`) against the opaque, per-user `ops` log.
 * @conventions A pull page ends at 500 rows or 256 KiB of encoded body, whichever hits first, always holds at least one row, and sets `more: true` when rows remain (#2091); a push batch with any row over 256 KiB of encoded JSON is refused whole with code `row-too-large` and writes nothing (#2091); a push that leaves the account's stored bytes over 16 MiB and grew them is refused whole (409, code `account-too-large`) and writes nothing, so an account already over the cap can still pull and can push only batches that do not grow it (#2091). Every op is scoped to `requireUser`'s authenticated user; both routes require an `X-Astraya-Account` header naming the account the client means to sync and refuse a request without it (400, code `account-required`) or naming anyone else (403, code `account-mismatch`) before reading or writing a row, so a request that outlives an account switch in the same browser cannot reach the new account's log (#1378); the relay never interprets payload contents except for the narrow, documented purge-marker check (`purge.ts`) performed on plaintext it already holds transiently before encrypting; an op whose HLC is too far ahead of server time is quarantined rather than stored, and a batch push is transactional so a mid-batch failure leaves no partial write; the relay is disabled outright (503) rather than storing unencrypted rows when `ASTRAYA_ENCRYPTION_KEY` is unset.
 * @exports registerOpsRoutes
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Database } from '../db.ts';
import { requireUser, type User } from '../auth/identity.ts';
import { decodeHlc, isHlc } from '../../src/store/hlc.ts';
import { CURRENT_KEY_VERSION, decryptPayload, encryptPayload, loadEncryptionKey } from './crypto.ts';
import {
  erasePurgedTargets,
  isEntityPurged,
  isPurgeMarker,
  parseOpBody,
  recordPurge,
  type PurgeTarget,
} from './purge.ts';
import { BODY_REQUIRED_ERROR, bodyObject } from '../request-body.ts';

/** An HLC this far ahead of the server's own clock is quarantined (#105, #312). */
const MAX_CLOCK_SKEW_MS = 24 * 60 * 60 * 1000;
/** Within the reject bound but still this far ahead: accepted, but logged, so a persistent offender is diagnosable. */
const SKEW_WARN_THRESHOLD_MS = 5 * 60 * 1000;

/** Bounds on a single request, so one client can't hand the server an unbounded array or an unbounded result set. */
const MAX_BATCH_SIZE = 500;
const MAX_PAGE_SIZE = 500;
/**
 * Byte budget for one pull page's encoded JSON body (#2091, owner decision Q1: 256 KiB, the same figure as the push
 * cap). A page ends at whichever of this and `MAX_PAGE_SIZE` hits first, never splits a row, and always holds at
 * least one row so a single oversized row cannot stall a client for good.
 */
const MAX_PAGE_BYTES = 256 * 1024;
/** The body's fixed framing around the rows, counted at its widest: `{"ops":[` + `],"more":true}`. */
const PAGE_FRAMING_BYTES = Buffer.byteLength('{"ops":[],"more":true}');

/**
 * What a pull row adds to the pushed row it came from: `seq` and `receivedAt` (the timestamp is a fixed 24 characters,
 * the seq at most 16 digits), with the comma that separates it from its neighbour. Measured on a row as
 * `GET /api/ops` returns it; 63 bytes is the widest case.
 */
const PULL_ROW_EXTRA_BYTES = 63;
/**
 * Byte budget for one pushed row's encoded JSON (#2091, owner decision: measure the push limit on the pull row shape).
 * It is `MAX_PAGE_BYTES` less the page framing and the pull-row extras, so any row accepted on push fits a pull page
 * under 256 KiB on its own, and a pull page is never over budget because of one row. The same figure as the client's
 * `PUSH_BATCH_MAX_BYTES` (`src/sync/engine.ts`), which a test pins equal. The measure is the op as it is sent,
 * `JSON.stringify` of the row, so the client and the server count the same bytes. A batch with any row over this
 * limit is refused whole with code `row-too-large` and nothing in it is stored.
 */
export const MAX_ROW_BYTES = MAX_PAGE_BYTES - PAGE_FRAMING_BYTES - PULL_ROW_EXTRA_BYTES;

/**
 * Row-count cap on one account's whole op log (#322). Generous for this app's
 * actual per-person/per-chart field-write volume — retention (deleting old
 * ops) is out of scope, since the op log is the only copy of history for
 * local-first sync.
 */
const MAX_OPS_PER_USER = 200_000;

/**
 * Byte cap on one account's stored op log (#2091, owner decision: 16 MiB). The measure is the stored row, the
 * encrypted payload (with its GCM tag) plus its IV, summed live over the account's rows (`accountBytes`), so there is
 * no counter to drift and no migration. Grandfathering (owner decision Q4): an account already over the cap is not
 * blocked; it can always pull, and it can push any batch that does not grow its stored total. Every other push that
 * would leave the account over the cap is refused whole (409, code `account-too-large`) and stores nothing.
 */
export const MAX_ACCOUNT_BYTES = 16 * 1024 * 1024;

/** The account's stored op-log size in bytes: ciphertext (tag included) plus IV, the figure `MAX_ACCOUNT_BYTES` caps. */
function accountBytes(db: Database, userId: string): number {
  const { total } = db
    .prepare('SELECT COALESCE(SUM(length(payload) + COALESCE(length(iv), 0)), 0) AS total FROM ops WHERE user_id = ?')
    .get(userId) as { total: number };
  return total;
}

/** Base64's own alphabet/padding, not a decode-and-hope: a malformed payload is rejected here as the 400 it is, rather than aborting the whole insert batch later (#320). */
const BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=|[A-Za-z0-9+/]{4})?$/;

function isValidBase64(value: string): boolean {
  return BASE64_PATTERN.test(value);
}

interface OpInput {
  readonly hlc: string;
  readonly deviceId: string;
  readonly opVersion: number;
  readonly payload: string;
}

interface AppendBody {
  readonly ops?: unknown;
}

interface OpRow {
  readonly seq: number;
  readonly hlc: string;
  readonly device_id: string;
  readonly op_version: number;
  readonly payload: Buffer;
  readonly iv: Buffer | null;
  readonly received_at: string;
}

function isValidOpInput(value: unknown): value is OpInput {
  if (typeof value !== 'object' || value === null) return false;
  const op = value as Record<string, unknown>;
  return (
    isHlc(op.hlc) &&
    typeof op.deviceId === 'string' &&
    op.deviceId !== '' &&
    typeof op.opVersion === 'number' &&
    Number.isInteger(op.opVersion) &&
    typeof op.payload === 'string' &&
    isValidBase64(op.payload)
  );
}

/**
 * The header a sync client names its expected account in (#1378); mirrors `ACCOUNT_HEADER` in `src/sync/engine.ts`.
 * Fastify lower-cases incoming header names.
 */
const ACCOUNT_HEADER = 'x-astraya-account';

/**
 * Refuses a request that is not bound to the authenticated user (#1378). The session cookie says who is signed in
 * now; the header says who the client was syncing for when it built the request. They differ when a sync request
 * outlives a sign-out and sign-in as someone else in the same browser, and storing or serving rows then would mix
 * the two accounts. Returns the reply to send, or `undefined` when the request may go ahead.
 */
function accountBindingError(request: FastifyRequest, user: User): { status: 400 | 403; body: object } | undefined {
  const expected = request.headers[ACCOUNT_HEADER];
  if (typeof expected !== 'string' || expected === '') {
    return {
      status: 400,
      body: { error: 'Sync requests must name the account they are for.', code: 'account-required' },
    };
  }
  if (expected !== user.id) {
    return {
      status: 403,
      body: { error: 'This session belongs to a different account.', code: 'account-mismatch' },
    };
  }
  return undefined;
}

/** `requireUser` is a preHandler on both routes below, so by the time a handler body runs this cannot be unset. */
function authenticatedUser(request: FastifyRequest): User {
  if (!request.user) throw new Error('requireUser preHandler did not run before this handler.');
  return request.user;
}

export function registerOpsRoutes(app: FastifyInstance, db: Database): void {
  const configuredKey = loadEncryptionKey();
  if (configuredKey) {
    app.log.info('ASTRAYA_ENCRYPTION_KEY is set: the sync relay is enabled.');
  } else {
    app.log.warn(
      'ASTRAYA_ENCRYPTION_KEY is not set: the sync relay is disabled. Local accounts and everything else on this server work as normal.',
    );
  }

  app.post<{ Body: AppendBody }>(
    '/api/ops',
    { preHandler: requireUser(db), config: { rateLimit: { max: 120, timeWindow: '1 minute' } } },
    async (request, reply) => {
      // Never a silent no-op: a disabled relay says so, rather than accepting a
      // write it would have to leave unencrypted.
      const key = configuredKey;
      if (!key)
        return reply.code(503).send({ code: 'sync-not-configured', error: 'Sync is not configured on this server.' });
      const user = authenticatedUser(request);
      const bindingError = accountBindingError(request, user);
      if (bindingError) return reply.code(bindingError.status).send(bindingError.body);

      const body = bodyObject(request.body);
      if (!body) return reply.code(400).send({ code: 'body-required', error: BODY_REQUIRED_ERROR });
      const { ops } = body;
      if (!Array.isArray(ops) || ops.length === 0) {
        return reply.code(400).send({ code: 'invalid-request', error: 'ops must be a non-empty array' });
      }
      if (ops.length > MAX_BATCH_SIZE) {
        return reply.code(400).send({ code: 'batch-too-large', error: `ops batch too large (max ${MAX_BATCH_SIZE})` });
      }
      if (!ops.every(isValidOpInput)) {
        return reply
          .code(400)
          .send({ code: 'invalid-request', error: 'Each op needs hlc, deviceId, opVersion and payload' });
      }
      // Refused before any write, like the checks above: a row over the per-row budget (#2091) fails the whole batch,
      // so the batch stays transactional and the client resends the other rows without it.
      // `hlcs` names the refused rows (additive), so a client can set exactly those aside and resend the rest.
      const oversized = ops.filter((op) => Buffer.byteLength(JSON.stringify(op)) > MAX_ROW_BYTES).map((op) => op.hlc);
      if (oversized.length > 0) {
        return reply.code(400).send({
          code: 'row-too-large',
          error: `An op is larger than the ${String(MAX_ROW_BYTES)}-byte row limit.`,
          hlcs: oversized,
        });
      }

      // An op this far ahead of the server's own clock is never stored — the client's clock
      // was wrong when it wrote the op, and retrying will not change that op's timestamp.
      // Unlike the checks above, this is not a client bug: the rest of the batch is still
      // good, so only the skewed ops are set aside (#105, #312) rather than failing the
      // whole request — the client is expected to quarantine exactly the HLCs named in
      // `skipped` and keep pushing everything else.
      const now = Date.now();
      const skipped: string[] = [];
      const accepted = ops.filter((op) => {
        if (decodeHlc(op.hlc).millis - now > MAX_CLOCK_SKEW_MS) {
          skipped.push(op.hlc);
          return false;
        }
        return true;
      });
      if (skipped.length > 0) {
        app.log.warn(
          `Rejected ${String(skipped.length)} op(s) more than ${String(MAX_CLOCK_SKEW_MS)}ms ahead of server time.`,
        );
      }

      const { count: existingCount } = db
        .prepare('SELECT COUNT(*) AS count FROM ops WHERE user_id = ?')
        .get(user.id) as {
        count: number;
      };
      if (existingCount + accepted.length > MAX_OPS_PER_USER) {
        return reply
          .code(409)
          .send({ code: 'quota-exceeded', error: `Storage quota exceeded (${String(MAX_OPS_PER_USER)} ops).` });
      }

      const insert = db.prepare(
        'INSERT INTO ops (user_id, hlc, device_id, op_version, payload, key_version, iv, received_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      );
      const findExisting = db.prepare('SELECT seq FROM ops WHERE user_id = ? AND hlc = ?');
      const receivedAt = new Date(now).toISOString();

      // Transactional (#320/#337): a mid-batch throw (a bad payload slipping past
      // validation, an unexpected constraint failure) must leave no partial batch
      // committed — every op in this request is stored, or none are.
      //
      // A sequential loop, not `accepted.map(...)`: a purge marker (#308) has to take
      // effect — via `recordPurgeAndErase` — before a later op in the *same* batch for
      // the same entity is checked against the deny-list, and a plain `.map` gives no
      // place to run that side effect between iterations.
      db.exec('BEGIN');
      const seqs: number[] = [];
      const purgeTargets: PurgeTarget[] = [];
      let overByteQuota = false;
      try {
        // Measured inside the transaction, before and after the batch, so the check counts exactly the bytes this
        // batch stores, net of retried duplicates (stored nothing) and of rows its purge markers erased (#2091).
        const bytesBefore = accountBytes(db, user.id);
        for (const op of accepted) {
          const aheadByMs = decodeHlc(op.hlc).millis - now;
          if (aheadByMs > SKEW_WARN_THRESHOLD_MS) {
            app.log.warn(`Accepted op from device ${op.deviceId} with clock ${aheadByMs}ms ahead of server time.`);
          }

          const plaintext = Buffer.from(op.payload, 'base64');
          // Parsed, not decrypted — the server already holds this plaintext transiently
          // (it is about to encrypt it below), so reading `entity`/`entityId`/`field`/
          // `value` here needs no new capability, only this narrow, documented exception
          // to "the relay never interprets a payload" (see `server/ops/purge.ts`).
          const body = parseOpBody(plaintext);
          const marker = body !== undefined && isPurgeMarker(body);

          if (body !== undefined && !marker && isEntityPurged(db, user.id, body.entity, body.entityId)) {
            // A stale edit for an entity this user already purged elsewhere: refused
            // rather than stored, and reported the same way a clock-skewed op already is
            // — the client quarantines any hlc named in `skipped` and never retries it
            // (`src/sync/engine.ts`), which is exactly right here too.
            skipped.push(op.hlc);
            continue;
          }

          const { ciphertext, iv } = encryptPayload(plaintext, key);
          let seq: number;
          try {
            const result = insert.run(
              user.id,
              op.hlc,
              op.deviceId,
              op.opVersion,
              ciphertext,
              CURRENT_KEY_VERSION,
              iv,
              receivedAt,
            );
            seq = Number(result.lastInsertRowid);
          } catch {
            // ops_user_hlc is UNIQUE: this (user, hlc) pair was already stored, so a
            // retried push is a no-op — hand back the seq it already has, rather than
            // failing the whole batch over a client that retried after a dropped reply.
            const existing = findExisting.get(user.id, op.hlc) as { seq: number } | undefined;
            if (!existing) throw new Error(`Insert of hlc=${op.hlc} failed for a reason other than a duplicate.`);
            seq = existing.seq;
          }
          seqs.push(seq);

          // Deny-listed immediately so the check above refuses later ops for this entity in
          // the loop; the rows already stored are erased once, after the loop (#2094).
          if (marker) {
            recordPurge(db, user.id, body.entity, body.entityId, receivedAt);
            purgeTargets.push({ entity: body.entity, entityId: body.entityId, markerHlc: op.hlc });
          }
        }
        // One decrypting pass over the log for every purge marker in the batch, still inside
        // the transaction: an earlier op in this batch for a purged entity is gone by the
        // time this request returns, and a failure rolls the markers back with it.
        erasePurgedTargets(db, user.id, purgeTargets, key);
        // Refused when the batch leaves the account over the cap and grew it. Within the cap before, that is any
        // batch that crosses it; already over the cap (grandfathered, owner Q4), only a batch that adds bytes.
        const bytesAfter = accountBytes(db, user.id);
        overByteQuota = bytesAfter > MAX_ACCOUNT_BYTES && bytesAfter > bytesBefore;
        db.exec(overByteQuota ? 'ROLLBACK' : 'COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      if (overByteQuota) {
        // 409, like the row quota above: the client already treats a 409 as a full account (`src/sync/engine.ts`).
        return reply.code(409).send({
          code: 'account-too-large',
          error: `Storage quota exceeded (${String(MAX_ACCOUNT_BYTES)} bytes).`,
        });
      }

      return reply.send({ seqs, skipped });
    },
  );

  app.get<{ Querystring: { since?: string } }>(
    '/api/ops',
    { preHandler: requireUser(db), config: { rateLimit: { max: 120, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const key = configuredKey;
      if (!key)
        return reply.code(503).send({ code: 'sync-not-configured', error: 'Sync is not configured on this server.' });
      const user = authenticatedUser(request);
      const bindingError = accountBindingError(request, user);
      if (bindingError) return reply.code(bindingError.status).send(bindingError.body);

      // Matched against digits rather than handed straight to `Number`, which maps `''` and
      // `' '` to 0 (#336). Everywhere else that would be harmless; here 0 means "send the
      // whole log from the beginning", so a client that built a blank `?since=` by mistake
      // would silently re-download every operation it already has instead of being told.
      const raw = request.query.since ?? '0';
      if (!/^\d+$/.test(raw)) {
        return reply.code(400).send({ code: 'invalid-request', error: 'since must be a non-negative integer' });
      }
      const since = Number(raw);
      if (!Number.isSafeInteger(since)) {
        return reply.code(400).send({ code: 'invalid-request', error: 'since must be a non-negative integer' });
      }

      // One row past the row ceiling, so "rows remain" is known without a second query. Rows are read and
      // decrypted one at a time and reading stops at the byte budget, so only the page itself is ever decrypted.
      const statement = db.prepare(
        'SELECT seq, hlc, device_id, op_version, payload, iv, received_at FROM ops WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT ?',
      );
      const results: object[] = [];
      let bytes = PAGE_FRAMING_BYTES;
      let more = false;
      for (const row of statement.iterate(
        user.id,
        since,
        MAX_PAGE_SIZE + 1,
      ) as IterableIterator<unknown> as Iterable<OpRow>) {
        if (results.length >= MAX_PAGE_SIZE) {
          more = true;
          break;
        }
        // Every row this relay ever writes has an iv (see the insert above); a null
        // one would mean a row written some other way, which is a bug, not data.
        if (!row.iv) throw new Error(`ops row seq=${row.seq} has no iv; the relay never writes unencrypted rows.`);
        const result = {
          seq: row.seq,
          hlc: row.hlc,
          deviceId: row.device_id,
          opVersion: row.op_version,
          payload: decryptPayload(row.payload, row.iv, key).toString('base64'),
          receivedAt: row.received_at,
        };
        // The encoded size of exactly what is sent, plus the comma between rows.
        const rowBytes = Buffer.byteLength(JSON.stringify(result)) + (results.length > 0 ? 1 : 0);
        if (results.length > 0 && bytes + rowBytes > MAX_PAGE_BYTES) {
          more = true;
          break;
        }
        bytes += rowBytes;
        results.push(result);
      }

      // `more` is only sent when true, so a response without it is byte-identical to the pre-#2091 one.
      return reply.send(more ? { ops: results, more } : { ops: results });
    },
  );
}
