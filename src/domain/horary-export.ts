/**
 * Saved horary judgments in the full export, and their restore (#2090, owner decisions Q1-Q5).
 *
 * The judgments travel in one optional top-level `horary` block, so the export version does not change: an older
 * reader ignores the block, and a file without it reads as it always did. Each judgment keeps its own record version.
 *
 * **Export.** Live, readable, current-version (3) judgments only, ordered by id. A judgment this build cannot read
 * exactly, or one still on record version 1 (which the store refuses to write), is left out and counted in
 * `omittedUnreadable`. The record is carried as the store holds it: the summary is never recomputed (#1960), so a
 * reopened judgment shows what was judged when it was saved. **Q1:** the question text is written only when the caller
 * opts in; otherwise the judgment travels without it and `questionsExcluded` counts the judgments whose text was held
 * back.
 *
 * **Restore.** Only what is missing is added and nothing is overwritten: an id already here is counted in
 * `alreadyHere`, and an id the reader deleted or erased on this device is counted in `deletedHere` and never written
 * back. **Q3:** a version 1 record, or a record above version 3, is skipped and counted, and the rest of the file still
 * restores. A version 2 record restores, re-written at version 3 with the solved flag absent, so it opens as estimated. **Q5:** a record whose reason text no longer matches its key's canonical text is skipped and counted.
 * **Q4:** a restored judgment is a new write, so it shows the restore date; no field carries the original save time.
 * Anything else that is malformed refuses the whole block, with a path, before the log is touched.
 *
 * @module domain/horary-export
 * @purpose Builds, validates and stages the optional `horary` block of the full export: live saved horary judgments, with the question text opt-in, and the mutations that restore what a device is missing.
 * @conventions Pure and synchronous; no engine, astrology or UI imports. Never recomputes a summary. Restore never overwrites, never un-deletes, never writes back an erased id, and skips and counts version 1, future-version and reason-drifted records instead of refusing the file. Validation is strict and fail-closed, reusing the store's own guards rather than a second validator.
 * @exports ExportedHoraryJudgment, ExportedHorary, ValidatedHorary, ExistingHorary, HoraryRestorePreview, HoraryExportOptions, buildHoraryExport, validateHoraryExport, stageHoraryRestore
 */
import { HORARY_PRACTITIONER_REASONS } from './horary-judgment.js';
import {
  HORARY_JUDGMENT_ENTITY,
  HORARY_QUESTION_FIELD,
  HORARY_RECORD_VERSION,
  HoraryJudgmentRefusedError,
  assertHoraryJudgmentMutation,
  horaryJudgmentCreate,
  readHoraryJudgmentRecord,
  type HoraryJudgmentRecord,
  type SavedHoraryJudgment,
} from '../store/horary-judgments.js';
import { isId } from './id.js';
import type { Mutation } from '../store/oplog.js';

export interface ExportedHoraryJudgment {
  readonly id: string;
  /** Absent when the question was empty, or when the exporter held its text back (Q1). */
  readonly question?: string;
  readonly record: HoraryJudgmentRecord;
}

export interface ExportedHorary {
  readonly judgments: readonly ExportedHoraryJudgment[];
  /** Live judgments this build could not read exactly, or that are still on record version 1; present only above zero. */
  readonly omittedUnreadable?: number;
  /** Judgments whose question text was held back because the exporter did not opt in (Q1); present only above zero. */
  readonly questionsExcluded?: number;
}

/** What restore skips without refusing the file (Q3, Q5), counted while the block is validated. */
export interface ValidatedHorary {
  /** Only the entries a restore can write. */
  readonly judgments: readonly ExportedHoraryJudgment[];
  readonly skippedVersion1: number;
  readonly skippedFutureVersion: number;
  readonly skippedReasonChanged: number;
  readonly omittedUnreadable?: number;
  readonly questionsExcluded?: number;
}

/** The slice of the store's folded state a horary export or restore needs. */
export interface ExistingHorary {
  readonly judgments: ReadonlyMap<string, SavedHoraryJudgment>;
  readonly deleted: { readonly judgments: ReadonlyMap<string, SavedHoraryJudgment> };
  /** Ids erased by a purge marker on this device. A restore never writes them back. */
  readonly erased: { readonly judgments: ReadonlySet<string> };
}

