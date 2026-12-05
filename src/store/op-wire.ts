/**
 * The op as the sync engine sends it, and its encoded size (#2255).
 *
 * The engine (`sync/engine.ts`) and the note save guard (`store.ts`) both build the wire op with `toWire` and measure it
 * with `encodedBytes`, so what the client checks at save is the very object it later pushes and the relay measures.
 */
/**
 * @module store/op-wire
 * @purpose Builds the wire form of an op-log record and measures its encoded size against the per-row push limit shared with the relay.
 * @conventions Pure; the size is the UTF-8 length of the op's JSON, as the relay's `MAX_ROW_BYTES` measures it; `PUSH_BATCH_MAX_BYTES` is the one copy of the limit and a test pins the server's row limit equal to it.
 * @exports PUSH_BATCH_MAX_BYTES, OpWire, toWire, encodedBytes, isTooLargeToSync
 */
import { isHlc, isNodeId, type Hlc, type NodeId } from './hlc.js';
import type { OpRecord } from './ops.js';

/**
 * Cap on the encoded JSON bytes of the ops in one `POST /api/ops` (#919). The server's body
 * limit is 1 MiB (`server/index.ts`); this sits a factor of four below it. A single op larger
 * than the cap is still sent, alone: refusing it would wedge every op queued behind it. A
 * near-maximum (50,000-character) note revision is about 67 KB base64'd for Latin text and
 * about 200 KB for CJK text, so a batch of them is split across requests.
 */
export const PUSH_BATCH_MAX_BYTES = 262_059;
// The server refuses a single row over the same figure (`MAX_ROW_BYTES`, `server/ops/routes.ts`, #2091), measured the
// same way: the UTF-8 length of the op's JSON, which is `encodedBytes` below. The figure is the 256 KiB page less the
// page framing and the pull row's extra `seq` and `receivedAt`, so a row accepted on push fits a pull page on its own.

export interface OpWire {
  readonly hlc: Hlc;
  readonly deviceId: NodeId;
  readonly opVersion: number;
  readonly payload: string;
}

/** UTF-8-safe base64: `btoa` alone mangles anything outside Latin-1, which most names are not. */
function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/**
 * The record's spine passes through verbatim; everything else becomes the relay's opaque
 * payload. Every record `store.outgoing()` returns was produced by this device's own
 * `append` or a peer's `receiveRecords` — both already guarantee a valid spine — so a
 * missing one here is this function's own bug, not a peer's malformed data.
 */
export function toWire(record: OpRecord): OpWire {
  const { opVersion, hlc, deviceId, ...body } = record;
  if (typeof opVersion !== 'number' || !isHlc(hlc) || !isNodeId(deviceId)) {
    throw new Error('a record from the local log is missing a valid spine');
  }
  return { opVersion, hlc, deviceId, payload: toBase64(JSON.stringify(body)) };
}

/** Encoded size of one op on the wire. Measured, not estimated: CJK text is three bytes per character. */
export function encodedBytes(op: OpWire): number {
  return new TextEncoder().encode(JSON.stringify(op)).byteLength;
}

/** Whether a record, as the engine would send it, is over the row limit the relay refuses. */
export function isTooLargeToSync(record: OpRecord): boolean {
  return encodedBytes(toWire(record)) > PUSH_BATCH_MAX_BYTES;
}
