/**
 * The polar MC convention (#2012) carried through secondary and minor progressions (#2099, audit A-01), on the real
 * Swiss Ephemeris engine. At age zero the progressed angles and cusps must equal the natal chart's under both
 * conventions, for every MC method. Fixture: Tromso, where Regiomontanus has a polar MC choice.
 */
import { describe, expect, it } from 'vitest';
import type { ProgressedMcMethod } from '../src/astrology/progressions.js';
import { computeChartData } from '../src/domain/chart-compute.js';
import { computeMinorProgression } from '../src/domain/minor-progression.js';
import { computeSecondaryProgression } from '../src/domain/secondary-progression.js';
import type { HousePositions, HouseSystem, PolarMc } from '../src/ephemeris/types.js';
import { julianDayFor } from '../src/time/julian.js';
import { resolveMoment } from '../src/time/resolve.js';
import type { BirthMomentInput } from '../src/time/types.js';
import { arcsecondsBetween, getEngine } from './engine-harness.js';

const MOMENT: BirthMomentInput = {
  civil: { year: 2026, month: 9, day: 22, hour: 15, minute: 0, second: 0 },
  coordinates: { latitude: 69.6492, longitude: 18.9553 },
  offsetOverrideMinutes: 0,
};

const TOWARDS_EQUATOR_MC = 247.258902;
const ABOVE_HORIZON_MC = 67.258902;

function expectSameFrame(actual: HousePositions, natal: HousePositions): void {
  expect(actual.system).toBe(natal.system);
  expect(arcsecondsBetween(actual.ascendant, natal.ascendant)).toBeLessThanOrEqual(1);
  expect(arcsecondsBetween(actual.midheaven, natal.midheaven)).toBeLessThanOrEqual(1);
  for (let index = 1; index <= 12; index += 1) {
    expect(arcsecondsBetween(actual.cusps[index] ?? Number.NaN, natal.cusps[index] ?? Number.NaN)).toBeLessThanOrEqual(
      1,
    );
  }
}

describe('progressions carry the polar MC convention (#2099)', () => {
  it('pins the fixture: Regiomontanus MC is 247.258902 towards equator and 67.258902 above horizon (audit A-01)', async () => {
    const engine = await getEngine();
    const towards = await computeChartData(MOMENT, engine, { houseSystem: 'R', polarMc: 'towardsEquator' });
    const above = await computeChartData(MOMENT, engine, { houseSystem: 'R', polarMc: 'aboveHorizon' });
    expect(towards.houses.midheaven).toBeCloseTo(TOWARDS_EQUATOR_MC, 5);
    expect(above.houses.midheaven).toBeCloseTo(ABOVE_HORIZON_MC, 5);
  });

  const systems: readonly HouseSystem[] = ['R', 'C', 'P'];
  const conventions: readonly PolarMc[] = ['towardsEquator', 'aboveHorizon'];
  const methods: readonly ProgressedMcMethod[] = ['quotidian', 'naibod', 'solarArc', 'naibodRa', 'solarArcRa'];
  const cases = systems.flatMap((system) =>
    conventions.flatMap((polarMc) => methods.map((mcMethod) => [system, polarMc, mcMethod] as const)),
  );

  it.each(cases)(
    '%s / %s / %s: age-zero progressed angles and cusps equal the natal chart',
    async (houseSystem, polarMc, mcMethod) => {
      const engine = await getEngine();
      const natalJd = await julianDayFor(engine, resolveMoment(MOMENT));
      const natal = await computeChartData(MOMENT, engine, { houseSystem, polarMc });
      const progressed = await computeSecondaryProgression(MOMENT, natalJd, engine, {
        houseSystem,
        polarMc,
        mcMethod,
      });
      expectSameFrame(progressed.houses, natal.houses);
    },
  );

  it("quotidian under aboveHorizon no longer returns the towards-equator MC (the audit's 247.258902)", async () => {
    const engine = await getEngine();
    const natalJd = await julianDayFor(engine, resolveMoment(MOMENT));
    const progressed = await computeSecondaryProgression(MOMENT, natalJd, engine, {
      houseSystem: 'R',
      polarMc: 'aboveHorizon',
      mcMethod: 'quotidian',
    });
    expect(arcsecondsBetween(progressed.houses.midheaven, TOWARDS_EQUATOR_MC)).toBeGreaterThan(3600);
  });

  it.each(['tertiary', 'minor'] as const)('minor progression at age zero keeps the polar MC (%s)', async (method) => {
    const engine = await getEngine();
    const natalJd = await julianDayFor(engine, resolveMoment(MOMENT));
    const natal = await computeChartData(MOMENT, engine, { houseSystem: 'R', polarMc: 'aboveHorizon' });
    const progressed = await computeMinorProgression(method, MOMENT, natalJd, engine, {
      houseSystem: 'R',
      polarMc: 'aboveHorizon',
    });
    expect(progressed.progressedJd).toBe(natalJd);
    expectSameFrame(progressed.houses, natal.houses);
  });
});
