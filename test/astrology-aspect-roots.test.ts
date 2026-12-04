/**
 * Integration test for findFirstAspectRoots (#2177) against the real Swiss Ephemeris, checked against well-established
 * calendar facts: the new Moon of 2024-04-08 (Sun-Moon conjunction, about 18:21 UT, the total solar eclipse) and the
 * full Moon of 2024-04-23 (opposition, about 23:49 UT).
 */
import { describe, expect, it } from 'vitest';
import { bodyByKey } from '../src/astrology/bodies.js';
import { findFirstAspectRoots } from '../src/astrology/aspect-roots.js';
import { getEngine } from './engine-harness.js';

const SUN = bodyByKey('sun')?.id;
const MOON = bodyByKey('moon')?.id;
const SATURN = bodyByKey('saturn')?.id;
if (SUN === undefined || MOON === undefined || SATURN === undefined) throw new Error('fixture bug: body missing');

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
});
