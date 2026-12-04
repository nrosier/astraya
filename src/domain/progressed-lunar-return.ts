/**
 * Computes the progressed lunar return chart for a target date (#50): the
 * most recent moment the real (transiting) Moon crossed the position of the
 * secondary-progressed Moon as of that date. Marks the start of the current
 * "progressed lunar month" — a finer-grained cycle than the year-scale
 * secondary progression itself, used the way a solar return chart is used
 * but roughly monthly instead of yearly.
 */
/**
 * @module progressed-lunar-return
 * @purpose Computes the progressed lunar return chart for a target date (#50): the most recent moment the real transiting Moon crossed the secondary-progressed Moon's position as of that date.
 * @conventions Marks the start of the current "progressed lunar month", a finer-grained cycle than year-scale secondary progression, used the way a solar return chart is used but roughly monthly; contacts to the fixed natal chart use `fixedSubjects`/`subjectsFrom`.
 * @exports computeProgressedLunarReturn, ProgressedLunarReturnData, ProgressedLunarReturnOptions
 */
import { findCrossAspects, fixedSubjects, subjectsFrom, type Aspect, type OrbConfig } from '../astrology/aspects.js';
import { bodyIdsFor, type BodySetOptions, bodyById, type BodyCategory } from '../astrology/bodies.js';
import { progressedMoonLongitude, progressedLunarReturnOnOrBefore } from '../astrology/planetary-returns.js';
import { julianDayFor } from '../time/julian.js';
import { resolveMoment } from '../time/resolve.js';
import type {
  BodyId,
  BodyPosition,
  Degrees,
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

export interface ProgressedLunarReturnOptions extends BodySetOptions {
  /** The orbs the cross-chart aspects are found with (#590); the Extended settings' orbs when a chart is drawn from them. */
  readonly orbConfig?: OrbConfig;
  readonly place?: GeoPosition;
  readonly houseSystem?: HouseSystem;
  readonly zodiac?: Zodiac;
  /** The MC convention in polar regions (#2012), as the natal chart uses it; `towardsEquator` when omitted (#2161). */
  readonly polarMc?: PolarMc;
}

export interface ProgressedLunarReturnData {
  readonly natalJd: JulianDayUT;
  readonly targetJd: JulianDayUT;
  readonly progressedMoonLongitude: Degrees;
  readonly returnJd: JulianDayUT;
  readonly place: GeoPosition;
  readonly positions: readonly BodyPosition[];
  readonly houses: HousePositions;
  /** Aspects between the return positions and the fixed natal chart. */
  readonly contacts: readonly Aspect[];
}

export async function computeProgressedLunarReturn(
  natalMoment: BirthMomentInput,
  targetJd: JulianDayUT,
  provider: EphemerisProvider,
  options: ProgressedLunarReturnOptions = {},
): Promise<ProgressedLunarReturnData> {
  const resolved = resolveMoment(natalMoment);
  const natalJd = await julianDayFor(provider, resolved);
  const positionOptions = options.zodiac === undefined ? undefined : { zodiac: options.zodiac };

  const progressedLongitude = await progressedMoonLongitude(provider, natalJd, targetJd, options.zodiac);
  const returnJd = await progressedLunarReturnOnOrBefore(provider, progressedLongitude, targetJd, options.zodiac);
  const place: GeoPosition = options.place ?? { ...natalMoment.coordinates, altitude: 0 };
  const houseSystem = options.houseSystem ?? DEFAULT_HOUSE_SYSTEM;

  const [natalPositions, positions, houses] = await Promise.all([
    provider.positions(natalJd, bodyIdsFor(options), positionOptions),
    provider.positions(returnJd, bodyIdsFor(options), positionOptions),
    provider.houses(returnJd, place, houseSystem, options.zodiac, options.polarMc),
  ]);

  const contacts = findCrossAspects(
    subjectsFrom(positions, categoryOf),
    fixedSubjects(natalPositions, categoryOf),
    options.orbConfig,
  );

  return {
    natalJd,
    targetJd,
    progressedMoonLongitude: progressedLongitude,
    returnJd,
    place,
    positions,
    houses,
    contacts,
  };
}
