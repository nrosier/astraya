/**
 * #2063 — the extra Astrocartography line kinds, on the real Swiss Ephemeris (no mocks):
 *   - a transit layer at the natal moment is the natal line set, and a later date moves the lines;
 *   - a progressed layer uses the Progressions screen's secondary progression (same day, same Naibod method);
 *   - a paran latitude is a row of the paran table (`fixedStarParanRows`) when the table is read at that latitude;
 *   - a zenith point has the body's declination as its latitude and its MC line's longitude, the nadir its IC line's;
 *   - an aspect-to-angle line is the line of the ecliptic point the aspect names, and conjunction/opposition are the
 *     default; a midpoint line is the line of the shorter-arc midpoint.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { eclipticToEquatorial } from '../src/astrology/primary-directions.js';
import { armcAtAngle } from '../src/astrology/fixed-stars.js';
import { DEFAULT_ACG_ASPECT_KEYS, paranLatitudes } from '../src/astrology/acg-extras.js';
import { DEFAULT_ORB_CONFIG, orbForPoint } from '../src/astrology/aspects.js';
import { bodyById } from '../src/astrology/bodies.js';
import { midpointOf } from '../src/astrology/midpoints.js';
import { computeAcgExtras, layerAtJd } from '../src/domain/acg-extras.js';
import { computeAstrocartography, TRADITIONAL_ACG_BODY_IDS } from '../src/domain/astrocartography.js';
import { computeChartData } from '../src/domain/chart-compute.js';
import { fixedStarParanRows } from '../src/domain/chart-tables.js';
import { computeSecondaryProgression } from '../src/domain/secondary-progression.js';
import { SE } from '../src/ephemeris/generated-constants.js';
import type { EphemerisProvider } from '../src/ephemeris/types.js';
import type { BirthMomentInput } from '../src/time/types.js';
import { julianDayFor } from '../src/time/julian.js';
import { resolveMoment } from '../src/time/resolve.js';
import { getEngine } from './engine-harness.js';

const NATAL: BirthMomentInput = {
  civil: { year: 1990, month: 6, day: 15, hour: 14, minute: 30, second: 0 },
  coordinates: { latitude: 38.7478, longitude: -85.0672 },
  offsetOverrideMinutes: -300,
};
const LINE_TYPES = ['MC', 'IC', 'AC', 'DC'] as const;

let engine: EphemerisProvider;
let natalJd: number;

beforeAll(async () => {
  engine = await getEngine();
  natalJd = await julianDayFor(engine, resolveMoment(NATAL));
}, 60_000);

describe('cyclocartography (#2063)', () => {
  it('a transit layer at the natal moment is the natal line set, line for line', async () => {
    const natal = await computeAstrocartography(NATAL, engine, { lineTypes: LINE_TYPES });
    const layer = await layerAtJd(engine, natalJd, TRADITIONAL_ACG_BODY_IDS, LINE_TYPES);
    expect(layer).toEqual(natal.lines);
  });

  it('a transit layer on a later date moves the meridian lines by the bodies\u2019 motion', async () => {
    const later = await engine.julianDayFromUtc(2026, 12, 19, 12, 0, 0);
    const natal = await computeAstrocartography(NATAL, engine, { lineTypes: ['MC'], bodies: [SE.SE_SATURN] });
    const layer = await layerAtJd(engine, later, [SE.SE_SATURN], ['MC']);
    const natalMc = natal.lines[0];
    const transitMc = layer[0];
    expect(natalMc?.kind).toBe('MC');
    expect(transitMc?.kind).toBe('MC');
    if (natalMc?.kind !== 'MC' || transitMc?.kind !== 'MC') return;
    expect(transitMc.longitude).not.toBeCloseTo(natalMc.longitude, 0);
  });

  it('the transit layer through computeAcgExtras matches layerAtJd', async () => {
    const jd = await engine.julianDayFromUtc(2026, 12, 19, 12, 0, 0);
    const extras = await computeAcgExtras(NATAL, engine, {
      bodies: [SE.SE_SUN, SE.SE_MOON],
      lineTypes: LINE_TYPES,
      transitJd: jd,
    });
    expect(extras.layers).toHaveLength(1);
    expect(extras.layers?.[0]?.layer).toBe('transit');
    expect(extras.layers?.[0]?.lines).toEqual(await layerAtJd(engine, jd, [SE.SE_SUN, SE.SE_MOON], LINE_TYPES));
  });

  it('a progressed layer reads the progressed bodies at the Progressions screen\u2019s progressed day, Naibod MC method', async () => {
    const target = await engine.julianDayFromUtc(2026, 12, 19, 12, 0, 0);
    const progression = await computeSecondaryProgression(NATAL, target, engine, { mcMethod: 'naibod' });
    const extras = await computeAcgExtras(NATAL, engine, {
      bodies: [SE.SE_SUN],
      lineTypes: ['MC'],
      progressedTargetJd: target,
    });
    const layer = extras.layers?.[0];
    expect(layer?.layer).toBe('progressed');
    expect(layer?.jd).toBe(progression.progressedJd);
    // The progressed Sun's MC line is its right ascension less the progressed ARMC at longitude 0.
    const [sun] = await engine.positions(progression.progressedJd, [SE.SE_SUN], { equatorial: true });
    const armc0 = (((progression.houses.armc - NATAL.coordinates.longitude) % 360) + 360) % 360;
    const expected = (((((sun?.longitude ?? 0) - armc0 + 540) % 360) + 360) % 360) - 180;
    const line = layer?.lines[0];
    expect(line?.kind).toBe('MC');
    if (line?.kind === 'MC') expect(line.longitude).toBeCloseTo(expected, 6);
  });

  it('a progressed layer drawn for the natal day itself is the natal map', async () => {
    const extras = await computeAcgExtras(NATAL, engine, {
      bodies: TRADITIONAL_ACG_BODY_IDS,
      lineTypes: ['MC', 'IC'],
      progressedTargetJd: natalJd,
    });
    const natal = await computeAstrocartography(NATAL, engine, { lineTypes: ['MC', 'IC'] });
    const progressed = extras.layers?.[0]?.lines ?? [];
    expect(progressed).toHaveLength(natal.lines.length);
    progressed.forEach((line, index) => {
      const base = natal.lines[index];
      if (line.kind === 'MC' || line.kind === 'IC') {
        expect(base?.kind).toBe(line.kind);
        if (base?.kind === line.kind) expect(line.longitude).toBeCloseTo(base.longitude, 4);
      }
    });
  });
});

describe('paran latitude lines (#2063)', () => {
  it('every paran latitude is a row of the Placements paran table when the table is read at that latitude', async () => {
    const data = await computeChartData(NATAL, engine, { paranStars: true });
    const points = data.paranPoints;
    expect(points).toBeDefined();
    if (points === undefined) return;
    const sun = points.bodies.get(SE.SE_SUN);
    const venus = points.bodies.get(SE.SE_VENUS);
    const mars = points.bodies.get(SE.SE_MARS);
    const jupiter = points.bodies.get(SE.SE_JUPITER);
    expect(sun !== undefined && venus !== undefined && mars !== undefined && jupiter !== undefined).toBe(true);
    if (sun === undefined || venus === undefined || mars === undefined || jupiter === undefined) return;

    const pairs = [
      [SE.SE_SUN, sun, SE.SE_VENUS, venus],
      [SE.SE_MARS, mars, SE.SE_JUPITER, jupiter],
      [SE.SE_VENUS, venus, SE.SE_MARS, mars],
    ] as const;
    let checked = 0;
    for (const [bodyA, pointsA, bodyB, pointsB] of pairs) {
      for (const line of paranLatitudes(bodyA, pointsA, bodyB, pointsB)) {
        const atLatitude = { ...data, paranPoints: { ...points, latitude: line.latitude } };
        const rows = fixedStarParanRows(atLatitude, {
          fixedStarParans: { orb: 0.01, events: [line.eventA, line.eventB] },
        });
        const keyA = rows.find((row) => row.firstBodyKey !== undefined);
        expect(keyA).toBeDefined();
        const match = rows.find(
          (row) =>
            row.starEvent === line.eventA &&
            row.bodyEvent === line.eventB &&
            row.orb <= 0.01 &&
            row.firstBodyKey !== undefined,
        );
        expect(match).toBeDefined();
        checked += 1;
      }
    }
    // Three planet pairs at a mid-northern latitude cross somewhere between the poles; if none did the check proved nothing.
    expect(checked).toBeGreaterThan(0);
  });

  it('two meridian events (culminating and anti-culminating) give no latitude line, as they do not depend on latitude', () => {
    const point = { rightAscension: 10, declination: 5 };
    const other = { rightAscension: 10, declination: -3 };
    const lines = paranLatitudes(SE.SE_SUN, { culminating: point }, SE.SE_MOON, { culminating: other });
    expect(lines).toEqual([]);
  });

  it('the domain layer builds paran lines from the table\u2019s own points, for the paran bodies only', async () => {
    const extras = await computeAcgExtras(NATAL, engine, {
      bodies: [SE.SE_SUN, SE.SE_MOON, SE.SE_MEAN_NODE],
      lineTypes: LINE_TYPES,
      parans: true,
    });
    for (const line of extras.paranLines ?? []) {
      expect([line.bodyA, line.bodyB]).not.toContain(SE.SE_MEAN_NODE);
      expect(line.latitude).toBeGreaterThanOrEqual(-85);
      expect(line.latitude).toBeLessThanOrEqual(85);
    }
  });
});

describe('zenith and nadir points (#2063)', () => {
  it('the zenith is at the body\u2019s declination and its MC line\u2019s longitude; the nadir is the opposite point', async () => {
    const natal = await computeAstrocartography(NATAL, engine, { lineTypes: ['MC', 'IC'] });
    const extras = await computeAcgExtras(NATAL, engine, {
      bodies: TRADITIONAL_ACG_BODY_IDS,
      lineTypes: ['MC', 'IC'],
      zeniths: true,
    });
    const equatorial = await engine.positions(natalJd, TRADITIONAL_ACG_BODY_IDS, { equatorial: true });
    expect(extras.zeniths).toHaveLength(TRADITIONAL_ACG_BODY_IDS.length);
    for (const zenith of extras.zeniths ?? []) {
      const declination = equatorial.find((position) => position.body === zenith.body)?.latitude;
      const mc = natal.lines.find((line) => line.kind === 'MC' && line.body === zenith.body);
      const ic = natal.lines.find((line) => line.kind === 'IC' && line.body === zenith.body);
      expect(declination).toBeDefined();
      expect(zenith.declination).toBe(declination);
      expect(zenith.zenith.latitude).toBe(declination);
      expect(mc?.kind === 'MC' ? zenith.zenith.longitude : NaN).toBeCloseTo(mc?.kind === 'MC' ? mc.longitude : 0, 9);
      expect(zenith.nadir.latitude).toBe(-(declination ?? 0));
      expect(ic?.kind === 'IC' ? zenith.nadir.longitude : NaN).toBeCloseTo(ic?.kind === 'IC' ? ic.longitude : 0, 9);
    }
  });

  it('a place at the zenith latitude on the MC line has the body at altitude 90 at culmination', async () => {
    const extras = await computeAcgExtras(NATAL, engine, { bodies: [SE.SE_SUN], lineTypes: ['MC'], zeniths: true });
    const zenith = extras.zeniths?.[0];
    expect(zenith).toBeDefined();
    if (zenith === undefined) return;
    const place = { latitude: zenith.zenith.latitude, longitude: zenith.zenith.longitude, altitude: 0 };
    const [sun] = await engine.positions(natalJd, [SE.SE_SUN], { equatorial: true });
    const horizontal = await engine.azimuthAltitude(
      natalJd,
      { longitude: sun?.longitude ?? 0, latitude: sun?.latitude ?? 0 },
      place,
      { equatorial: true },
    );
    // True altitude, geometric: the Sun is within a fraction of a degree of the zenith there (topocentric parallax aside).
    expect(horizontal.altitude).toBeGreaterThan(89.9);
  });
});

describe('aspect-to-angle and midpoint lines (#2063)', () => {
  it('only conjunction and opposition are the default aspects', () => {
    expect(DEFAULT_ACG_ASPECT_KEYS).toEqual(['conjunction', 'opposition']);
  });

  it('a conjunction to the MC is the body\u2019s own ecliptic point, whose MC line has the ecliptic right ascension', async () => {
    const extras = await computeAcgExtras(NATAL, engine, {
      bodies: [SE.SE_VENUS],
      lineTypes: LINE_TYPES,
      aspectKeys: ['conjunction'],
    });
    const mc = extras.aspectLines?.find((line) => line.angle === 'MC');
    expect(mc?.aspect).toBe('conjunction');
    const [ecliptic] = await engine.positions(natalJd, [SE.SE_VENUS]);
    const obliquity = await engine.obliquity(natalJd);
    const armc0 = (await engine.houses(natalJd, { latitude: 0, longitude: 0, altitude: 0 }, 'P')).armc;
    const point = eclipticToEquatorial(ecliptic?.longitude ?? 0, 0, obliquity);
    const armc = armcAtAngle(point, 0, 'culminating') ?? 0;
    const expected = ((((armc - armc0 + 540) % 360) + 360) % 360) - 180;
    expect(mc?.line.kind).toBe('MC');
    if (mc?.line.kind === 'MC') expect(mc.line.longitude).toBeCloseTo(expected, 9);
  });

  it('a non-default aspect gives a line on each side of the body, and a missing key gives none', async () => {
    const square = await computeAcgExtras(NATAL, engine, {
      bodies: [SE.SE_SUN],
      lineTypes: LINE_TYPES,
      aspectKeys: ['square', 'no-such-aspect'],
    });
    expect(square.aspectLines?.filter((line) => line.angle === 'MC').map((line) => line.direction)).toEqual([1, -1]);
    expect(new Set(square.aspectLines?.map((line) => line.aspect))).toEqual(new Set(['square']));
  });

  it('a midpoint line is the line of the shorter-arc midpoint of the two ecliptic longitudes', async () => {
    const extras = await computeAcgExtras(NATAL, engine, {
      bodies: [SE.SE_SUN, SE.SE_MOON],
      lineTypes: ['MC'],
      midpoints: true,
    });
    expect(extras.midpointLines).toHaveLength(1);
    const [sun, moon] = await engine.positions(natalJd, [SE.SE_SUN, SE.SE_MOON]);
    expect(extras.midpointLines?.[0]?.midpoint).toBeCloseTo(midpointOf(sun?.longitude ?? 0, moon?.longitude ?? 0), 9);
  });

  it('with every option absent the extras are empty', async () => {
    expect(await computeAcgExtras(NATAL, engine, { bodies: TRADITIONAL_ACG_BODY_IDS, lineTypes: LINE_TYPES })).toEqual(
      {},
    );
  });
});

describe('orb zones (#2063)', () => {
  it('each zone is as wide as the body\u2019s own aspect orb (orbForPoint, no number of its own), and its edges are the lines at longitude minus and plus that orb', async () => {
    const extras = await computeAcgExtras(NATAL, engine, {
      bodies: [SE.SE_SUN, SE.SE_SATURN],
      lineTypes: ['MC', 'AC'],
      orbZones: true,
    });
    const zones = extras.orbZones ?? [];
    expect(zones).toHaveLength(4);
    const positions = await engine.positions(natalJd, [SE.SE_SUN, SE.SE_SATURN]);
    const obliquity = await engine.obliquity(natalJd);
    const armc0 = (await engine.houses(natalJd, { latitude: 0, longitude: 0, altitude: 0 }, 'P')).armc;
    for (const zone of zones) {
      const definition = bodyById(zone.body);
      const expectedOrb = orbForPoint(
        'conjunction',
        { key: definition?.key, category: definition?.category ?? 'planet' },
        DEFAULT_ORB_CONFIG,
      ).allowedOrb;
      expect(zone.orb).toBe(expectedOrb);
      expect(zone.orb).toBeGreaterThan(0);
      if (zone.kind !== 'MC') continue;
      const longitude = positions.find((position) => position.body === zone.body)?.longitude ?? 0;
      for (const [edge, sign] of [
        [zone.from, -1],
        [zone.to, 1],
      ] as const) {
        const point = eclipticToEquatorial(longitude + sign * zone.orb, 0, obliquity);
        const armc = armcAtAngle(point, 0, 'culminating') ?? 0;
        const expected = ((((armc - armc0 + 540) % 360) + 360) % 360) - 180;
        expect(edge.kind).toBe('MC');
        if (edge.kind === 'MC') expect(edge.longitude).toBeCloseTo(expected, 9);
      }
    }
  });

  it('the body\u2019s own MC line lies between the two edges of its zone', async () => {
    const natal = await computeAstrocartography(NATAL, engine, { lineTypes: ['MC'], bodies: [SE.SE_VENUS] });
    const extras = await computeAcgExtras(NATAL, engine, { bodies: [SE.SE_VENUS], lineTypes: ['MC'], orbZones: true });
    const zone = extras.orbZones?.[0];
    const own = natal.lines[0];
    expect(zone?.from.kind === 'MC' && zone.to.kind === 'MC' && own?.kind === 'MC').toBe(true);
    if (zone?.from.kind !== 'MC' || zone.to.kind !== 'MC' || own?.kind !== 'MC') return;
    // Longitudes grow eastward as the ecliptic point grows, up to the antimeridian wrap.
    const span = (((zone.to.longitude - zone.from.longitude) % 360) + 360) % 360;
    const offset = (((own.longitude - zone.from.longitude) % 360) + 360) % 360;
    expect(span).toBeGreaterThan(0);
    expect(offset).toBeGreaterThan(0);
    expect(offset).toBeLessThan(span);
  });

  it('a wider orb scale gives wider zones, and the zones are absent unless asked for', async () => {
    const narrow = await computeAcgExtras(NATAL, engine, { bodies: [SE.SE_MARS], lineTypes: ['MC'], orbZones: true });
    const wide = await computeAcgExtras(NATAL, engine, {
      bodies: [SE.SE_MARS],
      lineTypes: ['MC'],
      orbZones: true,
      orbConfig: { ...DEFAULT_ORB_CONFIG, scalePercent: 50 },
    });
    expect(wide.orbZones?.[0]?.orb).toBeCloseTo((narrow.orbZones?.[0]?.orb ?? 0) * 1.5, 9);
    expect(
      (await computeAcgExtras(NATAL, engine, { bodies: [SE.SE_MARS], lineTypes: ['MC'] })).orbZones,
    ).toBeUndefined();
  });
});
