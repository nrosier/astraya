/**
 * The horary block of the full export (#2090): build, strict validation, and staged restore, as a pure module.
 * Owner decisions Q1 to Q5 are each pinned by a test below.
 */
import { describe, expect, it } from 'vitest';
import {
  buildHoraryExport,
  stageHoraryRestore,
  validateHoraryExport,
  type ExistingHorary,
  type ExportedHorary,
  type ValidatedHorary,
} from '../src/domain/horary-export.js';
import { HORARY_PRACTITIONER_REASONS } from '../src/domain/horary-judgment.js';
import type { HoraryJudgmentRecord, SavedHoraryJudgment } from '../src/store/horary-judgments.js';

const ID_A = 'h-abcdefghijklmnop';
const ID_B = 'h-bcdefghijklmnopq';
const ID_C = 'h-cdefghijklmnopqr';

const RECORD: HoraryJudgmentRecord = {
  version: 3,
  civil: { year: 2026, month: 11, day: 24, hour: 20, minute: 15, second: 0 },
  coordinates: { latitude: 52.3676, longitude: 4.9041 },
  witness: { offsetMinutes: 60, zone: 'Europe/Amsterdam', tzdbFingerprint: 'tzdb-2026a' },
  placeLabel: 'Amsterdam',
  houseSystem: 'R',
  rulershipScheme: 'traditional',
  summary: {
    querent: { house: 1, rulerKey: 'venus' },
    quesited: { house: 7, rulerKey: 'mars' },
    perfection: { kind: 'translation', thirdBodyKey: 'mercury', timeToPerfectDays: 12.5 },
    reception: { kind: 'oneWay', sameDignityType: false },
    receptionAidsPerfection: false,
    considerations: [{ key: 'moon-void-of-course', applies: true, softened: true }],
    radical: true,
  },
  practitionerInput: [{ key: 'rule-order', reason: HORARY_PRACTITIONER_REASONS['rule-order'] }],
};

/** The same record as version 1 wrote it: no practitioner list. */
const { practitionerInput: _none, ...BODY_V1 } = RECORD;
const RECORD_V1: HoraryJudgmentRecord = { ...BODY_V1, version: 1 };

function ready(id: string, question: string, record: HoraryJudgmentRecord = RECORD): SavedHoraryJudgment {
  return { status: 'ready', id, question, record, savedAt: '0000000000001-0000-node' };
}

function liveMap(...list: SavedHoraryJudgment[]): ReadonlyMap<string, SavedHoraryJudgment> {
  return new Map(list.map((judgment) => [judgment.id, judgment]));
}

const EMPTY: ExistingHorary = {
  judgments: new Map(),
  deleted: { judgments: new Map() },
  erased: { judgments: new Set() },
};

/** Push a built block through JSON as a file would, then validate it. */
function viaFile(block: ExportedHorary | undefined): ValidatedHorary {
  const verdict = validateHoraryExport(JSON.parse(JSON.stringify(block)) as unknown, 'horary');
  if (!verdict.ok) throw new Error(`${verdict.path}: ${verdict.reason}`);
  return verdict.value;
}

function rawBlock(...records: readonly unknown[]): unknown {
  return { judgments: records.map((record, index) => ({ id: [ID_A, ID_B, ID_C][index], record })) };
}

function validated(raw: unknown): ValidatedHorary {
  const verdict = validateHoraryExport(raw, 'horary');
  if (!verdict.ok) throw new Error(`${verdict.path}: ${verdict.reason}`);
  return verdict.value;
}

