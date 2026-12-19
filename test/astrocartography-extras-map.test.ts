/**
 * #2063 — the extra line kinds on the map: each is drawn, named in the legend and listed in the text equivalent
 * (#1371), and with none of them the map and its table are exactly the natal ones. Real engine, no mocks.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { acgExtraEntries } from '../src/chart/acg-extra-entries.js';
import { acgExtraKinds } from '../src/chart/acg-extra-lines.js';
import { renderAcgMapSvg, type AcgMapInput } from '../src/chart/acg-map.js';
import { computeAcgExtras } from '../src/domain/acg-extras.js';
import { computeAstrocartography, TRADITIONAL_ACG_BODY_IDS } from '../src/domain/astrocartography.js';
import type { EphemerisProvider } from '../src/ephemeris/types.js';
import type { BirthMomentInput } from '../src/time/types.js';
import { acgEquivalentRows } from '../src/ui/acg-map-equivalent.js';
import { acgMapLabels } from '../src/ui/acg-map-labels.js';
import { astrocartographyViewMessages } from '../src/ui/AstrocartographyView.messages.js';
import {
  chartChoiceErrors,
  DEFAULT_MAP_SETTINGS,
  extraLineCount,
  momentOfChoice,
  sameMapSettings,
} from '../src/ui/map-settings.js';
import { getEngine } from './engine-harness.js';

const NATAL: BirthMomentInput = {
  civil: { year: 1990, month: 6, day: 15, hour: 14, minute: 30, second: 0 },
  coordinates: { latitude: 38.7478, longitude: -85.0672 },
  offsetOverrideMinutes: -300,
};
const LINE_TYPES = ['MC', 'IC', 'AC', 'DC'] as const;

let engine: EphemerisProvider;
let base: AcgMapInput;
let withExtras: AcgMapInput;

beforeAll(async () => {
  engine = await getEngine();
  const data = await computeAstrocartography(NATAL, engine, { lineTypes: LINE_TYPES });
  base = { lines: data.lines, localSpaceLines: data.localSpaceLines, natalPlace: data.natalPlace };
  const transitJd = await engine.julianDayFromUtc(2026, 12, 19, 12, 0, 0);
  const extras = await computeAcgExtras(NATAL, engine, {
    bodies: TRADITIONAL_ACG_BODY_IDS,
    lineTypes: LINE_TYPES,
    transitJd,
    progressedTargetJd: transitJd,
    aspectKeys: ['conjunction', 'opposition'],
    midpoints: true,
    parans: true,
    zeniths: true,
    orbZones: true,
  });
  withExtras = { ...base, extras };
}, 60_000);

describe('the extra line kinds on the map (#2063)', () => {
  it('every setting is off by default, and the default chart is the natal chart', () => {
    expect(DEFAULT_MAP_SETTINGS.chart).toEqual({ kind: 'natal' });
    expect(extraLineCount(DEFAULT_MAP_SETTINGS)).toBe(0);
    expect(DEFAULT_MAP_SETTINGS.aspectKeys).toEqual(['conjunction', 'opposition']);
  });

  it('with no extras the map and its text equivalent are the natal ones', () => {
    const plain = renderAcgMapSvg(base, { labels: acgMapLabels('en') });
    const empty = renderAcgMapSvg({ ...base, extras: {} }, { labels: acgMapLabels('en') });
    expect(empty.markup).toBe(plain.markup);
    expect(acgEquivalentRows({ ...base, extras: {} }, 'en')).toEqual(acgEquivalentRows(base, 'en'));
  });

  it('draws every kind and names each in the legend', () => {
    const kinds = acgExtraKinds(withExtras.extras);
    expect(kinds).toEqual(['orbZone', 'transit', 'progressed', 'aspect', 'midpoint', 'paran', 'zenith', 'nadir']);
    const map = renderAcgMapSvg(withExtras, { labels: acgMapLabels('en') });
    for (const cls of [
      'acg-layer-transit',
      'acg-layer-progressed',
      'acg-extra-aspect',
      'acg-extra-midpoint',
      'acg-extra-paran',
      'acg-zenith',
      'acg-nadir',
    ]) {
      expect(map.markup).toContain(cls);
    }
    const t = astrocartographyViewMessages.en;
    for (const name of [
      t.extraTransit,
      t.extraProgressed,
      t.extraAspect,
      t.extraMidpoint,
      t.extraParan,
      t.extraZenith,
      t.extraNadir,
    ]) {
      expect(map.markup).toContain(`>${name}<`);
    }
  });

  it('the text equivalent has a row for every extra line and marker, in both languages, with unique keys', () => {
    const entries = acgExtraEntries(withExtras.extras);
    expect(entries.length).toBeGreaterThan(0);
    for (const locale of ['en', 'nl'] as const) {
      const rows = acgEquivalentRows(withExtras, locale);
      const baseRows = acgEquivalentRows(base, locale);
      expect(rows.length).toBe(baseRows.length + entries.length);
      expect(new Set(rows.map((row) => row.key)).size).toBe(rows.length);
      const t = astrocartographyViewMessages[locale];
      const shown = rows.map((row) => row.shownAs).join('\n');
      for (const name of [t.extraOrbZone, t.extraTransit, t.extraProgressed, t.extraZenith, t.extraNadir])
        expect(shown).toContain(name);
      expect(shown).toContain(t.aspectLineName('', '').trim().split(' ')[0] ?? '');
    }
    const groups = new Set(entries.map((entry) => entry.group));
    expect(groups).toEqual(
      new Set(['orbZone', 'transit', 'progressed', 'aspect', 'midpoint', 'paran', 'zenith', 'nadir']),
    );
  });

  it('a conjunction and an opposition to an angle that name the same places are one line with the other in `also`', () => {
    const aspect = withExtras.extras?.aspectLines ?? [];
    const keys = aspect.map((line) => `${line.body}-${line.angle}-${line.aspect}`);
    expect(new Set(keys).size).toBe(keys.length);
    // Four angles x two aspects is eight lines on paper; the IC conjunction is the MC opposition and the DC conjunction
    // the AC opposition, so each body has four distinct lines (two meridian, two horizon), each naming one other.
    const perBody = aspect.filter((line) => line.body === TRADITIONAL_ACG_BODY_IDS[0]);
    expect(perBody.map((line) => line.line.kind).sort()).toEqual(['AC', 'AC', 'MC', 'MC']);
    expect(perBody.every((line) => line.also.length === 1)).toBe(true);
  });
});

describe('the chart a map is drawn for (#2063)', () => {
  it('a typed moment is checked, and forms the moment the horary form forms', () => {
    const ok = { kind: 'moment', date: '2026-12-19', time: '14:30', latitude: '52,37', longitude: '4.89' } as const;
    expect(chartChoiceErrors(ok)).toEqual({});
    expect(momentOfChoice(ok)).toEqual({
      civil: { year: 2026, month: 12, day: 19, hour: 14, minute: 30, second: 0 },
      coordinates: { latitude: 52.37, longitude: 4.89 },
    });
    expect(chartChoiceErrors({ ...ok, date: '2026-02-30', time: '25:00', latitude: '91', longitude: 'x' })).toEqual({
      date: true,
      time: true,
      latitude: true,
      longitude: true,
    });
    expect(momentOfChoice({ ...ok, date: '2026-02-30' })).toBeUndefined();
  });

  it('settings that differ only in the chart are different settings', () => {
    expect(
      sameMapSettings(DEFAULT_MAP_SETTINGS, { ...DEFAULT_MAP_SETTINGS, chart: { kind: 'life-event', eventId: 'a' } }),
    ).toBe(false);
    expect(sameMapSettings(DEFAULT_MAP_SETTINGS, { ...DEFAULT_MAP_SETTINGS, zeniths: true })).toBe(false);
    expect(sameMapSettings(DEFAULT_MAP_SETTINGS, { ...DEFAULT_MAP_SETTINGS, aspectKeys: ['square'] })).toBe(false);
  });

  it('a map of a typed moment is the natal map computed for that moment', async () => {
    const horary: BirthMomentInput = {
      civil: { year: 2026, month: 3, day: 3, hour: 9, minute: 15, second: 0 },
      coordinates: { latitude: 52.37, longitude: 4.89 },
    };
    const choice = { kind: 'moment', date: '2026-03-03', time: '09:15', latitude: '52.37', longitude: '4.89' } as const;
    const typed = momentOfChoice(choice);
    expect(typed).toEqual(horary);
    if (typed === undefined) return;
    const fromChoice = await computeAstrocartography(typed, engine, { lineTypes: ['MC'] });
    const direct = await computeAstrocartography(horary, engine, { lineTypes: ['MC'] });
    expect(fromChoice.lines).toEqual(direct.lines);
    expect(fromChoice.natalPlace).toEqual({ latitude: 52.37, longitude: 4.89, altitude: 0 });
  });
});
