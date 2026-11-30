/**
 * Slow transits to the natal Ascendant and Midheaven (#678).
 *
 * Transit contacts elsewhere are between bodies only (`transit-importance.ts`: "The angles are not covered yet"),
 * so Saturn crossing the Ascendant, a classic consultation headline, could never appear. This lists them apart from
 * the ranked transits, in time order and without a score: no weight for an angle is invented.
 *
 * The bodies, aspects and orb are the yearly rule set's (`transitPreset('important', yearly)`): Jupiter to Pluto and
 * Chiron, the five major aspects, within 3.5°. Each contact in orb now is given every exact date within
 * `ANGLE_TRANSIT_SEARCH_YEARS` either side, so a retrograde's three passes all show.
 */
/**
 * @module domain/angle-transits
 * @purpose Finds the slow planets' current transits to the natal Ascendant and Midheaven, with orb, applying/separating and exact dates, for the consultation page (#678).
 * @conventions Reuses the yearly transit rules for bodies, aspects and orb, and `findExactTransitAspects` (keyed by angle) for the exact dates; unscored, ordered by the next exact date. Needs a known birth time: callers skip it when the natal houses are not defined.
 * @exports AngleKey, AngleTransit, ANGLE_TRANSIT_SEARCH_YEARS, angleTransits, TransitPassQuery, exactPassDates
 */
import { aspectByKey, motionFrom, type AspectMotion } from '../astrology/aspects.js';
import { bodyById, bodyByKey } from '../astrology/bodies.js';
import { findExactTransitAspects, targetLongitudes } from '../astrology/transit-events.js';
import { TROPICAL_YEAR_DAYS } from '../astrology/progressions.js';
import { transitPreset } from '../astrology/transit-importance.js';
import type { BodyPosition, Degrees, EphemerisProvider, HousePositions, JulianDayUT } from '../ephemeris/types.js';

export type AngleKey = 'asc' | 'mc';

export interface AngleTransit {
  readonly transitingKey: string;
  readonly aspectKey: string;
  readonly angle: AngleKey;
  /** Degrees from exact now. */
  readonly orb: Degrees;
  /** True only when the contact is closing toward the angle (`motion === 'applying'`). */
  readonly applying: boolean;
  /**
   * `exact` (orb 0) or `indeterminate` (equal speeds) when the contact is one of those states (#2087).
   * Absent for an ordinary applying or separating contact, so older artifacts still verify.
   */
  readonly motion?: AspectMotion;
  /** Every exact hit within `ANGLE_TRANSIT_SEARCH_YEARS` either side of now, in time order. */
  readonly exactJds: readonly JulianDayUT[];
}

/** How far either side of now exact dates are looked for: enough for Pluto to cross 3.5° of orb and back. */
export const ANGLE_TRANSIT_SEARCH_YEARS = 3;

/** A slow body moves well under a degree in five days, so no crossing of one target is missed between samples. */
const SAMPLE_STEP_DAYS = 5;

function signedDelta(from: Degrees, to: Degrees): Degrees {
  const raw = (((to - from) % 360) + 360) % 360;
  return raw > 180 ? raw - 360 : raw;
}

export async function angleTransits(
  transitPositions: readonly BodyPosition[],
  natalHouses: HousePositions,
  nowJd: JulianDayUT,
  provider: EphemerisProvider,
): Promise<readonly AngleTransit[]> {
  const yearly = transitPreset('important', { everyBodyKey: [], context: 'yearly' });
  const angles: readonly (readonly [AngleKey, Degrees])[] = [
    ['asc', natalHouses.ascendant],
    ['mc', natalHouses.midheaven],
  ];

  const inOrb: Omit<AngleTransit, 'exactJds'>[] = [];
  for (const position of transitPositions) {
    const transitingKey = bodyById(position.body)?.key;
    if (transitingKey === undefined || !yearly.transiting.includes(transitingKey)) continue;
    for (const [angle, natalLongitude] of angles) {
      for (const aspectKey of yearly.aspects) {
        const aspect = aspectByKey(aspectKey);
        if (aspect === undefined) continue;
        for (const target of targetLongitudes(aspect.angle, natalLongitude)) {
          const delta = signedDelta(position.longitude, target);
          if (Math.abs(delta) > yearly.maxOrb) continue;
          // The signed distance is the body's offset from the target, which is -delta. Using the same
          // four-state rule as the aspect engine (#2087): exact at 0, indeterminate at zero speed, else applying or separating.
          const motion = motionFrom(-delta, position.longitudeSpeed);
          inOrb.push({
            transitingKey,
            aspectKey,
            angle,
            orb: Math.abs(delta),
            applying: motion === 'applying',
            ...(motion === 'exact' || motion === 'indeterminate' ? { motion } : {}),
          });
        }
      }
    }
  }
  if (inOrb.length === 0) return [];

  const dates = await exactPassDates(
    provider,
    new Map(angles),
    inOrb.map((contact) => ({
      transitingKey: contact.transitingKey,
      aspectKey: contact.aspectKey,
      target: contact.angle,
    })),
    nowJd,
  );
  const withDates = inOrb.map((contact, index) => ({ ...contact, exactJds: dates[index] ?? [] }));
  // Time order: by the next exact date from now, or the last one when every pass is already behind.
  const nextExact = (contact: AngleTransit): number =>
    contact.exactJds.find((jd) => jd >= nowJd) ?? contact.exactJds.at(-1) ?? Number.POSITIVE_INFINITY;
  return withDates.sort((a, b) => nextExact(a) - nextExact(b));
}

/** A slow transit to name the exact dates of: its transiting body, aspect and the natal point it aims at. */
export interface TransitPassQuery<K> {
  readonly transitingKey: string;
  readonly aspectKey: string;
  readonly target: K;
}

/**
 * Every exact pass of each queried contact within `ANGLE_TRANSIT_SEARCH_YEARS` either side of now, in time order
 * (#678, #669): a retrograde can make three. One search covers every query, so the cost is one sweep of the
 * transiting bodies however many contacts are asked about. `targets` maps each query's target to its natal longitude.
 */
export async function exactPassDates<K>(
  provider: EphemerisProvider,
  targets: ReadonlyMap<K, Degrees>,
  queries: readonly TransitPassQuery<K>[],
  nowJd: JulianDayUT,
): Promise<readonly (readonly JulianDayUT[])[]> {
  if (queries.length === 0) return [];
  const bodies = [...new Set(queries.map((query) => query.transitingKey))].flatMap((key) => {
    const body = bodyByKey(key);
    return body === undefined ? [] : [body.id];
  });
  const hits = await findExactTransitAspects<K>(
    provider,
    bodies,
    targets,
    nowJd - ANGLE_TRANSIT_SEARCH_YEARS * TROPICAL_YEAR_DAYS,
    nowJd + ANGLE_TRANSIT_SEARCH_YEARS * TROPICAL_YEAR_DAYS,
    { sampleStepDays: SAMPLE_STEP_DAYS },
  );
  return queries.map((query) =>
    hits
      .filter(
        (hit) =>
          hit.natalBody === query.target &&
          hit.aspect.key === query.aspectKey &&
          bodyById(hit.transitingBody)?.key === query.transitingKey,
      )
      .map((hit) => hit.jd),
  );
}
