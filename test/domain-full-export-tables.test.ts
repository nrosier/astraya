/**
 * The export check's exact table comparison and four-outcome report (#2132, owner decisions D3 and D4), against the
 * real Swiss Ephemeris: recorded `natalChart` and `harmonicCharts` rows are compared exactly with rows recomputed from
 * the recorded inputs, and each person and technique gets one of verified, changed, tables differ or unchecked.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  checkExportedCalculations,
  checkExportedTables,
  checkExportedTechniques,
  reportExportCheck,
  type ExportCheckRow,
} from '../src/domain/full-export-check.js';
import { validateFullExport } from '../src/domain/full-export-importer.js';
import { buildFullExport, type FullExport } from '../src/domain/full-export.js';
import type { Person } from '../src/domain/person.js';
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
const FOUR_OUTCOMES = ['verified', 'changed', 'tables-differ', 'unchecked'];

const build = (): Promise<FullExport> =>
  buildFullExport({
    people: [ADA],
    provider: engine,
    appVersion: '9.9.9',
    settings: DEFAULT_EXTENDED_SETTINGS,
    rulership: 'modern',
    symbolClass: 'drawn',
    now: NOW,
    includeTechniques: true,
  });

const viaFile = (value: unknown): Record<string, unknown> =>
  JSON.parse(JSON.stringify(value)) as Record<string, unknown>;

interface RawPerson {
  natalChart?: { sect: string; positions: unknown[] };
  harmonicCharts?: { chart: { sect: string } }[];
  calculation?: { fingerprint: { resultHash: string } };
}
const rawPerson = (file: Record<string, unknown>): RawPerson => {
  const person = (file.people as RawPerson[])[0];
  if (person === undefined) throw new Error('no person');
  return person;
};

async function report(file: Record<string, unknown>): Promise<readonly ExportCheckRow[]> {
  const validated = validateFullExport(file);
  if (!validated.ok) throw new Error(JSON.stringify(validated.error));
  const rawPeople = file.people as readonly unknown[];
  const current = { astrayaVersion: '9.9.9', swephVersion: await engine.version() };
  const calculations = [
    ...(await checkExportedCalculations(validated.value, rawPeople, engine, current)),
    ...(await checkExportedTechniques(validated.value, file, engine, current)),
  ];
  return reportExportCheck(calculations, await checkExportedTables(validated.value, rawPeople, engine));
}

describe('the table comparison of the export check (#2132, D3)', () => {
  it('verifies exact rows: natal and harmonic tables equal the recomputed ones', async () => {
    const file = viaFile(await build());
    expect(rawPerson(file).harmonicCharts?.length).toBeGreaterThan(0);
    const validated = validateFullExport(file);
    if (!validated.ok) throw new Error('invalid');
    expect(await checkExportedTables(validated.value, file.people as unknown[], engine)).toEqual([
      { id: 'p-ada', displayName: 'Ada Lovelace', outcome: { kind: 'verified' } },
    ]);
    const rows = await report(file);
    expect(rows.map((row) => `${row.technique ?? 'natal'}:${row.outcome.kind}`)).toEqual([
      'natal:verified',
      'solar-return:verified',
      'lunar-return:verified',
      'secondary-progression:verified',
      'solar-arc:verified',
    ]);
  });

  it('reports a changed natal row as tables differ, naming natalChart only', async () => {
    const file = viaFile(await build());
    const person = rawPerson(file);
    if (person.natalChart === undefined) throw new Error('no natalChart');
    person.natalChart.sect = 'tampered'; // the hash inputs are untouched, so only the tables can notice
    const [natal, ...rest] = await report(file);
    expect(natal?.outcome).toEqual({ kind: 'tables-differ', tables: ['natalChart'] });
    expect(rest.every((row) => row.outcome.kind === 'verified')).toBe(true);
  });

  it('reports a changed harmonic row as tables differ, naming harmonicCharts only', async () => {
    const file = viaFile(await build());
    const person = rawPerson(file);
    const first = person.harmonicCharts?.[0];
    if (first === undefined) throw new Error('no harmonicCharts');
    first.chart.sect = 'tampered';
    const [natal] = await report(file);
    expect(natal?.outcome).toEqual({ kind: 'tables-differ', tables: ['harmonicCharts'] });
  });

  it('names both tables when both differ', async () => {
    const file = viaFile(await build());
    const person = rawPerson(file);
    const first = person.harmonicCharts?.[0];
    if (person.natalChart === undefined || first === undefined) throw new Error('no tables');
    person.natalChart.sect = 'tampered';
    first.chart.sect = 'tampered';
    const [natal] = await report(file);
    expect(natal?.outcome).toEqual({ kind: 'tables-differ', tables: ['natalChart', 'harmonicCharts'] });
  });

  it('compares exactly, with no tolerance: a one-unit nudge to a number is a difference', async () => {
    const file = viaFile(await build());
    const person = rawPerson(file);
    const row = person.natalChart?.positions[0] as Record<string, unknown> | undefined;
    const numeric = Object.entries(row ?? {}).find(([, value]) => typeof value === 'number');
    if (row === undefined || numeric === undefined) throw new Error('no numeric cell');
    row[numeric[0]] = (numeric[1] as number) + 1e-9;
    const [natal] = await report(file);
    expect(natal?.outcome).toEqual({ kind: 'tables-differ', tables: ['natalChart'] });
  });

  it('reports unchecked, not a failure, for a file with no tables recorded', async () => {
    const file = viaFile(await build());
    const person = rawPerson(file);
    delete person.natalChart;
    delete person.harmonicCharts;
    const [natal, ...rest] = await report(file);
    expect(natal?.outcome).toEqual({ kind: 'unchecked' });
    expect(rest.every((row) => row.outcome.kind === 'verified')).toBe(true);
  });

  it('reports unchecked for an older export with no recorded calculation to take inputs from', async () => {
    const file = viaFile(await build());
    delete rawPerson(file).calculation;
    delete file.techniques;
    const rows = await report(file);
    expect(rows.map((row) => row.outcome.kind)).toEqual(['unchecked']);
  });
});

describe('the four outcomes of the export check (#2132, D4)', () => {
  it('a stale result hash is changed, ahead of the tables', async () => {
    const file = viaFile(await build());
    const calculation = rawPerson(file).calculation;
    if (calculation === undefined) throw new Error('no calculation');
    calculation.fingerprint.resultHash = '0'.repeat(64);
    const [natal] = await report(file);
    expect(natal?.outcome).toEqual({ kind: 'changed', differences: [] });
  });

  it('emits only verified, changed, tables-differ and unchecked, whatever the file holds', async () => {
    const plain = viaFile(await build());
    const tamperedTables = viaFile(await build());
    const tampered = rawPerson(tamperedTables);
    if (tampered.natalChart === undefined) throw new Error('no natalChart');
    tampered.natalChart.sect = 'tampered';
    const staleHash = viaFile(await build());
    const calculation = rawPerson(staleHash).calculation;
    if (calculation === undefined) throw new Error('no calculation');
    calculation.fingerprint.resultHash = '0'.repeat(64);
    const noTables = viaFile(await build());
    delete rawPerson(noTables).natalChart;
    delete rawPerson(noTables).harmonicCharts;
    const garbled = viaFile(await build());
    (garbled.people as unknown[])[0] = { ...rawPerson(garbled), calculation: 'garbage' };
    garbled.techniques = { people: 'nope', horary: [] };
    const seen = new Set<string>();
    for (const file of [plain, tamperedTables, staleHash, noTables, garbled]) {
      for (const row of await report(file)) seen.add(row.outcome.kind);
    }
    expect([...seen].every((kind) => FOUR_OUTCOMES.includes(kind))).toBe(true);
    expect(seen).toEqual(new Set(FOUR_OUTCOMES));
  });
});
