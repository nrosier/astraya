/**
 * Computes every lunar return chart within a period (#49): the Moon returns
 * to its exact natal longitude roughly every 27.3 days, far more often than
 * the Sun, so this returns a list rather than a single chart. Each return is
 * cast at a chosen location (defaulting to the birthplace, overridable).
 */
/**
 * @module lunar-returns
 * @purpose Computes every lunar return chart within a period (#49) — the Moon returns to its natal longitude roughly every 27.3 days, so this returns a list rather than one chart.
 * @conventions Each return is cast at a chosen location (default birthplace, overridable); contacts to the fixed natal chart use `fixedSubjects`/`subjectsFrom`, the same natal/transiting split other cross-chart modules use.
 * @exports computeLunarReturns, LunarReturnsData, LunarReturnChart, LunarReturnsOptions
 */
import { findCrossAspects, fixedSubjects, subjectsFrom, type Aspect, type OrbConfig } from '../astrology/aspects.js';
import { bodyIdsFor, type BodySetOptions, bodyById, type BodyCategory } from '../astrology/bodies.js';
import { lunarReturnsInPeriod } from '../astrology/solar-lunar-returns.js';
import { SE } from '../ephemeris/generated-constants.js';
import { julianDayFor } from '../time/julian.js';
import { resolveMoment } from '../time/resolve.js';
import type {
  BodyId,
  BodyPosition,
  EphemerisProvider,
  GeoPosition,
  HousePositions,
  HouseSystem,
  JulianDayUT,
  PolarMc,
  Zodiac,
} from '../ephemeris/types.js';
import type { BirthMomentInput } from '../time/types.js';

const DEFAULT_HOUSE_SYSTEM: HouseSystem = 'P';

function categoryOf(body: BodyId): BodyCategory {
  const definition = bodyById(body);
  if (definition === undefined) throw new Error(`unreachable: ${String(body)} is always one of BODIES`);
  return definition.category;
}

export interface LunarReturnsOptions extends BodySetOptions {
  /** The orbs the cross-chart aspects are found with (#590); the Extended settings' orbs when a chart is drawn from them. */
  readonly orbConfig?: OrbConfig;
  readonly place?: GeoPosition;
  readonly houseSystem?: HouseSystem;
  readonly zodiac?: Zodiac;
  /** The MC convention in polar regions (#2012), as the natal chart uses it; `towardsEquator` when omitted (#2161). */
  readonly polarMc?: PolarMc;
}

export interface LunarReturnChart {
  readonly returnJd: JulianDayUT;
  readonly place: GeoPosition;
  readonly positions: readonly BodyPosition[];
  readonly houses: HousePositions;
  /** Aspects between this return's positions and the fixed natal chart. */
  readonly contacts: readonly Aspect[];
}

export interface LunarReturnsData {
  readonly natalJd: JulianDayUT;
  readonly returns: readonly LunarReturnChart[];
}

export async function computeLunarReturns(
  natalMoment: BirthMomentInput,
  periodStartJd: JulianDayUT,
  periodEndJd: JulianDayUT,
  provider: EphemerisProvider,
  options: LunarReturnsOptions = {},
): Promise<LunarReturnsData> {
  const resolved = resolveMoment(natalMoment);
  const natalJd = await julianDayFor(provider, resolved);
  const positionOptions = options.zodiac === undefined ? undefined : { zodiac: options.zodiac };

  const natalPositions = await provider.positions(natalJd, bodyIdsFor(options), positionOptions);
  const natalMoon = natalPositions.find((position) => position.body === SE.SE_MOON);
  if (natalMoon === undefined) throw new Error('unreachable: the ephemeris returned no position for the Moon');
  const natalMoonLongitude = natalMoon.longitude;

  const returnJds = await lunarReturnsInPeriod(
    provider,
    natalMoonLongitude,
    periodStartJd,
    periodEndJd,
    options.zodiac,
  );
  const place: GeoPosition = options.place ?? { ...natalMoment.coordinates, altitude: 0 };
  const houseSystem = options.houseSystem ?? DEFAULT_HOUSE_SYSTEM;
  const natalSide = fixedSubjects(natalPositions, categoryOf);

  const returns = await Promise.all(
    returnJds.map(async (returnJd): Promise<LunarReturnChart> => {
      const [positions, houses] = await Promise.all([
        provider.positions(returnJd, bodyIdsFor(options), positionOptions),
        provider.houses(returnJd, place, houseSystem, options.zodiac, options.polarMc),
      ]);
      const contacts = findCrossAspects(subjectsFrom(positions, categoryOf), natalSide, options.orbConfig);
      return { returnJd, place, positions, houses, contacts };
    }),
  );

  return { natalJd, returns };
}
