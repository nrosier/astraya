/**
 * The optional `techniques` block of the full export (#2132) against the real Swiss Ephemeris: every artifact it
 * writes verifies on a round trip, a tampered input is reported per technique, a changed result names its provenance,
 * the block is absent unless asked for, and a file without it (an older export) still validates and checks.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { checkExportedCalculations, checkExportedTechniques } from '../src/domain/full-export-check.js';
import { validateFullExport } from '../src/domain/full-export-importer.js';
import { buildFullExport, type FullExport } from '../src/domain/full-export.js';
import type { Person } from '../src/domain/person.js';
import type { SavedHoraryJudgment, HoraryJudgmentRecord } from '../src/store/horary-judgments.js';
import { HORARY_PRACTITIONER_REASONS } from '../src/domain/horary-judgment.js';
import type { EphemerisProvider } from '../src/ephemeris/types.js';
import { DEFAULT_EXTENDED_SETTINGS } from '../src/chart/extended-settings.js';
import { getEngine } from './engine-harness.js';

let engine: EphemerisProvider;
beforeAll(async () => {
  engine = await getEngine();
}, 60_000);

const ADA: Person = {
  id: 'p-ada',
  displayName: 'Ada Lovelace',
  placeLabel: 'London, UK',
  timeAccuracy: 'recorded',
  notes: '',
  missing: [],
  moment: {
    civil: { year: 1815, month: 12, day: 10, hour: 7, minute: 45, second: 0 },
    coordinates: { latitude: 51.5072, longitude: -0.1276 },
  },
};
const NOW = new Date('2026-10-15T12:00:00.000Z');
const HORARY_ID = 'h-abcdefghijklmnop';
const RECORD: HoraryJudgmentRecord = {
  version: 2,
  civil: { year: 2026, month: 11, day: 24, hour: 20, minute: 15, second: 0 },
  coordinates: { latitude: 52.3676, longitude: 4.9041 },
  witness: { offsetMinutes: 60, zone: 'Europe/Amsterdam', tzdbFingerprint: 'tzdb-2026a' },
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
const JUDGMENT: SavedHoraryJudgment = {
  status: 'ready',
  id: HORARY_ID,
  question: 'Is it lost?',
  record: RECORD,
  savedAt: '0000000000001-0000-node',
};

function build(extra: Partial<Parameters<typeof buildFullExport>[0]> = {}): Promise<FullExport> {
  return buildFullExport({
    people: [ADA],
    provider: engine,
    appVersion: '9.9.9',
    settings: DEFAULT_EXTENDED_SETTINGS,
    rulership: 'modern',
    symbolClass: 'drawn',
    now: NOW,
    ...extra,
  });
}

const withTechniques = (): Promise<FullExport> =>
  build({ includeTechniques: true, horaryJudgments: new Map([[HORARY_ID, JUDGMENT]]) });
const current = async () => ({ astrayaVersion: '9.9.9', swephVersion: await engine.version() });
const viaFile = (value: unknown): Record<string, unknown> =>
  JSON.parse(JSON.stringify(value)) as Record<string, unknown>;

async function checkFile(file: Record<string, unknown>) {
  const validated = validateFullExport(file);
  if (!validated.ok) throw new Error(JSON.stringify(validated.error));
  return checkExportedTechniques(validated.value, file, engine, await current());
}

describe('the techniques block of the full export (#2132)', () => {
  it('is absent unless asked for', async () => {
    expect('techniques' in (await build())).toBe(false);
    expect('techniques' in (await build({ horaryJudgments: new Map([[HORARY_ID, JUDGMENT]]) }))).toBe(false);
  });

  it('holds a solar return, lunar return, secondary progression and solar arc per person, and a horary artifact', async () => {
    const archive = await withTechniques();
    expect(archive.version).toBe(5);
    expect(archive.techniques?.asOf).toBe('2026-10-15');
    const kinds = archive.techniques?.people[0]?.calculations.map((artifact) => artifact.technique?.kind);
    expect(kinds).toEqual(['solar-return', 'lunar-return', 'secondary-progression', 'solar-arc']);
    expect(archive.techniques?.people[0]?.id).toBe('p-ada');
    expect(archive.techniques?.horary.map((entry) => entry.id)).toEqual([HORARY_ID]);
    expect(archive.techniques?.horary[0]?.calculation.technique?.kind).toBe('horary');
  });

  it('records the effective settings: a progression keeps default houses and the horary chart its own system', async () => {
    const archive = await build({
      includeTechniques: true,
      settings: { ...DEFAULT_EXTENDED_SETTINGS, houseSystem: 'W' },
      horaryJudgments: new Map([[HORARY_ID, JUDGMENT]]),
    });
    const [solarReturn, , progression] = archive.techniques?.people[0]?.calculations ?? [];
    expect(solarReturn?.snapshot.settings.houseSystem).toBe('W');
    expect(progression?.snapshot.settings.houseSystem).toBe('W');
    const effective =
      progression?.technique?.kind === 'secondary-progression' ? progression.technique.effectiveSnapshot : undefined;
    expect(effective?.settings.houseSystem).toBe(DEFAULT_EXTENDED_SETTINGS.houseSystem);
    const horary = archive.techniques?.horary[0]?.calculation.technique;
    expect(horary?.kind === 'horary' ? horary.houseSystem : undefined).toBe('R');
  });

  it('verifies every artifact on a round trip through a file, and still verifies the natal calculation', async () => {
    const file = viaFile(await withTechniques());
    const checks = await checkFile(file);
    expect(checks.map((check) => check.technique)).toEqual([
      'solar-return',
      'lunar-return',
      'secondary-progression',
      'solar-arc',
      'horary',
    ]);
    expect(checks.map((check) => check.outcome.kind)).toEqual([
      'verified',
      'verified',
      'verified',
      'verified',
      'verified',
    ]);
    expect(checks[0]?.displayName).toBe('Ada Lovelace');
    expect(checks[4]?.id).toBe(HORARY_ID);
    const validated = validateFullExport(file);
    if (!validated.ok) throw new Error('invalid');
    const natal = await checkExportedCalculations(validated.value, file.people as unknown[], engine, await current());
    expect(natal.map((check) => check.outcome.kind)).toEqual(['verified']);
  });

  it.each([
    ['solar-return', 0],
    ['lunar-return', 1],
    ['secondary-progression', 2],
    ['solar-arc', 3],
  ])('reports a tampered %s input as inconsistent, for that technique alone', async (_kind, index) => {
    const file = viaFile(await withTechniques());
    const people = (
      file.techniques as { people: { calculations: { moment: { coordinates: { latitude: number } } }[] }[] }
    ).people;
    const target = people[0]?.calculations[index];
    if (target === undefined) throw new Error('missing artifact');
    target.moment.coordinates.latitude += 1;
    const outcomes = (await checkFile(file)).map((check) => check.outcome.kind);
    expect(outcomes.filter((kind) => kind === 'inconsistent')).toHaveLength(1);
    expect(outcomes[index]).toBe('inconsistent');
  });

  it('reports a tampered horary moment as inconsistent', async () => {
    const file = viaFile(await withTechniques());
    const horary = (file.techniques as { horary: { calculation: { moment: { civil: { hour: number } } } }[] }).horary;
    const entry = horary[0];
    if (entry === undefined) throw new Error('missing artifact');
    entry.calculation.moment.civil.hour += 1;
    expect((await checkFile(file)).map((check) => check.outcome.kind)).toEqual([
      'verified',
      'verified',
      'verified',
      'verified',
      'inconsistent',
    ]);
  });

  it('reports a stale result hash as changed, naming the provenance that differs', async () => {
    const file = viaFile(await withTechniques());
    const people = (
      file.techniques as {
        people: { calculations: { fingerprint: { resultHash: string }; provenance: { swephVersion: string } }[] }[];
      }
    ).people;
    const solarArc = people[0]?.calculations[3];
    if (solarArc === undefined) throw new Error('missing artifact');
    solarArc.fingerprint.resultHash = '0'.repeat(64);
    solarArc.provenance.swephVersion = 'older-engine';
    const checks = await checkFile(file);
    const outcome = checks[3]?.outcome;
    expect(outcome?.kind).toBe('changed');
    expect(outcome?.kind === 'changed' ? outcome.differences.map((difference) => difference.field) : []).toContain(
      'swephVersion',
    );
    expect(checks.filter((check) => check.outcome.kind === 'verified')).toHaveLength(4);
  });

  it('reads an older export with no techniques block: it validates, checks natal, and gives no technique rows', async () => {
    const file = viaFile(await build());
    expect('techniques' in file).toBe(false);
    expect(validateFullExport(file).ok).toBe(true);
    expect(await checkFile(file)).toEqual([]);
  });

  it('reports a block that is not the expected shape as one error row rather than throwing', async () => {
    const file = viaFile(await build());
    file.techniques = { asOf: '2026-10-15', people: 'nope' };
    const checks = await checkFile(file);
    expect(checks).toHaveLength(1);
    expect(checks[0]?.outcome.kind).toBe('error');
  });

  it('reports an entry with no calculation as no-artifact, and a malformed artifact as error', async () => {
    const file = viaFile(await withTechniques());
    const block = file.techniques as { horary: { calculation?: unknown }[]; people: { calculations: unknown[] }[] };
    delete block.horary[0]?.calculation;
    block.people[0]?.calculations.splice(1, 3, { moment: 'x' });
    const outcomes = (await checkFile(file)).map((check) => check.outcome.kind);
    expect(outcomes[0]).toBe('verified');
    expect(['inconsistent', 'error']).toContain(outcomes[1]);
    expect(outcomes[2]).toBe('no-artifact');
  });

  it('leaves the block out of the validated restore: validateFullExport does not carry it', async () => {
    const validated = validateFullExport(viaFile(await withTechniques()));
    expect(validated.ok).toBe(true);
    if (validated.ok) expect('techniques' in validated.value).toBe(false);
  });
});
