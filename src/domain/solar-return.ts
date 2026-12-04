/**
 * Computes a solar return chart for a given calendar year (#49): the moment
 * the Sun returns to its exact natal longitude, cast at a chosen location
 * (defaulting to the birthplace, but overridable — the return itself is a
 * moment in time, not tied to any particular place).
 */
/**
 * @module solar-return
 * @purpose Computes a solar return chart for a given calendar year (#49): the moment the Sun returns to its exact natal longitude.
 * @conventions Cast at a chosen location (default birthplace, overridable, since the return itself is a moment in time, not tied to a place); contacts to the fixed natal chart use `fixedSubjects`/`subjectsFrom`, matching other M6 cross-chart modules.
 * @exports computeSolarReturn, SolarReturnData, SolarReturnOptions
 */
import { findCrossAspects, fixedSubjects, subjectsFrom, type Aspect, type OrbConfig } from '../astrology/aspects.js';
import { bodyIdsFor, type BodySetOptions, bodyById, type BodyCategory } from '../astrology/bodies.js';
import { solarReturnInYear } from '../astrology/solar-lunar-returns.js';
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

export interface SolarReturnOptions extends BodySetOptions {
  /** The orbs the cross-chart aspects are found with (#590); the Extended settings' orbs when a chart is drawn from them. */
  readonly orbConfig?: OrbConfig;
  readonly place?: GeoPosition;
  readonly houseSystem?: HouseSystem;
  readonly zodiac?: Zodiac;
  /** The MC convention in polar regions (#2012), as the natal chart uses it; `towardsEquator` when omitted (#2161). */
  readonly polarMc?: PolarMc;
}

export interface SolarReturnData {
  readonly natalJd: JulianDayUT;
  readonly returnJd: JulianDayUT;
  readonly year: number;
  readonly place: GeoPosition;
  readonly positions: readonly BodyPosition[];
  readonly houses: HousePositions;
  /** Aspects between the return positions and the fixed natal chart. */
  readonly contacts: readonly Aspect[];
}

export async function computeSolarReturn(
  natalMoment: BirthMomentInput,
  year: number,
  provider: EphemerisProvider,
  options: SolarReturnOptions = {},
): Promise<SolarReturnData> {
  const resolved = resolveMoment(natalMoment);
  const natalJd = await julianDayFor(provider, resolved);
  const positionOptions = options.zodiac === undefined ? undefined : { zodiac: options.zodiac };

  const natalPositions = await provider.positions(natalJd, bodyIdsFor(options), positionOptions);
  const natalSun = natalPositions.find((position) => position.body === SE.SE_SUN);
  if (natalSun === undefined) throw new Error('unreachable: the ephemeris returned no position for the Sun');
  const natalSunLongitude = natalSun.longitude;

  const returnJd = await solarReturnInYear(provider, natalSunLongitude, year, options.zodiac);
  const place: GeoPosition = options.place ?? { ...natalMoment.coordinates, altitude: 0 };
  const houseSystem = options.houseSystem ?? DEFAULT_HOUSE_SYSTEM;

  const [positions, houses] = await Promise.all([
    provider.positions(returnJd, bodyIdsFor(options), positionOptions),
    provider.houses(returnJd, place, houseSystem, options.zodiac, options.polarMc),
  ]);

  const contacts = findCrossAspects(
    subjectsFrom(positions, categoryOf),
    fixedSubjects(natalPositions, categoryOf),
    options.orbConfig,
  );

  return { natalJd, returnJd, year, place, positions, houses, contacts };
}
