/**
 * Computes a tertiary or minor progression for a target date (#48).
 *
 * Structurally the same as `computeSecondaryProgression`, aside from how the
 * progressed Julian day is derived (`minorProgressedJulianDay`, which picks
 * between the two techniques' distinct substitution formulas) and that
 * houses are always recomputed directly at that moment — the equivalent of
 * secondary's `'quotidian'` MC method — since neither tertiary nor minor has
 * a symbolic-arc school the way secondary does. Named `computeMinorProgression`
 * with an explicit `method` rather than two near-identical functions, to keep
 * the "day-for-lunar-month" and "lunar-month-for-year" cases from drifting
 * apart in behaviour by construction, not just by convention — and to avoid
 * any name that could be confused with `computeSecondaryProgression` itself.
 */
/**
 * @module minor-progression
 * @purpose Computes a tertiary or minor progression for a target date (#48), covering both techniques through one function with an explicit `method` parameter.
 * @conventions Structurally mirrors `secondary-progression.ts`, except the progressed Julian day comes from `minorProgressedJulianDay` (picking the technique's own substitution formula) and houses are always recomputed directly at that moment, since neither technique has a symbolic-arc school the way secondary progression does. The lunar month is the mean tropical month, `TROPICAL_MONTH_DAYS` (27.32158648 days, Solar Fire's mean tertiary and minor rate, #2032), not the synodic month.
 * @exports computeMinorProgression, MinorProgressionData, MinorProgressionOptions
 */
import { findCrossAspects, fixedSubjects, subjectsFrom, type Aspect, type OrbConfig } from '../astrology/aspects.js';
import { bodyIdsFor, type BodySetOptions, bodyById, type BodyCategory } from '../astrology/bodies.js';
import { minorProgressedJulianDay, type MinorProgressionMethod } from '../astrology/minor-progressions.js';
import { ageInYears } from '../astrology/progressions.js';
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

/** Placidus, matching `chart-compute.ts` and `secondary-progression.ts`'s default. */
const DEFAULT_HOUSE_SYSTEM: HouseSystem = 'P';

function categoryOf(body: BodyId): BodyCategory {
  const definition = bodyById(body);
  if (definition === undefined) throw new Error(`unreachable: ${String(body)} is always one of BODIES`);
  return definition.category;
}

export interface MinorProgressionOptions extends BodySetOptions {
  /** The orbs the cross-chart aspects are found with (#590); the Extended settings' orbs when a chart is drawn from them. */
  readonly orbConfig?: OrbConfig;
  readonly houseSystem?: HouseSystem;
  readonly zodiac?: Zodiac;
  /** MC in polar regions (#2012); default towards equator. */
  readonly polarMc?: PolarMc;
}

export interface MinorProgressionData {
  readonly method: MinorProgressionMethod;
  readonly natalJd: JulianDayUT;
  readonly progressedJd: JulianDayUT;
  readonly ageInYears: number;
  readonly positions: readonly BodyPosition[];
  readonly houses: HousePositions;
  /** Aspects between the progressed positions and the fixed natal chart. */
  readonly contacts: readonly Aspect[];
}

/**
 * `provider` must already be initialized. `targetJd` is the moment being
 * progressed *to* — see `computeSecondaryProgression`'s doc comment on the
 * same parameter for why a Julian day rather than a civil date.
 */
export async function computeMinorProgression(
  method: MinorProgressionMethod,
  natalMoment: BirthMomentInput,
  targetJd: JulianDayUT,
  provider: EphemerisProvider,
  options: MinorProgressionOptions = {},
): Promise<MinorProgressionData> {
  const resolved = resolveMoment(natalMoment);
  const natalJd = await julianDayFor(provider, resolved);
  const place: GeoPosition = { ...natalMoment.coordinates, altitude: 0 };
  const houseSystem = options.houseSystem ?? DEFAULT_HOUSE_SYSTEM;
  const positionOptions = options.zodiac === undefined ? undefined : { zodiac: options.zodiac };

  const progressedJd = minorProgressedJulianDay(method, natalJd, targetJd);
  const [natalPositions, positions, houses] = await Promise.all([
    provider.positions(natalJd, bodyIdsFor(options), positionOptions),
    provider.positions(progressedJd, bodyIdsFor(options), positionOptions),
    provider.houses(progressedJd, place, houseSystem, options.zodiac, options.polarMc),
  ]);

  const contacts = findCrossAspects(
    subjectsFrom(positions, categoryOf),
    fixedSubjects(natalPositions, categoryOf),
    options.orbConfig,
  );

  return { method, natalJd, progressedJd, ageInYears: ageInYears(natalJd, targetJd), positions, houses, contacts };
}
