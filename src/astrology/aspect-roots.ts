/**
 * Exact-aspect roots between two moving bodies (#2177): the first moment within a window at which the angular
 * separation of two bodies equals an aspect angle, found by sampling the ephemeris and bisecting to a second.
 * `transit-events.ts` does this against a fixed natal longitude; here both bodies move, which horary needs to order
 * the contacts of a question.
 */
/**
 * @module astrology/aspect-roots
 * @purpose Solves the first exact moment of an aspect between two moving bodies inside a search window, from real ephemeris positions.
 * @conventions Sample-then-bisect like `transit-events.ts`; the target is the aspect longitude (angle or 360 minus angle) the pair currently lies nearest to, so an applying aspect is solved toward its own side. A pair exact at the window start is a root at the start. A pair that never reaches the target in the window has no root (the caller keeps its estimate). A step with the same gap sign at both ends is not judged no root when the gap turns inside it and could have touched zero (`couldHideTouch`, #2244); that request is reported as could not settle, a result distinct from no root. The longitude difference wrapping past the branch cut is not a crossing.
 * @exports AspectRootRequest, AspectRootSolution, findAspectRoots, findFirstAspectRoots
 */
import type { BodyId, Degrees, EphemerisProvider, JulianDayUT, PositionOptions, Zodiac } from '../ephemeris/types.js';

/**
 * Same step as the other finders. A single crossing is found at any speed, but a step whose two ends share a sign can
 * still hide two crossings (a touch and a return); `couldHideTouch` flags those steps instead of calling them no root (#2244).
 */
const SAMPLE_STEP_DAYS = 0.5;
const BISECTION_TOLERANCE_DAYS = 1 / 86400;
/** Interior points at which the Hermite curve is read for its lowest magnitude; fine enough for a cubic over one step. */
const HERMITE_SAMPLES = 32;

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
 * True when a step whose gap has the same sign at both ends could still have touched zero and returned (#2244).
 * Built only from the two sampled gaps `g0`, `g1` and their rates `r0`, `r1` (degrees per day, from the sampled
 * `longitudeSpeed`), over a step of `h` days. The gap inside the step is estimated by the cubic Hermite curve through
 * the two samples (their values and slopes). A step is flagged when that curve dips below the smaller end magnitude
 * (the gap's magnitude is not monotone, so a touch and a return are possible) and the dip comes within `max(|r0|, |r1|) * h`
 * of zero, the farthest the gap moves in the step at a sampled rate, so the estimate cannot tell it from a touch.
 * A monotone step, however fast, is never flagged. The scale is the data's own, not a tuned constant. The curve is an
 * estimate, so this is conservative for the shapes it covers (an interior minimum, a near-stationary pair), not a proof.
 */
function couldHideTouch(g0: Degrees, g1: Degrees, r0: number, r1: number, h: number): boolean {
  const m0 = r0 * h;
  const m1 = r1 * h;
  const ends = Math.min(Math.abs(g0), Math.abs(g1));
  let lowest = ends;
  for (let k = 1; k < HERMITE_SAMPLES; k++) {
    const s = k / HERMITE_SAMPLES;
    const s2 = s * s;
    const s3 = s2 * s;
    const value = (2 * s3 - 3 * s2 + 1) * g0 + (s3 - 2 * s2 + s) * m0 + (-2 * s3 + 3 * s2) * g1 + (s3 - s2) * m1;
    lowest = Math.min(lowest, Math.abs(value));
  }
  return lowest < ends && lowest <= Math.max(Math.abs(r0), Math.abs(r1)) * h;
}

/** Roots by request index, and the requests that could not be settled (a possible hidden touch), also by index. */
export interface AspectRootSolution {
  readonly roots: ReadonlyMap<number, JulianDayUT>;
  /** Requests where a sampled step could hide a touch before any root (or with none): not a clean no-root (#2244). */
  readonly unsettled: ReadonlySet<number>;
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
  return (await findAspectRoots(provider, requests, fromJd, toJd, zodiac)).roots;
}

/** `findFirstAspectRoots` plus the requests it could not settle (#2244). The roots are identical. */
export async function findAspectRoots(
  provider: EphemerisProvider,
  requests: readonly AspectRootRequest[],
  fromJd: JulianDayUT,
  toJd: JulianDayUT,
  zodiac?: Zodiac,
): Promise<AspectRootSolution> {
  if (toJd < fromJd) throw new RangeError('toJd must not be before fromJd');
  const options: PositionOptions | undefined = zodiac === undefined ? undefined : { zodiac };
  const bodies = [...new Set(requests.flatMap((request) => [request.bodyA, request.bodyB]))];
  const jds: JulianDayUT[] = [];
  for (let t = fromJd; t < toJd; t += SAMPLE_STEP_DAYS) jds.push(t);
  jds.push(toJd);
  const samples = await Promise.all(jds.map((jd) => provider.positions(jd, bodies, options)));
  const longitudeAt = (sampleIndex: number, body: BodyId): Degrees | undefined =>
    samples[sampleIndex]?.[bodies.indexOf(body)]?.longitude;
  const speedAt = (sampleIndex: number, body: BodyId): number | undefined =>
    samples[sampleIndex]?.[bodies.indexOf(body)]?.longitudeSpeed;

  const roots = new Map<number, JulianDayUT>();
  const unsettled = new Set<number>();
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
      if (g0 > 0 === g1 > 0 && g1 !== 0) {
        const t0Speeds = [speedAt(i, request.bodyA), speedAt(i, request.bodyB)];
        const t1Speeds = [speedAt(i + 1, request.bodyA), speedAt(i + 1, request.bodyB)];
        const [a0, b0] = t0Speeds;
        const [a1, b1] = t1Speeds;
        // Gap = target - (B - A), so its rate is the speed of A minus the speed of B. No speed: cannot rule a touch out.
        const unknown = a0 === undefined || b0 === undefined || a1 === undefined || b1 === undefined;
        if (Math.abs(g0 - g1) < 180 && (unknown || couldHideTouch(g0, g1, a0 - b0, a1 - b1, t1 - t0)))
          unsettled.add(index);
        continue;
      }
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
  return { roots, unsettled };
}
