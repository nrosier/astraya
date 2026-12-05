/**
 * Keeps docs/schema/astraya-export.schema.json honest against a real export (#561): not a full
 * JSON-Schema validator (no new dependency for this), just a structural check that every key a
 * real `FullExport`/`ExportedChart` actually has is one the schema's own `properties` list
 * knows about, and that `FULL_EXPORT_VERSION` matches what docs/domain/EXPORT_SCHEMA.md's version
 * history section documents as current.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildFullExport, FULL_EXPORT_VERSION } from '../src/domain/full-export.js';
import type { Person } from '../src/domain/person.js';
import type { EphemerisProvider } from '../src/ephemeris/types.js';
import { DEFAULT_EXTENDED_SETTINGS } from '../src/chart/extended-settings.js';
import { HORARY_PRACTITIONER_REASONS } from '../src/domain/horary-judgment.js';
import type { HoraryJudgmentRecord, SavedHoraryJudgment } from '../src/store/horary-judgments.js';
import { getEngine } from './engine-harness.js';

const SCHEMA_PATH = fileURLToPath(new URL('../docs/schema/astraya-export.schema.json', import.meta.url));

interface JsonSchemaLike {
  readonly properties?: Record<string, unknown>;
  readonly required?: readonly string[];
}

function loadSchema(): JsonSchemaLike {
  return JSON.parse(readFileSync(SCHEMA_PATH, 'utf-8')) as JsonSchemaLike;
}

function assertKeysKnown(schema: JsonSchemaLike, value: Record<string, unknown>, label: string): void {
  const known = new Set(Object.keys(schema.properties ?? {}));
  for (const key of Object.keys(value)) {
    expect(known.has(key), `${label}'s key "${key}" is missing from the schema's properties`).toBe(true);
  }
  for (const key of schema.required ?? []) {
    expect(key in value, `${label} is missing required key "${key}" the schema demands`).toBe(true);
  }
}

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

let engine: EphemerisProvider;
beforeAll(async () => {
  engine = await getEngine();
}, 60_000);

describe('docs/schema/astraya-export.schema.json (#561)', () => {
  it('parses as valid JSON', () => {
    expect(() => loadSchema()).not.toThrow();
  });

  it('matches FULL_EXPORT_VERSION and the top-level/ExportedChart key sets a real export actually has', async () => {
    const schema = loadSchema();
    expect((schema.properties?.version as { minimum?: number } | undefined)?.minimum).toBe(1);

    const archive = await buildFullExport({
      people: [ADA],
      provider: engine,
      appVersion: '9.9.9',
      settings: DEFAULT_EXTENDED_SETTINGS,
      rulership: 'modern',
      symbolClass: 'drawn',
      now: new Date('2026-10-13T00:00:00.000Z'),
    });

    expect(archive.version).toBe(FULL_EXPORT_VERSION);
    assertKeysKnown(schema, archive as unknown as Record<string, unknown>, 'FullExport');

    const chartSchema = (schema as unknown as { $defs: { exportedChart: JsonSchemaLike } }).$defs.exportedChart;
    const personSchema = (schema as unknown as { $defs: { exportedPerson: JsonSchemaLike } }).$defs.exportedPerson;
    const chart = archive.people[0]?.natalChart;
    const person = archive.people[0];
    expect(person).toBeDefined();
    if (person !== undefined) {
      assertKeysKnown(personSchema, person as unknown as Record<string, unknown>, 'ExportedPerson');
    }
    expect(chart).toBeDefined();
    if (chart !== undefined) {
      assertKeysKnown(chartSchema, chart as unknown as Record<string, unknown>, 'ExportedChart');
    }
  });

  it('knows every key of the techniques block (#2132)', async () => {
    const schema = loadSchema();
    const archive = await buildFullExport({
      people: [ADA],
      provider: engine,
      appVersion: '9.9.9',
      settings: DEFAULT_EXTENDED_SETTINGS,
      rulership: 'modern',
      symbolClass: 'drawn',
      now: new Date('2026-10-13T00:00:00.000Z'),
      includeTechniques: true,
    });
    assertKeysKnown(schema, archive as unknown as Record<string, unknown>, 'FullExport');
    const defs = (schema as unknown as { $defs: { exportedTechniques: JsonSchemaLike } }).$defs;
    expect(archive.techniques).toBeDefined();
    assertKeysKnown(
      defs.exportedTechniques,
      archive.techniques as unknown as Record<string, unknown>,
      'ExportedTechniques',
    );
  });

  it('knows every key of the research block (#1194)', async () => {
    const schema = loadSchema();
    const research = {
      savedQueries: [{ id: 'q-aaaaaaaaaaaaaaaa', name: 'x', definition: {} }],
      pins: [
        {
          id: 'k-aaaaaaaaaaaaaaaa',
          target: {},
          annotation: { revisions: [{ id: 'r-aaaaaaaaaaaaaaaa', text: 'a', parents: [], hlc: 'h' }] },
        },
      ],
      omittedUnreadable: 1,
    };
    const archive = await buildFullExport({
      people: [],
      provider: engine,
      appVersion: '9.9.9',
      settings: DEFAULT_EXTENDED_SETTINGS,
      rulership: 'modern',
      symbolClass: 'drawn',
      now: new Date('2026-10-13T00:00:00.000Z'),
      research: research as never,
    });
    assertKeysKnown(schema, archive as unknown as Record<string, unknown>, 'FullExport');
    const defs = (schema as unknown as { $defs: { exportedResearch: JsonSchemaLike } }).$defs;
    assertKeysKnown(defs.exportedResearch, archive.research as unknown as Record<string, unknown>, 'ExportedResearch');
  });

  describe('horary block (#2090, additive)', () => {
    const HORARY_ID = 'h-abcdefghijklmnop';
    const HORARY_RECORD: HoraryJudgmentRecord = {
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
    const HORARY_SAVED: SavedHoraryJudgment = {
      status: 'ready',
      id: HORARY_ID,
      question: 'Is it lost?',
      record: HORARY_RECORD,
      savedAt: '0000000000001-0000-node',
    };

    it('knows every key a real export with one judgment produces, down to the record and summary', async () => {
      const schema = loadSchema();
      const archive = await buildFullExport({
        people: [],
        provider: engine,
        appVersion: '9.9.9',
        settings: DEFAULT_EXTENDED_SETTINGS,
        rulership: 'modern',
        symbolClass: 'drawn',
        now: new Date('2026-10-13T00:00:00.000Z'),
        horaryJudgments: new Map([[HORARY_ID, HORARY_SAVED]]),
        includeHoraryQuestions: true,
      });
      expect(archive.version).toBe(FULL_EXPORT_VERSION);
      assertKeysKnown(schema, archive as unknown as Record<string, unknown>, 'FullExport');

      const defs = (schema as unknown as { $defs: Record<string, JsonSchemaLike> }).$defs;
      const block = archive.horary;
      expect(block).toBeDefined();
      if (block === undefined) return;
      const judgment = block.judgments[0];
      expect(judgment).toBeDefined();
      if (judgment === undefined) return;
      const horarySchema = defs.exportedHorary;
      const judgmentSchema = defs.exportedHoraryJudgment;
      const recordSchema = defs.exportedHoraryRecord;
      const summarySchema = defs.exportedHoraryRecordSummary;
      expect(horarySchema, 'the schema defines exportedHorary').toBeDefined();
      expect(judgmentSchema, 'the schema defines exportedHoraryJudgment').toBeDefined();
      expect(recordSchema, 'the schema defines exportedHoraryRecord').toBeDefined();
      expect(summarySchema, 'the schema defines exportedHoraryRecordSummary').toBeDefined();
      if (horarySchema === undefined || judgmentSchema === undefined) return;
      if (recordSchema === undefined || summarySchema === undefined) return;
      assertKeysKnown(horarySchema, block as unknown as Record<string, unknown>, 'ExportedHorary');
      assertKeysKnown(judgmentSchema, judgment as unknown as Record<string, unknown>, 'ExportedHoraryJudgment');
      assertKeysKnown(recordSchema, judgment.record as unknown as Record<string, unknown>, 'ExportedHoraryRecord');
      assertKeysKnown(
        summarySchema,
        judgment.record.summary as unknown as Record<string, unknown>,
        'ExportedHoraryRecordSummary',
      );
    });

    it('a file with no horary block has no horary key, and the schema still accepts its keys', async () => {
      const schema = loadSchema();
      const archive = await buildFullExport({
        people: [ADA],
        provider: engine,
        appVersion: '9.9.9',
        settings: DEFAULT_EXTENDED_SETTINGS,
        rulership: 'modern',
        symbolClass: 'drawn',
        now: new Date('2026-10-13T00:00:00.000Z'),
      });
      expect('horary' in archive).toBe(false);
      assertKeysKnown(schema, archive as unknown as Record<string, unknown>, 'FullExport');
      expect(schema.required ?? []).not.toContain('horary');
    });
  });

  describe('aspect motion (#2087)', () => {
    interface AspectItemSchema {
      readonly required: readonly string[];
      readonly properties: Record<string, { readonly enum?: readonly string[] }>;
    }

    function aspectItemSchema(schema: JsonSchemaLike): AspectItemSchema {
      const defs = (
        schema as unknown as { $defs: { exportedChart: { properties: { aspects: { items: AspectItemSchema } } } } }
      ).$defs.exportedChart;
      return defs.properties.aspects.items;
    }

    /** Minimal check: every required key is present and any property with an enum holds one of its values. */
    function aspectAccepts(schema: JsonSchemaLike, aspect: Record<string, unknown>): boolean {
      const item = aspectItemSchema(schema);
      for (const key of item.required) {
        if (!(key in aspect)) return false;
      }
      for (const [key, value] of Object.entries(aspect)) {
        const allowed = item.properties[key]?.enum;
        if (allowed !== undefined && !allowed.includes(value as string)) return false;
      }
      return true;
    }

    const BASE_ASPECT: Record<string, unknown> = {
      bodyAKey: 'sun',
      bodyAName: 'Sun',
      bodyBKey: 'moon',
      bodyBName: 'Moon',
      aspect: 'conjunction',
      aspectKey: 'conjunction',
      angle: 0,
      separation: 0,
      orb: 0,
      applying: false,
    };

    it('accepts an aspect with motion exact', () => {
      expect(aspectAccepts(loadSchema(), { ...BASE_ASPECT, motion: 'exact' })).toBe(true);
    });

    it('accepts an aspect with motion indeterminate', () => {
      expect(aspectAccepts(loadSchema(), { ...BASE_ASPECT, motion: 'indeterminate' })).toBe(true);
    });

    it('accepts a legacy aspect with no motion key', () => {
      expect('motion' in BASE_ASPECT).toBe(false);
      expect(aspectAccepts(loadSchema(), BASE_ASPECT)).toBe(true);
    });

    it('rejects an unknown motion value such as maybe', () => {
      expect(aspectAccepts(loadSchema(), { ...BASE_ASPECT, motion: 'maybe' })).toBe(false);
    });

    it('validates every aspect of a full export built from real engine data', async () => {
      const schema = loadSchema();
      const archive = await buildFullExport({
        people: [ADA],
        provider: engine,
        appVersion: '9.9.9',
        settings: DEFAULT_EXTENDED_SETTINGS,
        rulership: 'modern',
        symbolClass: 'drawn',
        now: new Date('2026-10-13T00:00:00.000Z'),
      });
      const aspects = archive.people[0]?.natalChart?.aspects ?? [];
      expect(aspects.length).toBeGreaterThan(0);
      for (const aspect of aspects) {
        expect(aspectAccepts(schema, aspect as unknown as Record<string, unknown>)).toBe(true);
      }
    });
  });
});
