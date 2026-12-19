/**
 * The extra Astrocartography line kinds of #2063: aspect-to-angle lines, midpoint lines, paran latitudes and zenith
 * and nadir points. Pure math, no `EphemerisProvider`: the domain layer reads the engine and hands the numbers in.
 *
 * Every convention below is the owner's, recorded on #2063:
 * - An aspect-to-angle line: a body in aspect to an angle means the angle sits at the body's ecliptic longitude plus or
 *   minus the aspect's angle. That ecliptic point is a point on the ecliptic (latitude 0); the places where it is on the
 *   MC or the Ascendant are the same places `meridianLine`/`horizonLine` give for a point with its right ascension and
 *   declination. Conjunction and opposition by default; other aspects only when asked.
 * - A midpoint line: the shorter-arc midpoint of two bodies' ecliptic longitudes (`midpointOf`), drawn where that point
 *   is on an angle, by the same construction.
 * - A paran latitude: the latitude at which two bodies, each read at its own event's instant (`paranPointsOf`, the
 *   Placements table's points, topocentric Moon), are on their two angle events at the same sidereal time.
 * - A zenith point: where a body is directly overhead when it culminates, so its latitude is its declination and its
 *   longitude is its MC line's. The nadir is the opposite point on the globe: latitude minus the declination, longitude
 *   the IC line's.
 */
/**
 * @module astrology/acg-extras
 * @purpose Computes the geometry of aspect-to-angle lines, midpoint lines, paran latitudes and zenith/nadir points for the Astrocartography map (#2063).
 * @conventions Pure; ecliptic longitudes are tropical and the ecliptic point has latitude 0, converted to right ascension and declination by `eclipticToEquatorial` at the chart's true obliquity; an aspect to the IC lies on the same places as the supplementary aspect to the MC (a trine to the IC is a sextile to the MC, a conjunction to the IC an opposition to the MC), and likewise the Descendant and the Ascendant, so places that coincide are drawn and listed once, with every aspect and angle that names them in `also`; a paran latitude is a root of the difference of the two events' ARMC found by sampling and bisection, and an event pair that both lie on the meridian has no latitude and gives none.
 * @exports AcgOrbZone, orbZones, AcgLayer, AcgExtras, AcgAspectLine, AcgMidpointLine, AcgParanLine, AcgZenithPoint, AspectAngle, ACG_ASPECT_ANGLES, DEFAULT_ACG_ASPECT_KEYS, ACG_ASPECT_KEYS, aspectToAngleLines, midpointLines, paranLatitudes, zenithPoint
 */
import type { BodyId, Degrees } from '../ephemeris/types.js';
import { aspectByKey, ASPECTS } from './aspects.js';
import {
  horizonLine,
  longitudeFromArmc,
  meridianLine,
  type HorizonLine,
  type MeridianLine,
} from './astrocartography.js';
import { armcAtAngle, type AngleEvent, type EquatorialPoint, type EventPoints } from './fixed-stars.js';
import { midpointOf } from './midpoints.js';
import { eclipticToEquatorial } from './primary-directions.js';
import type { AcgSamplingOptions } from './astrocartography.js';

/** The angles an aspect line is drawn to: a body in aspect to the MC, IC, Ascendant or Descendant. */
export type AspectAngle = 'MC' | 'IC' | 'AC' | 'DC';
export const ACG_ASPECT_ANGLES: readonly AspectAngle[] = ['MC', 'IC', 'AC', 'DC'];

/** The aspects offered for aspect-to-angle lines: the major and minor families, in the library's order. */
export const ACG_ASPECT_KEYS: readonly string[] = ASPECTS.filter(
  (aspect) => aspect.family === 'major' || aspect.family === 'minor',
).map((aspect) => aspect.key);

/** Conjunction and opposition only (owner decision on #2063); every other aspect is off until the user turns it on. */
export const DEFAULT_ACG_ASPECT_KEYS: readonly string[] = ['conjunction', 'opposition'];

function norm360(degrees: Degrees): Degrees {
  return ((degrees % 360) + 360) % 360;
}

function norm180(degrees: Degrees): Degrees {
  const positive = norm360(degrees);
  return positive >= 180 ? positive - 360 : positive;
}

