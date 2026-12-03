/**
 * Integration tests for resolveChartIdentifier/customPointLongitude (#566) against a real
 * computed chart — the formula parser itself is covered without an engine in
 * astrology-formula-parser.test.ts; this is specifically the "which identifier names does a
 * real ChartData actually have" half.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_ORB_CONFIG, orbForPoint } from '../src/astrology/aspects.js';
import { bodyById, bodyByKey } from '../src/astrology/bodies.js';
import { CITED_ORB_PRESETS } from '../src/astrology/orb-profiles.js';
import { DEFAULT_RULERSHIP_CHOICE } from '../src/astrology/rulership.js';
import { DEFAULT_EXTENDED_SETTINGS } from '../src/chart/extended-settings.js';
import {
  buildCalculationSnapshot,
  calculationSnapshotToJson,
  CURRENT_SNAPSHOT_VERSION,
  parseCalculationSnapshot,
  snapshotCalculationOptions,
} from '../src/domain/calculation-snapshot.js';
import { computeChartData } from '../src/domain/chart-compute.js';
import { aspectRows, chartWheelRing, positionRows } from '../src/domain/chart-tables.js';
import { customPointLongitude, FormulaError, resolveChartIdentifier } from '../src/domain/custom-point.js';
import type { BirthMomentInput } from '../src/time/types.js';
import { getEngine } from './engine-harness.js';

const PERSON: BirthMomentInput = {
  civil: { year: 1990, month: 6, day: 15, hour: 14, minute: 30, second: 0 },
  coordinates: { latitude: 38.7478, longitude: -85.0672 },
  offsetOverrideMinutes: -300,
};

describe('resolveChartIdentifier (#566)', () => {
  it('resolves a body key to its real longitude', async () => {
    const engine = await getEngine();
    const data = await computeChartData(PERSON, engine);
    const sunId = bodyByKey('sun')?.id;
    const sunLongitude = data.positions.find((p) => p.body === sunId)?.longitude;
    expect(sunLongitude).toBeDefined();
    expect(resolveChartIdentifier(data, 'sun')).toBeCloseTo(sunLongitude ?? NaN, 9);
  });

  it('resolves angle/lot names, case-insensitively', async () => {
    const engine = await getEngine();
    const data = await computeChartData(PERSON, engine);
    expect(resolveChartIdentifier(data, 'Ascendant')).toBeCloseTo(data.houses.ascendant, 9);
    expect(resolveChartIdentifier(data, 'MC')).toBeCloseTo(data.houses.midheaven, 9);
    expect(resolveChartIdentifier(data, 'fortune')).toBeCloseTo(data.partOfFortune, 9);
  });

  it('returns undefined for an unknown name, including prototype-chain-shaped ones', async () => {
    const engine = await getEngine();
    const data = await computeChartData(PERSON, engine);
    expect(resolveChartIdentifier(data, 'not-a-real-point')).toBeUndefined();
    // The real regression this guards: a plain-object-literal lookup table would return
    // Object.prototype (not undefined) for these, since every object has a __proto__.
    expect(resolveChartIdentifier(data, '__proto__')).toBeUndefined();
    expect(resolveChartIdentifier(data, 'constructor')).toBeUndefined();
    expect(resolveChartIdentifier(data, 'toString')).toBeUndefined();
  });
});

describe('customPointLongitude (#566)', () => {
  it('reproduces the Part of Fortune day-formula exactly (ascendant + moon - sun)', async () => {
    const engine = await getEngine();
    const data = await computeChartData(PERSON, engine);
    // This chart happens to be a day chart or night chart depending on the Sun's house — try
    // whichever sect-appropriate formula matches, same as arabic-parts.ts's own day/night swap.
    const dayFormula = customPointLongitude(data, 'ascendant + moon - sun');
    const nightFormula = customPointLongitude(data, 'ascendant + sun - moon');
    expect([dayFormula, nightFormula]).toContainEqual(expect.closeTo(data.partOfFortune, 6));
  });

  it('throws FormulaError for a formula referencing a body not in this build’s vocabulary', async () => {
    const engine = await getEngine();
    const data = await computeChartData(PERSON, engine);
    expect(() => customPointLongitude(data, 'sun + nibiru')).toThrow(FormulaError);
  });
});

describe('materialized custom points (#573)', () => {
  it('adds stable named positions and standard-orb aspects to the shared chart data', async () => {
    const engine = await getEngine();
    const data = await computeChartData(PERSON, engine, {
      customPoints: [{ id: 'fortune-like', name: 'Fortune-like', formula: 'ascendant + moon - sun' }],
    });

    const [point] = data.customPoints ?? [];
    expect(point).toMatchObject({ id: 'fortune-like', name: 'Fortune-like', formula: 'ascendant + moon - sun' });
    expect(point?.body).toBeLessThan(-1);
    expect(data.positions.find((position) => position.body === point?.body)?.longitude).toBeCloseTo(
      customPointLongitude(data, 'ascendant + moon - sun'),
      9,
    );
    expect(positionRows(data).some((row) => row.bodyName === 'Fortune-like')).toBe(true);
    expect(aspectRows(data).some((row) => row.bodyAName === 'Fortune-like' || row.bodyBName === 'Fortune-like')).toBe(
      true,
    );
  });

  it('keeps a saved formula point off the chart wheel rings (#817)', async () => {
    const engine = await getEngine();
    const data = await computeChartData(PERSON, engine, {
      customPoints: [{ id: 'fortune-like', name: 'Fortune-like', formula: 'ascendant + moon - sun' }],
    });
    const [point] = data.customPoints ?? [];
    expect(point).toBeDefined();
    const ring = chartWheelRing(data);
    expect(ring.bodies.some((body) => body.key === 'Fortune-like')).toBe(false);
    expect(ring.bodies.some((body) => body.longitude === point?.position.longitude)).toBe(false);
    expect(ring.bodies.length).toBeGreaterThan(0);
    // The wheel's aspect web must not chord to the hidden point either.
    expect(ring.aspects?.some((a) => a.bodyA === point?.body || a.bodyB === point?.body) ?? false).toBe(false);
    // The point is still computed for the tables and the Bodies tab.
    expect(positionRows(data).some((row) => row.bodyName === 'Fortune-like')).toBe(true);
  });

  it('keeps a disabled definition persisted but omits it from chart positions and aspects', async () => {
    const engine = await getEngine();
    const data = await computeChartData(PERSON, engine, {
      customPoints: [{ id: 'disabled-point', name: 'Disabled point', formula: 'sun + moon', enabled: false }],
    });

    expect(data.customPoints).toBeUndefined();
    expect(positionRows(data).some((row) => row.bodyName === 'Disabled point')).toBe(false);
  });
});

const LONDON: BirthMomentInput = {
  civil: { year: 2026, month: 9, day: 22, hour: 0, minute: 0, second: 0 },
  coordinates: { latitude: 51.5074, longitude: -0.1278 },
  offsetOverrideMinutes: 0,
};

const norm360 = (degrees: number): number => ((degrees % 360) + 360) % 360;

describe('swept formula points (#2102)', () => {
  it('pins the audit asc + 7 case: the speed is the Ascendant’s and the Sun sextile separates', async () => {
    const engine = await getEngine();
    const data = await computeChartData(LONDON, engine, {
      customPoints: [{ id: 'asc-plus-7', name: 'Asc + 7', formula: 'asc + 7' }],
    });
    const [point] = data.customPoints ?? [];
    expect(point).toBeDefined();
    expect(point?.position.longitude).toBeCloseTo(norm360(data.houses.ascendant + 7), 9);
    expect(point?.position.longitude).toBeCloseTo(124.121547, 5);
    expect(point?.position.longitudeSpeed).toBeCloseTo(data.anglePointSpeeds?.ascendant ?? NaN, 9);
    expect(point?.position.longitudeSpeed).toBeCloseTo(264.175098, 3);
    const sunId = bodyByKey('sun')?.id;
    const contact = data.aspects.find((a) => a.bodyA === sunId && a.bodyB === point?.body);
    expect(contact?.aspect.key).toBe('sextile');
    expect(contact?.orb).toBeCloseTo(5.10302, 5);
    expect(contact?.applying).toBe(false);
  });

  it('takes the aspecting body’s moiety under a moiety profile', async () => {
    const engine = await getEngine();
    const bodyOrbs = CITED_ORB_PRESETS['lilly-1647-first-v1'].bodyOrbs;
    const data = await computeChartData(LONDON, engine, {
      customPoints: [{ id: 'asc-plus-7', name: 'Asc + 7', formula: 'asc + 7' }],
      orbConfig: { ...DEFAULT_ORB_CONFIG, bodyOrbs },
    });
    const point = data.customPoints?.[0];
    const sunId = bodyByKey('sun')?.id;
    const contact = data.aspects.find((a) => a.bodyA === sunId && a.bodyB === point?.body);
    expect(contact).toBeDefined();
    expect(contact?.allowedOrb).toBe(bodyOrbs?.sun);
  });

  it('never aspects two formula points to each other', async () => {
    const engine = await getEngine();
    const data = await computeChartData(LONDON, engine, {
      customPoints: [
        { id: 'asc-plus-7', name: 'Asc + 7', formula: 'asc + 7' },
        { id: 'asc-plus-67', name: 'Asc + 67', formula: 'asc + 67' },
      ],
    });
    const ids = new Set((data.customPoints ?? []).map((p) => p.body));
    expect(ids.size).toBe(2);
    expect(data.aspects.some((a) => ids.has(a.bodyA) && ids.has(a.bodyB))).toBe(false);
    expect(data.aspects.some((a) => ids.has(a.bodyB))).toBe(true);
  });

  it('keeps default-tier orbs for formula-to-body contacts', async () => {
    const engine = await getEngine();
    const data = await computeChartData(PERSON, engine, {
      customPoints: [{ id: 'fortune-like', name: 'Fortune-like', formula: 'ascendant + moon - sun' }],
    });
    const point = data.customPoints?.[0];
    const mine = data.aspects.filter((a) => a.bodyB === point?.body);
    expect(mine.length).toBeGreaterThan(0);
    for (const aspect of mine) {
      const body = bodyById(aspect.bodyA);
      expect(body).toBeDefined();
      const expected = orbForPoint(
        aspect.aspect.key,
        { key: body?.key, category: body?.category ?? 'asteroid' },
        DEFAULT_ORB_CONFIG,
      ).allowedOrb;
      expect(aspect.allowedOrb).toBe(expected);
    }
  });

  it('computes the speed from the operands, so a body-only formula has the body’s rate', async () => {
    const engine = await getEngine();
    const data = await computeChartData(PERSON, engine, {
      customPoints: [{ id: 'moon-minus-sun', name: 'Moon - Sun', formula: 'moon - sun' }],
    });
    const speedOf = (key: string) => data.positions.find((p) => p.body === bodyByKey(key)?.id)?.longitudeSpeed ?? NaN;
    expect(data.customPoints?.[0]?.position.longitudeSpeed).toBeCloseTo(speedOf('moon') - speedOf('sun'), 9);
  });

  it('leaves a saved calculation’s stored values alone: the snapshot carries only the formula definitions', async () => {
    const engine = await getEngine();
    const definitions = [{ id: 'asc-plus-7', name: 'Asc + 7', formula: 'asc + 7' }];
    const snapshot = buildCalculationSnapshot(DEFAULT_EXTENDED_SETTINGS, DEFAULT_RULERSHIP_CHOICE, definitions);
    const json = calculationSnapshotToJson(snapshot);
    // Nothing computed is stored: the snapshot has no speed, so its shape and version are unchanged.
    expect(JSON.stringify(json)).not.toMatch(/speed/i);
    expect(json.customPoints).toEqual(definitions);
    expect(snapshot.version).toBe(CURRENT_SNAPSHOT_VERSION);
    const restored = parseCalculationSnapshot(json);
    expect(restored.customPoints).toEqual(definitions);
    // Replaying the stored definitions yields the swept speed, from the chart's own sample.
    const data = await computeChartData(LONDON, engine, snapshotCalculationOptions(restored));
    expect(data.customPoints?.[0]?.position.longitudeSpeed).toBeCloseTo(data.anglePointSpeeds?.ascendant ?? NaN, 9);
  });
});

describe('redundantBuiltInPoint (#566)', () => {
  it('identifies a formula that duplicates a built-in point, without executing code', async () => {
    const { redundantBuiltInPoint } = await import('../src/domain/custom-point.js');
    const engine = await getEngine();
    const data = await computeChartData(PERSON, engine);
    expect(redundantBuiltInPoint(data, 'Sun')).toBe('sun');
    expect(redundantBuiltInPoint(data, 'Sun + Moon - Ascendant')).toBeUndefined();
  });
});