describe('horary export', () => {
  it('a: round-trips question, summary, practitioner inputs and notes into an empty state', () => {
    const block = buildHoraryExport(liveMap(ready(ID_B, 'Will it sell?'), ready(ID_A, 'Is it lost?')), {
      includeQuestions: true,
    });
    expect(block?.judgments.map((judgment) => judgment.id)).toEqual([ID_A, ID_B]);
    const preview = stageHoraryRestore(viaFile(block), EMPTY);
    expect(preview.newJudgments).toBe(2);
    expect(preview.mutations).toHaveLength(4);
    const question = preview.mutations.find((m) => m.entityId === ID_A && m.field === 'question');
    const record = preview.mutations.find((m) => m.entityId === ID_A && m.field === 'record');
    expect(question?.value).toBe('Is it lost?');
    expect(record?.value).toEqual(JSON.parse(JSON.stringify(RECORD)));
  });

  it('b: refuses a repeated or non-h id with a path, and never overwrites an existing id', () => {
    const repeated = validateHoraryExport(
      {
        judgments: [
          { id: ID_A, record: RECORD },
          { id: ID_A, record: RECORD },
        ],
      },
      'horary',
    );
    expect(repeated).toMatchObject({ ok: false, path: 'horary.judgments[1].id' });
    const wrongKind = validateHoraryExport({ judgments: [{ id: 'p-abcdefghijklmnop', record: RECORD }] }, 'horary');
    expect(wrongKind).toMatchObject({ ok: false, path: 'horary.judgments[0].id' });

    const block = viaFile(
      buildHoraryExport(liveMap(ready(ID_A, 'new text'), ready(ID_B, 'b')), { includeQuestions: true }),
    );
    const preview = stageHoraryRestore(block, { ...EMPTY, judgments: liveMap(ready(ID_A, 'local text')) });
    expect(preview.alreadyHere).toBe(1);
    expect(preview.newJudgments).toBe(1);
    expect(preview.mutations.every((m) => m.entityId === ID_B)).toBe(true);
  });

  it('c: skips and counts a deleted or erased local id, and never restores it', () => {
    const block = viaFile(
      buildHoraryExport(liveMap(ready(ID_A, 'a'), ready(ID_B, 'b'), ready(ID_C, 'c')), { includeQuestions: true }),
    );
    const preview = stageHoraryRestore(block, {
      judgments: new Map(),
      deleted: { judgments: liveMap(ready(ID_A, 'a')) },
      erased: { judgments: new Set([ID_B]) },
    });
    expect(preview.deletedHere).toBe(2);
    expect(preview.newJudgments).toBe(1);
    expect(preview.mutations.every((m) => m.entityId === ID_C)).toBe(true);
  });

  it('d: skips and counts version 1 and future-version records, and the rest still stages', () => {
    const preview = stageHoraryRestore(
      validated(rawBlock(RECORD_V1, { ...RECORD, version: 4, somethingNew: true }, RECORD)),
      EMPTY,
    );
    expect(preview.skippedVersion1).toBe(1);
    expect(preview.skippedFutureVersion).toBe(1);
    expect(preview.newJudgments).toBe(1);
    expect(preview.mutations.every((m) => m.entityId === ID_C)).toBe(true);
  });

  it('d2: restores a version 2 record at version 3 without the flag, and skippedVersion1 counts only version 1 (#2238)', () => {
    const RECORD_V2: HoraryJudgmentRecord = { ...RECORD, version: 2 };
    const preview = stageHoraryRestore(validated(rawBlock(RECORD_V1, RECORD_V2)), EMPTY);
    expect(preview.skippedVersion1).toBe(1);
    expect(preview.newJudgments).toBe(1);
    const written = preview.mutations.find((m) => m.field === 'record')?.value as {
      version: number;
      summary: { perfection: Record<string, unknown> };
    };
    expect(written.version).toBe(3);
    expect('fromEphemeris' in written.summary.perfection).toBe(false);
  });

  it('e: skips and counts a reason text that no longer matches', () => {
    const drifted = { ...RECORD, practitionerInput: [{ key: 'rule-order', reason: 'An older wording.' }] };
    const preview = stageHoraryRestore(validated(rawBlock(drifted, RECORD)), EMPTY);
    expect(preview.skippedReasonChanged).toBe(1);
    expect(preview.newJudgments).toBe(1);
  });

  it('f: without opt-in the question is left out of the file and counted', () => {
    const block = buildHoraryExport(liveMap(ready(ID_A, 'secret'), ready(ID_B, '')), { includeQuestions: false });
    expect(block?.questionsExcluded).toBe(1);
    expect(JSON.stringify(block)).not.toContain('secret');
    const written = block === undefined ? [] : block.judgments;
    for (const judgment of written) expect('question' in judgment).toBe(false);
    expect(viaFile(block).questionsExcluded).toBe(1);
    expect(buildHoraryExport(liveMap(ready(ID_A, 'x')), { includeQuestions: true })?.questionsExcluded).toBeUndefined();
  });

  it('g: never recomputes the summary: the staged one equals the stored one byte for byte', () => {
    const odd: HoraryJudgmentRecord = {
      ...RECORD,
      summary: { ...RECORD.summary, radical: false, receptionAidsPerfection: true },
    };
    const block = viaFile(buildHoraryExport(liveMap(ready(ID_A, 'q', odd)), { includeQuestions: true }));
    const record = stageHoraryRestore(block, EMPTY).mutations.find((m) => m.field === 'record');
    const staged = (record?.value ?? {}) as { summary?: unknown };
    expect(JSON.stringify(staged.summary)).toBe(JSON.stringify(odd.summary));
  });

  it('counts an unreadable or version 1 live judgment and writes nothing for it', () => {
    const block = buildHoraryExport(
      liveMap(
        { status: 'unreadable', id: ID_A, question: 'q', reason: 'future-version', savedAt: '1' },
        ready(ID_B, 'v1', RECORD_V1),
        ready(ID_C, 'ok'),
      ),
      { includeQuestions: true },
    );
    expect(block?.omittedUnreadable).toBe(2);
    expect(block?.judgments.map((judgment) => judgment.id)).toEqual([ID_C]);
    expect(buildHoraryExport(new Map(), { includeQuestions: true })).toBeUndefined();
  });
});