export interface HoraryExportOptions {
  /** Write the question text (Q1 opt-in). When false, the text is held back and the judgment is counted. */
  readonly includeQuestions: boolean;
}

function compareCodeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * The horary block for an export, or undefined when there is nothing to carry (so the key is absent and the file reads
 * as it always did). Judgments are ordered by id, so the same state always gives the same bytes.
 */
export function buildHoraryExport(
  judgments: ReadonlyMap<string, SavedHoraryJudgment>,
  options: HoraryExportOptions,
): ExportedHorary | undefined {
  const exported: ExportedHoraryJudgment[] = [];
  let omitted = 0;
  let excluded = 0;
  for (const judgment of judgments.values()) {
    if (judgment.status !== 'ready' || judgment.record.version !== HORARY_RECORD_VERSION) {
      omitted += 1;
      continue;
    }
    const hasQuestion = judgment.question !== '';
    if (hasQuestion && !options.includeQuestions) excluded += 1;
    exported.push({
      id: judgment.id,
      ...(hasQuestion && options.includeQuestions ? { question: judgment.question } : {}),
      record: judgment.record,
    });
  }
  if (exported.length === 0 && omitted === 0) return undefined;
  exported.sort((a, b) => compareCodeUnits(a.id, b.id));
  return {
    judgments: exported,
    ...(omitted > 0 ? { omittedUnreadable: omitted } : {}),
    ...(excluded > 0 ? { questionsExcluded: excluded } : {}),
  };
}

type Verdict<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly path: string; readonly reason: string };

function fail(path: string, reason: string): Verdict<never> {
  return { ok: false, path, reason };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function unknownKey(value: Record<string, unknown>, allowed: readonly string[]): string | undefined {
  return Object.keys(value).find((key) => !allowed.includes(key));
}

function optionalCount(value: unknown, path: string): Verdict<number | undefined> {
  if (value === undefined) return { ok: true, value: undefined };
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    return fail(path, 'not a whole number of at least 1');
  }
  return { ok: true, value };
}

/** The judgment write the store's own guard would see, so a refusal becomes a path rather than a half restore. */
function guard(mutation: Mutation): string | undefined {
  try {
    assertHoraryJudgmentMutation(mutation);
    return undefined;
  } catch (cause) {
    if (cause instanceof HoraryJudgmentRefusedError) return cause.refusal;
    throw cause;
  }
}

type RecordClass =
  | { readonly kind: 'ok'; readonly record: HoraryJudgmentRecord }
  | { readonly kind: 'version1' | 'future' | 'reason-changed' };

/** Sort one raw record into restorable or skippable, or undefined when it is malformed (the caller refuses). */
function classifyRecord(id: string, raw: unknown): RecordClass | undefined {
  if (!isRecord(raw)) return undefined;
  const { version } = raw;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) return undefined;
  // A newer record may have changed anything, so it is not inspected (Q3).
  if (version > HORARY_RECORD_VERSION) return { kind: 'future' };
  const record = readHoraryJudgmentRecord(raw);
  if (record === undefined) return undefined;
  if (version === 1) return { kind: 'version1' };
  for (const input of record.practitionerInput ?? []) {
    if (input.reason !== HORARY_PRACTITIONER_REASONS[input.key]) return { kind: 'reason-changed' };
  }
  // The guard takes only the current version, so a version 2 record is re-written at the current version with the
  // solved flag absent (read as estimated, #2238). Nothing else in it changes.
  const current = { ...raw, version: HORARY_RECORD_VERSION };
  const refusal = guard({
    entity: HORARY_JUDGMENT_ENTITY,
    entityId: id,
    field: 'record',
    value: current,
  });
  return refusal === undefined ? { kind: 'ok', record: { ...record, version: HORARY_RECORD_VERSION } } : undefined;
}

/**
 * Validate a raw `horary` block, strictly. A repeated or non-`h-` id, a bad question or a malformed record refuses the
 * whole block with a path. Version 1, future-version and reason-drifted records do not: they are counted and left out.
 */
