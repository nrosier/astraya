/**
 * Exact-aspect roots between two moving bodies (#2177): the first moment within a window at which the angular
 * separation of two bodies equals an aspect angle, found by sampling the ephemeris and bisecting to a second.
 * `transit-events.ts` does this against a fixed natal longitude; here both bodies move, which horary needs to order
 * the contacts of a question.
 */
/**
 * @module astrology/aspect-roots
 * @purpose Solves the first exact moment of an aspect between two moving bodies inside a search window, from real ephemeris positions.
 * @conventions Sample-then-bisect like `transit-events.ts`; the target is the aspect longitude (angle or 360 minus angle) the pair currently lies nearest to, so an applying aspect is solved toward its own side. A pair exact at the window start is a root at the start. A pair that never reaches the target in the window has no root (the caller keeps its estimate). The longitude difference wrapping past the branch cut is not a crossing.
 * @exports AspectRootRequest, findFirstAspectRoots
 */
import type { BodyId, Degrees, EphemerisProvider, JulianDayUT, PositionOptions, Zodiac } from '../ephemeris/types.js';

/** Same step as the other finders: safe for any body, the Moon included, since an aspect crossing is monotone inside it. */
const SAMPLE_STEP_DAYS = 0.5;
const BISECTION_TOLERANCE_DAYS = 1 / 86400;

export interface AspectRootRequest {
  readonly bodyA: BodyId;
  readonly bodyB: BodyId;
  /** The aspect angle in degrees (0, 60, 90, 120 or 180 for the Ptolemaic set). */
  readonly angle: Degrees;
}

function norm360(degrees: Degrees): Degrees {
  const value = degrees % 360;
  return value < 0 ? value + 360 : value;
}

/** Signed distance from `from` to `to` in (-180, 180]. */
function signedDelta(from: Degrees, to: Degrees): Degrees {
  const raw = norm360(to - from);
  return raw > 180 ? raw - 360 : raw;
}

/** The separation target (the aspect angle or its mirror) nearest to the current longitude difference. */
function nearestTarget(difference: Degrees, angle: Degrees): Degrees {
  const mirror = norm360(360 - angle);
  return Math.abs(signedDelta(difference, angle)) <= Math.abs(signedDelta(difference, mirror)) ? angle : mirror;
}

/** Signed gap of B-minus-A longitude from the target: zero at the exact moment. */
function gapAt(a: Degrees, b: Degrees, target: Degrees): Degrees {
  return signedDelta(norm360(b - a), target);
}

/**
 * For each request, the first Julian day in `[fromJd, toJd]` at which it is exact, keyed by its index in `requests`.
 * Requests with no root in the window are absent from the map.
 */
export async function findFirstAspectRoots(
  provider: EphemerisProvider,
  requests: readonly AspectRootRequest[],
  fromJd: JulianDayUT,
  toJd: JulianDayUT,
  zodiac?: Zodiac,
): Promise<ReadonlyMap<number, JulianDayUT>> {
  if (toJd < fromJd) throw new RangeError('toJd must not be before fromJd');
  const options: PositionOptions | undefined = zodiac === undefined ? undefined : { zodiac };
  const bodies = [...new Set(requests.flatMap((request) => [request.bodyA, request.bodyB]))];
  const jds: JulianDayUT[] = [];
  for (let t = fromJd; t < toJd; t += SAMPLE_STEP_DAYS) jds.push(t);
  jds.push(toJd);
  const samples = await Promise.all(jds.map((jd) => provider.positions(jd, bodies, options)));
  const longitudeAt = (sampleIndex: number, body: BodyId): Degrees | undefined =>
    samples[sampleIndex]?.[bodies.indexOf(body)]?.longitude;

  const roots = new Map<number, JulianDayUT>();
  for (const [index, request] of requests.entries()) {
    const startA = longitudeAt(0, request.bodyA);
    const startB = longitudeAt(0, request.bodyB);
    if (startA === undefined || startB === undefined) continue;
    const target = nearestTarget(norm360(startB - startA), request.angle);
    const gaps = jds.map((_, i) => {
      const a = longitudeAt(i, request.bodyA);
      const b = longitudeAt(i, request.bodyB);
      return a === undefined || b === undefined ? undefined : gapAt(a, b, target);
    });
    for (let i = 0; i < gaps.length; i++) {
      const g0 = gaps[i];
      const t0 = jds[i];
      if (g0 === undefined || t0 === undefined) continue;
      if (g0 === 0) {
        roots.set(index, t0);
        break;
      }
      const g1 = gaps[i + 1];
      const t1 = jds[i + 1];
      if (g1 === undefined || t1 === undefined) continue;
      if (g0 > 0 === g1 > 0 && g1 !== 0) continue;
      if (Math.abs(g0 - g1) >= 180) continue;
      let lo = t0;
      let hi = t1;
      let missing = false;
      while (hi - lo > BISECTION_TOLERANCE_DAYS) {
        const mid = (lo + hi) / 2;
        const pair = await provider.positions(mid, [request.bodyA, request.bodyB], options);
        const a = pair[0]?.longitude;
        const b = pair[1]?.longitude;
        if (a === undefined || b === undefined) {
          missing = true;
          break;
        }
        if (gapAt(a, b, target) > 0 === g0 > 0) lo = mid;
        else hi = mid;
      }
      // A missing position leaves the bracket unconverged: record no root, so the contact stays estimated (#2243).
      if (!missing) roots.set(index, (lo + hi) / 2);
      break;
    }
  }
  return roots;
}