/** The ecliptic point `longitude` (latitude 0) as the equatorial point the line constructors take. */
function eclipticPoint(longitude: Degrees, obliquity: Degrees): EquatorialPoint {
  return eclipticToEquatorial(norm360(longitude), 0, obliquity);
}

/** One cyclocartography layer (#2063): the lines of a body set at another moment, drawn over the natal lines. */
export interface AcgLayer {
  readonly layer: 'transit' | 'progressed';
  /** The Julian day the lines are for: the chosen date for transits, the progressed day for progressions. */
  readonly jd: number;
  readonly lines: readonly (MeridianLine | HorizonLine)[];
}

/** Everything the extra line kinds add to the map; each field is absent unless its setting is on. */
export interface AcgExtras {
  readonly layers?: readonly AcgLayer[];
  readonly aspectLines?: readonly AcgAspectLine[];
  readonly midpointLines?: readonly AcgMidpointLine[];
  readonly paranLines?: readonly AcgParanLine[];
  readonly zeniths?: readonly AcgZenithPoint[];
  readonly orbZones?: readonly AcgOrbZone[];
}

/** A body in aspect to an angle: the angle's ecliptic longitude and the places it is there. */
export interface AcgAspectLine {
  readonly body: BodyId;
  readonly aspect: string;
  /** `1`: the angle is the aspect's angle ahead of the body in longitude; `-1`: behind. Conjunction and opposition are `1`. */
  readonly direction: 1 | -1;
  readonly angle: AspectAngle;
  /** The ecliptic longitude the angle has on this line. */
  readonly eclipticLongitude: Degrees;
  readonly line: MeridianLine | HorizonLine;
  /** Other aspects and angles that fall on exactly these places (a conjunction to the IC is an opposition to the MC). */
  readonly also: readonly { readonly aspect: string; readonly angle: AspectAngle; readonly direction: 1 | -1 }[];
}

function angleLine(
  angle: AspectAngle,
  body: BodyId,
  point: EquatorialPoint,
  armc0: Degrees,
  sampling: AcgSamplingOptions | undefined,
): MeridianLine | HorizonLine {
  return angle === 'MC' || angle === 'IC'
    ? meridianLine(angle, body, point, armc0)
    : horizonLine(angle, body, point, armc0, sampling);
}

/**
 * Lines where each body makes each chosen aspect to each chosen angle. For the aspect's angle θ the angle sits at the
 * body's longitude + θ and, unless θ is 0 or 180, also at longitude − θ. A key that is not an aspect is ignored. Two
 * lines on the same places (the IC at longitude L is the MC at L + 180; the Descendant at L is the Ascendant at L + 180)
 * are one line: the first is kept and the other is named in its `also`.
 */
export function aspectToAngleLines(
  bodies: readonly { readonly body: BodyId; readonly longitude: Degrees }[],
  aspectKeys: readonly string[],
  angles: readonly AspectAngle[],
  obliquity: Degrees,
  armc0: Degrees,
  sampling?: AcgSamplingOptions,
): readonly AcgAspectLine[] {
  const lines: AcgAspectLine[] = [];
  for (const { body, longitude } of bodies) {
    const kept = new Map<string, number>();
    for (const angle of angles) {
      for (const key of aspectKeys) {
        const aspect = aspectByKey(key);
        if (aspect === undefined) continue;
        const directions: readonly (1 | -1)[] = aspect.angle === 0 || aspect.angle === 180 ? [1] : [1, -1];
        for (const direction of directions) {
          const eclipticLongitude = norm360(longitude + direction * aspect.angle);
          // The MC or Ascendant point that has the same places: the IC and Descendant are half a turn round.
          const equivalent = norm360(eclipticLongitude + (angle === 'IC' || angle === 'DC' ? 180 : 0));
          const place = `${angle === 'MC' || angle === 'IC' ? 'M' : 'H'}${equivalent.toFixed(6)}`;
          const existing = kept.get(place);
          const existingLine = existing === undefined ? undefined : lines[existing];
          if (existing !== undefined && existingLine !== undefined) {
            lines[existing] = { ...existingLine, also: [...existingLine.also, { aspect: key, angle, direction }] };
            continue;
          }
          kept.set(place, lines.length);
          lines.push({
            body,
            aspect: key,
            direction,
            angle,
            eclipticLongitude,
            line: angleLine(angle, body, eclipticPoint(eclipticLongitude, obliquity), armc0, sampling),
            also: [],
          });
        }
      }
    }
  }
  return lines;
}