export function validateHoraryExport(raw: unknown, path: string): Verdict<ValidatedHorary> {
  if (!isRecord(raw)) return fail(path, 'not an object');
  const extra = unknownKey(raw, ['judgments', 'omittedUnreadable', 'questionsExcluded']);
  if (extra !== undefined) return fail(`${path}.${extra}`, 'not a key this version knows');
  if (!Array.isArray(raw.judgments)) return fail(`${path}.judgments`, 'not an array');
  const omitted = optionalCount(raw.omittedUnreadable, `${path}.omittedUnreadable`);
  if (!omitted.ok) return omitted;
  const excluded = optionalCount(raw.questionsExcluded, `${path}.questionsExcluded`);
  if (!excluded.ok) return excluded;

  const judgments: ExportedHoraryJudgment[] = [];
  const seen = new Set<string>();
  let skippedVersion1 = 0;
  let skippedFutureVersion = 0;
  let skippedReasonChanged = 0;
  for (let index = 0; index < raw.judgments.length; index += 1) {
    const at = `${path}.judgments[${String(index)}]`;
    const entry: unknown = raw.judgments[index];
    if (!isRecord(entry)) return fail(at, 'not an object');
    const unknown = unknownKey(entry, ['id', 'question', 'record']);
    if (unknown !== undefined) return fail(`${at}.${unknown}`, 'not a key this version knows');
    const { id, question, record } = entry;
    if (typeof id !== 'string' || !isId(id) || !id.startsWith('h-') || seen.has(id)) {
      return fail(`${at}.id`, 'missing, not a horary judgment id, or repeated');
    }
    seen.add(id);
    if (question !== undefined) {
      if (typeof question !== 'string') return fail(`${at}.question`, 'not a string');
      const refusal = guard({
        entity: HORARY_JUDGMENT_ENTITY,
        entityId: id,
        field: HORARY_QUESTION_FIELD,
        value: question,
      });
      if (refusal !== undefined) return fail(`${at}.question`, `refused by the store (${refusal})`);
    }
    const sorted = classifyRecord(id, record);
    if (sorted === undefined) return fail(`${at}.record`, 'not a record this version can read');
    switch (sorted.kind) {
      case 'version1':
        skippedVersion1 += 1;
        break;
      case 'future':
        skippedFutureVersion += 1;
        break;
      case 'reason-changed':
        skippedReasonChanged += 1;
        break;
      case 'ok':
        judgments.push({ id, ...(question === undefined ? {} : { question }), record: sorted.record });
        break;
    }
  }
  return {
    ok: true,
    value: {
      judgments,
      skippedVersion1,
      skippedFutureVersion,
      skippedReasonChanged,
      ...(omitted.value === undefined ? {} : { omittedUnreadable: omitted.value }),
      ...(excluded.value === undefined ? {} : { questionsExcluded: excluded.value }),
    },
  };
}

/** What a horary restore would write, and what it leaves alone, for the preview. */
export interface HoraryRestorePreview {
  readonly mutations: readonly Mutation[];
  readonly newJudgments: number;
  /** Judgments already on this device that the file also holds; nothing about them is overwritten. */
  readonly alreadyHere: number;
  /** Judgments the reader deleted or erased on this device; a restore never brings them back. */
  readonly deletedHere: number;
  readonly skippedVersion1: number;
  readonly skippedFutureVersion: number;
  readonly skippedReasonChanged: number;
}

/**
 * The exact mutations a horary restore would write, without writing any. Pure. Every id comes from the file, nothing is
 * minted, and the record is written as read, never recomputed.
 */
export function stageHoraryRestore(block: ValidatedHorary, existing: ExistingHorary): HoraryRestorePreview {
  const mutations: Mutation[] = [];
  let newJudgments = 0;
  let alreadyHere = 0;
  let deletedHere = 0;
  for (const judgment of block.judgments) {
    if (existing.deleted.judgments.has(judgment.id) || existing.erased.judgments.has(judgment.id)) {
      deletedHere += 1;
    } else if (existing.judgments.has(judgment.id)) {
      alreadyHere += 1;
    } else {
      mutations.push(...horaryJudgmentCreate(judgment.id, judgment.question ?? '', judgment.record));
      newJudgments += 1;
    }
  }
  return {
    mutations,
    newJudgments,
    alreadyHere,
    deletedHere,
    skippedVersion1: block.skippedVersion1,
    skippedFutureVersion: block.skippedFutureVersion,
    skippedReasonChanged: block.skippedReasonChanged,
  };
}
