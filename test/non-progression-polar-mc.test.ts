/**
 * The polar MC convention (#2012) carried through the solar arc, return, demibirthday, profection and electional house
 * calls (#2161, follow-up to #2099), on the real Swiss Ephemeris engine. Owner decision on #2161: these charts use the
 * person's polar MC setting, so they match the natal chart. Fixture: Tromso, where Regiomontanus has a polar MC choice.
 */
import { describe, expect, it } from 'vitest';
import { electionSnapshots } from '../src/astrology/electional.js';
import { computeChartDataAtJd } from '../src/domain/chart-compute.js';
import { computeDemibirthday } from '../src/domain/demibirthday.js';
import { computeLunarReturns } from '../src/domain/lunar-returns.js';
import { computePlanetaryReturn } from '../src/domain/planetary-return.js';
import { computeProfections } from '../src/domain/profections.js';
import { computeProgressedLunarReturn } from '../src/domain/progressed-lunar-return.js';
import { computeSolarArcDirections } from '../src/domain/solar-arc-directions.js';
import { computeSolarReturn } from '../src/domain/solar-return.js';
import { computeSolarReturnChart } from '../src/domain/return-chart.js';
import { SE } from '../src/ephemeris/generated-constants.js';
import type { EphemerisProvider, GeoPosition, HousePositions, PolarMc } from '../src/ephemeris/types.js';
import { julianDayFor } from '../src/time/julian.js';
import { resolveMoment } from '../src/time/resolve.js';
import type { BirthMomentInput } from '../src/time/types.js';
import { arcsecondsBetween, getEngine } from './engine-harness.js';

const MOMENT: BirthMomentInput = {
  civil: { year: 1990, month: 9, day: 22, hour: 15, minute: 0, second: 0 },
  coordinates: { latitude: 69.6492, longitude: 18.9553 },
  offsetOverrideMinutes: 0,
};
const PLACE: GeoPosition = { ...MOMENT.coordinates, altitude: 0 };
const OPTIONS = { houseSystem: 'R' } as const;
const ABOVE: PolarMc = 'aboveHorizon';

/** Wraps the engine and records the `polarMc` argument of every `houses` call. */
function spied(engine: EphemerisProvider): { provider: EphemerisProvider; polarMcs: (PolarMc | undefined)[] } {
  const polarMcs: (PolarMc | undefined)[] = [];
  const provider = new Proxy(engine, {
    get(target, property) {
      if (property === 'houses') {
        return (...args: Parameters<EphemerisProvider['houses']>) => {
          polarMcs.push(args[4]);
          return target.houses(...args);
        };
      }
      const value: unknown = Reflect.get(target, property);
      return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(target) : value;
    },
  });
  return { provider, polarMcs };
}

async function expectPolarFrame(
  engine: EphemerisProvider,
  houses: HousePositions,
  jd: number,
  place: GeoPosition,
): Promise<void> {
  const above = await engine.houses(jd, place, 'R', undefined, ABOVE);
  const towards = await engine.houses(jd, place, 'R', undefined, 'towardsEquator');
  expect(arcsecondsBetween(houses.midheaven, above.midheaven)).toBeLessThanOrEqual(1);
  expect(arcsecondsBetween(houses.midheaven, towards.midheaven)).toBeGreaterThan(3600);
}

function expectAllAbove(polarMcs: readonly (PolarMc | undefined)[]): void {
  expect(polarMcs.length).toBeGreaterThan(0);
  expect(polarMcs.every((polarMc) => polarMc === ABOVE)).toBe(true);
}

