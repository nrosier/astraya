/**
 * The seven opt-in dwarf planets and centaurs in the settings, the labels and the range guard (#2286). Real Swiss
 * Ephemeris throughout (test/engine-harness.ts), never a mock.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { BODIES, DWARF_OPT_IN_BODIES } from '../src/astrology/bodies.js';
import {
  canonicalDwarfBodies,
  DEFAULT_EXTENDED_SETTINGS,
  toChartCalculationOptions,
  withDwarfBodies,
} from '../src/chart/extended-settings.js';
import { bodyGlyph } from '../src/chart/glyphs.js';
import { textSymbol } from '../src/chart/symbol-text.js';
import {
  buildCalculationSnapshot,
  calculationSnapshotIdentity,
  calculationSnapshotToJson,
  decodeCalculationSnapshot,
  parseCalculationSnapshot,
} from '../src/domain/calculation-snapshot.js';
import { computeChartData } from '../src/domain/chart-compute.js';
import { DEFAULT_RULERSHIP_CHOICE } from '../src/astrology/rulership.js';
import { EphemerisError, type EphemerisProvider } from '../src/ephemeris/types.js';
import { bodyDisplayName } from '../src/ui/astro-names.messages.js';
import { changedSettings } from '../src/ui/extended-settings-summary.js';
import type { BirthMomentInput } from '../src/time/types.js';
import { getEngine } from './engine-harness.js';

let engine: EphemerisProvider;
beforeAll(async () => {
  engine = await getEngine();
}, 60_000);

const MOMENT: BirthMomentInput = {
  civil: { year: 1990, month: 6, day: 15, hour: 14, minute: 30, second: 0 },
  coordinates: { latitude: 38.7478, longitude: -85.0672 },
};

describe('the labels of the seven dwarf bodies (#2286)', () => {
  it('each has an en and an nl name, a text code and a drawn-slot label, and no Unicode glyph', () => {
    for (const body of DWARF_OPT_IN_BODIES) {
      expect(bodyDisplayName(body.key, 'en'), body.key).toBe(body.name);
      expect(bodyDisplayName(body.key, 'nl'), body.key).toBe(body.name);
      expect(textSymbol('body', body.key), body.key).toMatch(/^[A-Z]{3}$/);
      expect(bodyGlyph(body.key)?.elements.join(''), body.key).toContain(textSymbol('body', body.key));
    }
  });
});

describe('the dwarf-body setting (#2286)', () => {
  it('is off by default: no setting, no summary entry, no extra body, the default snapshot identity unchanged', () => {
    expect(DEFAULT_EXTENDED_SETTINGS.dwarfBodies).toBeUndefined();
    expect(changedSettings(DEFAULT_EXTENDED_SETTINGS)).toEqual([]);
    expect(toChartCalculationOptions(DEFAULT_EXTENDED_SETTINGS)).not.toHaveProperty('includeBodies');
    const snapshot = buildCalculationSnapshot(DEFAULT_EXTENDED_SETTINGS, DEFAULT_RULERSHIP_CHOICE);
    expect(calculationSnapshotIdentity(snapshot)).toBe('v4-678ff471');
  });

  it('keeps only known keys, once each, in the list order, and none is the field absent', () => {
    expect(canonicalDwarfBodies(['nessus', 'eris', 'eris', 'orcus', 7])).toEqual(['eris', 'nessus']);
    const on = withDwarfBodies(DEFAULT_EXTENDED_SETTINGS, ['sedna', 'eris']);
    expect(on.dwarfBodies).toEqual(['eris', 'sedna']);
    expect(changedSettings(on)).toEqual(['dwarfBodies']);
    expect(withDwarfBodies(on, [])).toEqual(DEFAULT_EXTENDED_SETTINGS);
    expect(withDwarfBodies(on, ['orcus'])).not.toHaveProperty('dwarfBodies');
  });

  it('reaches the calculation as includeBodies and makes the body take part in aspects', () => {
    const options = toChartCalculationOptions(withDwarfBodies(DEFAULT_EXTENDED_SETTINGS, ['eris']));
    expect(options.includeBodies).toEqual(['eris']);
    expect(options.aspectsTo?.eris).toBe(true);
    expect(options.aspectsTo).not.toHaveProperty('sedna');
  });

  it('round-trips through a snapshot, and a bad value is refused by the strict decoder and dropped by the lenient one', () => {
    const settings = withDwarfBodies(DEFAULT_EXTENDED_SETTINGS, ['haumea', 'chariklo']);
    const snapshot = buildCalculationSnapshot(settings, DEFAULT_RULERSHIP_CHOICE);
    const json = calculationSnapshotToJson(snapshot);
    expect(parseCalculationSnapshot(json).settings.dwarfBodies).toEqual(['haumea', 'chariklo']);
    expect(decodeCalculationSnapshot(json).settings.dwarfBodies).toEqual(['haumea', 'chariklo']);
    const bad = { version: 4, settings: { dwarfBodies: ['eris', 'orcus'] }, rulership: 'modern' };
    expect(() => decodeCalculationSnapshot(bad)).toThrow();
    expect(parseCalculationSnapshot(bad).settings.dwarfBodies).toEqual(['eris']);
  });

  it('puts the chosen bodies in a real chart and leaves the default chart with the default bodies', async () => {
    const plain = await computeChartData(MOMENT, engine, toChartCalculationOptions(DEFAULT_EXTENDED_SETTINGS));
    // Two of the three Lilith models and one of the two node models are dropped from the 20 default bodies.
    expect(plain.positions).toHaveLength(BODIES.length - 3);
    const wider = await computeChartData(
      MOMENT,
      engine,
      toChartCalculationOptions(withDwarfBodies(DEFAULT_EXTENDED_SETTINGS, ['eris', 'chariklo'])),
    );
    expect(wider.positions).toHaveLength(plain.positions.length + 2);
  });
});

describe('a date outside 1800-2399 CE for an opt-in body (#2286)', () => {
  it('gives the engine range message for each of the seven, before and after the range, not a position', async () => {
    const before = await engine.julianDay(1799, 12, 31, 12);
    const after = await engine.julianDay(2400, 1, 2, 12);
    for (const body of DWARF_OPT_IN_BODIES) {
      for (const jd of [before, after]) {
        const attempt = engine.position(jd, body.id);
        await expect(attempt, body.key).rejects.toBeInstanceOf(EphemerisError);
        await expect(attempt, body.key).rejects.toThrow(/outside the shipped ephemeris range 1800-01-03 to 2399 CE/);
        await expect(attempt, body.key).rejects.toThrow(/refuses to compute with the reduced-accuracy fallback/);
      }
    }
  });

  it('refuses a whole chart that asks for an opt-in body outside the range', async () => {
    const early: BirthMomentInput = { ...MOMENT, civil: { ...MOMENT.civil, year: 1750 } };
    const options = toChartCalculationOptions(withDwarfBodies(DEFAULT_EXTENDED_SETTINGS, ['eris']));
    await expect(computeChartData(early, engine, options)).rejects.toThrow(/outside the shipped ephemeris range/);
  });
});