/**
 * The band around one body's line (#2063): the places where the angle's ecliptic longitude is within `orb` of the
 * body's longitude. Its two edges are the lines of the ecliptic points at longitude minus and plus the orb, built as an
 * aspect-to-angle conjunction line is. The orb is Astraya's existing per-body aspect orb (`orbForPoint`), given in.
 */
export interface AcgOrbZone {
  readonly body: BodyId;
  readonly kind: 'MC' | 'IC' | 'AC' | 'DC';
  readonly orb: Degrees;
  readonly from: MeridianLine | HorizonLine;
  readonly to: MeridianLine | HorizonLine;
}

export function orbZones(
  bodies: readonly { readonly body: BodyId; readonly longitude: Degrees; readonly orb: Degrees }[],
  lineTypes: readonly ('MC' | 'IC' | 'AC' | 'DC')[],
  obliquity: Degrees,
  armc0: Degrees,
  sampling?: AcgSamplingOptions,
): readonly AcgOrbZone[] {
  const zones: AcgOrbZone[] = [];
  for (const { body, longitude, orb } of bodies) {
    const below = eclipticPoint(longitude - orb, obliquity);
    const above = eclipticPoint(longitude + orb, obliquity);
    for (const kind of lineTypes) {
      zones.push({
        body,
        kind,
        orb,
        from: angleLine(kind, body, below, armc0, sampling),
        to: angleLine(kind, body, above, armc0, sampling),
      });
    }
  }
  return zones;
}

/** The midpoint of two bodies, on one angle. */
export interface AcgMidpointLine {
  readonly bodyA: BodyId;
  readonly bodyB: BodyId;
  /** The shorter-arc midpoint of the two ecliptic longitudes. */
  readonly midpoint: Degrees;
  /** The line; its `body` is `bodyA`. */
  readonly line: MeridianLine | HorizonLine;
}

/** Lines where the shorter-arc midpoint of every pair of bodies is on each chosen angle (MC, IC, AC, DC). */
export function midpointLines(
  bodies: readonly { readonly body: BodyId; readonly longitude: Degrees }[],
  lineTypes: readonly ('MC' | 'IC' | 'AC' | 'DC')[],
  obliquity: Degrees,
  armc0: Degrees,
  sampling?: AcgSamplingOptions,
): readonly AcgMidpointLine[] {
  const lines: AcgMidpointLine[] = [];
  bodies.forEach((first, index) => {
    for (const second of bodies.slice(index + 1)) {
      const midpoint = midpointOf(first.longitude, second.longitude);
      const point = eclipticPoint(midpoint, obliquity);
      for (const kind of lineTypes) {
        lines.push({
          bodyA: first.body,
          bodyB: second.body,
          midpoint,
          line: angleLine(kind, first.body, point, armc0, sampling),
        });
      }
    }
  });
  return lines;
}

/** A latitude at which two bodies are on two angle events at the same sidereal time. */
export interface AcgParanLine {
  readonly bodyA: BodyId;
  readonly bodyB: BodyId;
  readonly eventA: AngleEvent;
  readonly eventB: AngleEvent;
  readonly latitude: Degrees;
}

const MERIDIAN_EVENTS: ReadonlySet<AngleEvent> = new Set<AngleEvent>(['culminating', 'anticulminating']);
const EVENTS: readonly AngleEvent[] = ['rising', 'culminating', 'setting', 'anticulminating'];
/** The sampled latitude range: the poles are never sampled, where tan(latitude) blows up. */
const PARAN_MAX_LATITUDE = 85;
const PARAN_STEP = 0.25;
const BISECTIONS = 48;
/** A bracketed sign change is a true root, not the wrap at ±180, when the gap there is below this (degrees of ARMC). */
const ROOT_TOLERANCE = 1e-3;

/** The ARMC difference of two events at a latitude; `undefined` where either event does not occur (circumpolar). */
function armcGap(
  a: EquatorialPoint,
  eventA: AngleEvent,
  b: EquatorialPoint,
  eventB: AngleEvent,
  latitude: Degrees,
): number | undefined {
  const armcA = armcAtAngle(a, latitude, eventA);
  const armcB = armcAtAngle(b, latitude, eventB);
  return armcA === undefined || armcB === undefined ? undefined : norm180(armcA - armcB);
}

