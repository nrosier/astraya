/**
 * Integration test for findFirstAspectRoots (#2177) against the real Swiss Ephemeris, checked against well-established
 * calendar facts: the new Moon of 2024-04-08 (Sun-Moon conjunction, about 18:21 UT, the total solar eclipse) and the
 * full Moon of 2024-04-23 (opposition, about 23:49 UT).
 */
import { describe, expect, it } from 'vitest';
import { bodyByKey } from '../src/astrology/bodies.js';
import { findFirstAspectRoots } from '../src/astrology/aspect-roots.js';
import type { EphemerisProvider } from '../src/ephemeris/types.js';
import { getEngine } from './engine-harness.js';

const SUN = bodyByKey('sun')?.id;
const MOON = bodyByKey('moon')?.id;
const SATURN = bodyByKey('saturn')?.id;
if (SUN === undefined || MOON === undefined || SATURN === undefined) throw new Error('fixture bug: body missing');

/** The real provider with only `positions` replaced, to make a read come back short. */
function withPositions(base: EphemerisProvider, positions: EphemerisProvider['positions']): EphemerisProvider {
  return new Proxy(base, {
    get(target, key) {
      if (key === 'positions') return positions;
      const value = Reflect.get(target, key, target) as unknown;
      return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(target) : value;
    },
  });
}

describe('findFirstAspectRoots (#2177)', () => {
  it('solves the 2024-04-08 new Moon and the 2024-04-23 full Moon to within ten minutes', async () => {
    const engine = await getEngine();
    const fromJd = await engine.julianDay(2024, 4, 5, 0);
    const toJd = await engine.julianDay(2024, 4, 26, 0);
    const roots = await findFirstAspectRoots(
      engine,
      [
        { bodyA: SUN, bodyB: MOON, angle: 0 },
        { bodyA: SUN, bodyB: MOON, angle: 180 },
      ],
      fromJd,
      toJd,
    );
    const newMoon = await engine.julianDay(2024, 4, 8, 18.35);
    const fullMoon = await engine.julianDay(2024, 4, 23, 23.82);
    expect(Math.abs((roots.get(0) ?? 0) - newMoon)).toBeLessThan(10 / 1440);
    expect(Math.abs((roots.get(1) ?? 0) - fullMoon)).toBeLessThan(10 / 1440);
  });

  it('puts the separation on the aspect angle at the solved moment', async () => {
    const engine = await getEngine();
    const fromJd = await engine.julianDay(2024, 4, 9, 0);
    const toJd = await engine.julianDay(2024, 4, 20, 0);
    const roots = await findFirstAspectRoots(engine, [{ bodyA: SUN, bodyB: MOON, angle: 90 }], fromJd, toJd);
    const jd = roots.get(0);
    expect(jd).toBeDefined();
    if (jd === undefined) return;
    const [sun, moon] = await engine.positions(jd, [SUN, MOON]);
    const separation = ((((moon?.longitude ?? 0) - (sun?.longitude ?? 0)) % 360) + 360) % 360;
    expect(Math.abs(separation - 90)).toBeLessThan(0.001);
  });

  it('reports no root for a contact that does not become exact in the window', async () => {
    const engine = await getEngine();
    const fromJd = await engine.julianDay(2024, 4, 5, 0);
    const roots = await findFirstAspectRoots(engine, [{ bodyA: SUN, bodyB: SATURN, angle: 90 }], fromJd, fromJd + 5);
    expect(roots.size).toBe(0);
  });

  it('records no root when a position is missing during bisection (#2243)', async () => {
    const engine = await getEngine();
    const fromJd = await engine.julianDay(2024, 4, 5, 0);
    const toJd = await engine.julianDay(2024, 4, 26, 0);
    const request = [{ bodyA: SUN, bodyB: MOON, angle: 0 }];
    let calls = 0;
    const counting = withPositions(engine, (jd, bodies, options) => {
      calls += 1;
      return engine.positions(jd, bodies, options);
    });
    expect((await findFirstAspectRoots(counting, request, fromJd, toJd)).get(0)).toBeDefined();
    const sampleCalls = Math.ceil((toJd - fromJd) / 0.5) + 1;
    expect(calls).toBeGreaterThan(sampleCalls);

    let seen = 0;
    const failing = withPositions(engine, async (jd, bodies, options) => {
      seen += 1;
      const result = await engine.positions(jd, bodies, options);
      return seen > sampleCalls ? [] : result;
    });
    const roots = await findFirstAspectRoots(failing, request, fromJd, toJd);
    expect(roots.has(0)).toBe(false);
  });
});