describe('non-progression charts carry the polar MC convention (#2161)', () => {
  it('solar return houses follow the person setting, and the default is unchanged', async () => {
    const engine = await getEngine();
    const above = await computeSolarReturn(MOMENT, 2015, engine, { ...OPTIONS, polarMc: ABOVE });
    await expectPolarFrame(engine, above.houses, above.returnJd, above.place);
    const plain = await computeSolarReturn(MOMENT, 2015, engine, OPTIONS);
    const towards = await computeSolarReturn(MOMENT, 2015, engine, { ...OPTIONS, polarMc: 'towardsEquator' });
    expect(plain.houses.midheaven).toBe(towards.houses.midheaven);
  });

  it('solar return chart forwards polarMc to the chart it draws', async () => {
    const engine = await getEngine();
    const result = await computeSolarReturnChart(MOMENT, 2015, engine, { ...OPTIONS, polarMc: ABOVE });
    const chart = await computeChartDataAtJd(result.returnJd, result.place, engine, { ...OPTIONS, polarMc: ABOVE });
    expect(arcsecondsBetween(result.chart.houses.midheaven, chart.houses.midheaven)).toBeLessThanOrEqual(1);
    await expectPolarFrame(engine, result.chart.houses, result.returnJd, result.place);
  });

  it('demibirthday houses follow the person setting', async () => {
    const engine = await getEngine();
    const spy = spied(engine);
    const data = await computeDemibirthday(MOMENT, 2015, spy.provider, { ...OPTIONS, polarMc: ABOVE });
    expectAllAbove(spy.polarMcs);
    const above = await engine.houses(data.demibirthdayJd, data.place, 'R', undefined, ABOVE);
    expect(arcsecondsBetween(data.houses.midheaven, above.midheaven)).toBeLessThanOrEqual(1);
  });

  it('lunar, progressed lunar and planetary returns forward polarMc to their house call', async () => {
    const engine = await getEngine();
    const natalJd = await julianDayFor(engine, resolveMoment(MOMENT));
    const options = { ...OPTIONS, polarMc: ABOVE };

    const lunar = spied(engine);
    const lunarData = await computeLunarReturns(MOMENT, natalJd + 3650, natalJd + 3680, lunar.provider, options);
    expect(lunarData.returns.length).toBeGreaterThan(0);
    expectAllAbove(lunar.polarMcs);

    const progressed = spied(engine);
    await computeProgressedLunarReturn(MOMENT, natalJd + 3650, progressed.provider, options);
    expectAllAbove(progressed.polarMcs);

    const planetary = spied(engine);
    const planetaryData = await computePlanetaryReturn(
      MOMENT,
      SE.SE_JUPITER,
      natalJd + 3650,
      planetary.provider,
      options,
    );
    expectAllAbove(planetary.polarMcs);
    const above = await engine.houses(planetaryData.returnJd, planetaryData.place, 'R', undefined, ABOVE);
    expect(arcsecondsBetween(planetaryData.houses.midheaven, above.midheaven)).toBeLessThanOrEqual(1);
  });

  it('solar arc directions at age zero equal the natal frame under aboveHorizon, for every arc kind', async () => {
    const engine = await getEngine();
    const natalJd = await julianDayFor(engine, resolveMoment(MOMENT));
    const natal = await engine.houses(natalJd, PLACE, 'R', undefined, ABOVE);
    for (const arcKind of ['solar', 'ascendant', 'vertex'] as const) {
      const data = await computeSolarArcDirections(MOMENT, natalJd, engine, { ...OPTIONS, polarMc: ABOVE, arcKind });
      expect(arcsecondsBetween(data.houses.midheaven, natal.midheaven)).toBeLessThanOrEqual(1);
      expect(arcsecondsBetween(data.houses.ascendant, natal.ascendant)).toBeLessThanOrEqual(1);
    }
  });

  it('forwards polarMc to every house call of profections, solar arc angles and electional charts', async () => {
    const engine = await getEngine();
    const natalJd = await julianDayFor(engine, resolveMoment(MOMENT));

    const profections = spied(engine);
    await computeProfections(MOMENT, natalJd + 4000, profections.provider, { ...OPTIONS, polarMc: ABOVE });
    expect(profections.polarMcs).toEqual([ABOVE]);

    const arc = spied(engine);
    await computeSolarArcDirections(MOMENT, natalJd + 4000, arc.provider, {
      ...OPTIONS,
      polarMc: ABOVE,
      arcKind: 'ascendant',
    });
    expect(arc.polarMcs.length).toBeGreaterThan(0);
    expect(arc.polarMcs.every((polarMc) => polarMc === ABOVE)).toBe(true);

    const election = spied(engine);
    await electionSnapshots(election.provider, PLACE, natalJd, natalJd + 0.1, { ...OPTIONS, polarMc: ABOVE });
    expect(election.polarMcs.length).toBeGreaterThan(0);
    expect(election.polarMcs.every((polarMc) => polarMc === ABOVE)).toBe(true);
  });

  it('leaves the default untouched: no polarMc is sent when none is given', async () => {
    const engine = await getEngine();
    const natalJd = await julianDayFor(engine, resolveMoment(MOMENT));
    const profections = spied(engine);
    await computeProfections(MOMENT, natalJd + 4000, profections.provider, OPTIONS);
    expect(profections.polarMcs).toEqual([undefined]);
  });
});