/**
 * Every latitude at which `bodyA` on one of its angle events and `bodyB` on one of theirs are in paran: the two events'
 * ARMC are equal (orb 0). Each point is read at its own event's instant, as the paran table reads it (#2003).
 * Two events that are both on the meridian do not depend on latitude and give no line.
 */
export function paranLatitudes(
  bodyA: BodyId,
  pointsA: EventPoints,
  bodyB: BodyId,
  pointsB: EventPoints,
): readonly AcgParanLine[] {
  const found: AcgParanLine[] = [];
  const steps = Math.round((2 * PARAN_MAX_LATITUDE) / PARAN_STEP);
  for (const eventA of EVENTS) {
    const a = pointsA[eventA];
    if (a === undefined) continue;
    for (const eventB of EVENTS) {
      const b = pointsB[eventB];
      if (b === undefined || (MERIDIAN_EVENTS.has(eventA) && MERIDIAN_EVENTS.has(eventB))) continue;
      let previousLatitude: Degrees | undefined;
      let previousGap: number | undefined;
      for (let step = 0; step <= steps; step += 1) {
        const latitude = -PARAN_MAX_LATITUDE + step * PARAN_STEP;
        const gap = armcGap(a, eventA, b, eventB, latitude);
        if (gap !== undefined && previousGap !== undefined && previousLatitude !== undefined) {
          if (previousGap === 0 || previousGap * gap < 0) {
            const root = bisect(a, eventA, b, eventB, previousLatitude, latitude);
            if (root !== undefined) found.push({ bodyA, bodyB, eventA, eventB, latitude: root });
          }
        }
        previousLatitude = gap === undefined ? undefined : latitude;
        previousGap = gap;
      }
    }
  }
  return found;
}

/** The root of the ARMC gap between two latitudes that bracket a sign change, or `undefined` when it is the ±180 wrap. */
function bisect(
  a: EquatorialPoint,
  eventA: AngleEvent,
  b: EquatorialPoint,
  eventB: AngleEvent,
  from: Degrees,
  to: Degrees,
): Degrees | undefined {
  let low = from;
  let high = to;
  let lowGap = armcGap(a, eventA, b, eventB, low);
  if (lowGap === undefined) return undefined;
  for (let iteration = 0; iteration < BISECTIONS; iteration += 1) {
    const middle = (low + high) / 2;
    const gap = armcGap(a, eventA, b, eventB, middle);
    if (gap === undefined) return undefined;
    if (lowGap * gap <= 0) {
      high = middle;
    } else {
      low = middle;
      lowGap = gap;
    }
  }
  const root = (low + high) / 2;
  const residual = armcGap(a, eventA, b, eventB, root);
  return residual !== undefined && Math.abs(residual) < ROOT_TOLERANCE ? root : undefined;
}

/** The place a body is overhead at its culmination, and the opposite point on the globe. */
export interface AcgZenithPoint {
  readonly body: BodyId;
  readonly declination: Degrees;
  readonly zenith: { readonly latitude: Degrees; readonly longitude: Degrees };
  readonly nadir: { readonly latitude: Degrees; readonly longitude: Degrees };
}

/**
 * The zenith point of a body: latitude equal to its declination, at the longitude of its MC line. The nadir is the
 * opposite point: latitude minus the declination, at the longitude of its IC line (the MC line's longitude + 180).
 */
export function zenithPoint(body: BodyId, point: EquatorialPoint, armc0: Degrees): AcgZenithPoint {
  const culmination = armcAtAngle(point, 0, 'culminating');
  const anticulmination = armcAtAngle(point, 0, 'anticulminating');
  if (culmination === undefined || anticulmination === undefined) {
    throw new Error('unreachable: culmination/anticulmination is always defined');
  }
  return {
    body,
    declination: point.declination,
    zenith: { latitude: point.declination, longitude: longitudeFromArmc(culmination, armc0) },
    nadir: { latitude: -point.declination, longitude: longitudeFromArmc(anticulmination, armc0) },
  };
}
