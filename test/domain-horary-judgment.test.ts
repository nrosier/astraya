/**
 * Unit tests for horary judgment (#552) — pure fixtures for `judgePerfection`/`significatorOf`,
 * plus one real-engine integration test for `judgeHorary` end to end.
 */
import { describe, expect, it } from 'vitest';
import { bodyByKey } from '../src/astrology/bodies.js';
import { receptionsOf } from '../src/astrology/reception.js';
import type { Aspect } from '../src/astrology/aspects.js';
import type { BodyPosition } from '../src/ephemeris/types.js';
import {
  contactKey,
  judgeHorary,
  judgeHoraryWithMotion,
  judgePerfection,
  orderIsEstimated,
  receptionAidsPerfection,
  significatorOf,
} from '../src/domain/horary-judgment.js';
import { computeChartData, type ChartData } from '../src/domain/chart-compute.js';
import { computeHoraryChart, HORARY_ORB_PROFILE } from '../src/domain/horary.js';
import { CITED_ORB_PRESETS } from '../src/astrology/orb-profiles.js';
import { getEngine } from './engine-harness.js';

const SUN = bodyByKey('sun')?.id;
const MOON = bodyByKey('moon')?.id;
const MARS = bodyByKey('mars')?.id;
const VENUS = bodyByKey('venus')?.id;
const JUPITER = bodyByKey('jupiter')?.id;
const SATURN = bodyByKey('saturn')?.id;
if (
  SUN === undefined ||
  MOON === undefined ||
  MARS === undefined ||
  VENUS === undefined ||
  JUPITER === undefined ||
  SATURN === undefined
) {
  throw new Error('fixture bug: a classical planet is missing from BODIES');
}

function aspect(bodyA: number, bodyB: number, applying: boolean, orb = 1): Aspect {
  return {
    bodyA,
    bodyB,
    aspect: { key: 'trine', name: 'Trine', angle: 120, family: 'major', tone: 'soft' },
    separation: 120 + orb,
    orb,
    allowedOrb: 8,
    applying,
  };
}

/** An exact aspect (orb 0) as the engine writes it: `motion: 'exact'` and `applying` false (applying means motion is 'applying'). */
function exactAspect(bodyA: number, bodyB: number): Aspect {
  return { ...aspect(bodyA, bodyB, false, 0), separation: 120, motion: 'exact' };
}

/** An indeterminate aspect (equal speeds, not exact): neither applying nor separating. */
function indeterminateAspect(bodyA: number, bodyB: number, orb = 1): Aspect {
  return { ...aspect(bodyA, bodyB, false, orb), motion: 'indeterminate' };
}

// Positions for the two cases. The Sun (querent) at 0 deg, the Moon (quesited) at 10 deg, the direct
// aspect forming. A third planet between them at 5 deg interposes (prohibition). A third planet at
// 20 deg, past the Moon, reaches only the Moon (frustration).
const pos = (body: number, longitude: number): BodyPosition => ({
  body,
  longitude,
  latitude: 0,
  longitudeSpeed: 1,
  latitudeSpeed: 0,
  distance: 1,
  distanceSpeed: 0,
  retrograde: false,
});

describe('significatorOf (#552)', () => {
  it('is the ruler of the house cusp sign', () => {
    const cusps = [0, 10, 40, 70, 100, 130, 160, 190, 220, 250, 280, 310, 340];
    // House 1 cusp at 10° (Aries) — ruled by Mars.
    expect(significatorOf(1, cusps).ruler).toBe(MARS);
  });
});

describe('judgePerfection (#552)', () => {
  it('finds direct applying-aspect perfection first, outranking everything else', () => {
    const aspects = [aspect(SUN, MOON, true)];
    expect(judgePerfection(aspects, SUN, MOON)).toEqual({ kind: 'directAspect', aspect: aspects[0] });
  });

  it('does not perfect by a separating direct aspect', () => {
    const aspects = [aspect(SUN, MOON, false)];
    expect(judgePerfection(aspects, SUN, MOON).kind).not.toBe('directAspect');
  });

  it('finds translation of light: a third body separating from one significator, applying to the other', () => {
    const aspects = [
      aspect(MARS, SUN, false), // Mars separating from the querent (Sun)
      aspect(MARS, MOON, true), // Mars applying to the quesited (Moon) — carries the light
    ];
    const result = judgePerfection(aspects, SUN, MOON);
    expect(result.kind).toBe('translation');
    expect(result.thirdBody).toBe(MARS);
  });

  it('finds collection of light: a weightier third body applying from both significators and received by both', () => {
    const aspects = [aspect(SATURN, SUN, true), aspect(SATURN, MOON, true)];
    // Saturn at 255.5 deg (Sagittarius) in a day chart: receptionsOf is non-empty for both the Sun and the Moon.
    const positions = [pos(SUN, 0), pos(MOON, 10), pos(SATURN, 255.5)];
    const context = { sect: 'day' as const, rulershipScheme: 'traditional' as const };
    expect(receptionsOf(SATURN, 255.5, SUN, 'day').length).toBeGreaterThan(0);
    expect(receptionsOf(SATURN, 255.5, MOON, 'day').length).toBeGreaterThan(0);
    const result = judgePerfection(aspects, SUN, MOON, positions, undefined, context);
    expect(result.kind).toBe('collection');
    expect(result.thirdBody).toBe(SATURN);
  });

  it('finds prohibition: a third body applying to a significator with a tighter orb than the significators’ own aspect', () => {
    const aspects = [
      aspect(SUN, MOON, true, 5), // the "real" direction, 5° to go
      aspect(VENUS, SUN, true, 1), // Venus intervenes first — tighter orb
    ];
    const result = judgePerfection(aspects, SUN, MOON);
    expect(result.kind).toBe('prohibition');
    expect(result.thirdBody).toBe(VENUS);
  });

  it('is none when no classical planet connects the significators at all', () => {
    expect(judgePerfection([], SUN, MOON)).toEqual({ kind: 'none' });
  });

  it('prefers direct aspect over prohibition when the direct aspect itself has the tightest orb', () => {
    const aspects = [aspect(SUN, MOON, true, 1), aspect(VENUS, SUN, true, 5)];
    expect(judgePerfection(aspects, SUN, MOON).kind).toBe('directAspect');
  });

  it('uses relative motion, rather than orb alone, to identify the first perfection', () => {
    const aspects = [aspect(SUN, MOON, true, 5), aspect(VENUS, SUN, true, 1)];
    const positions = [
      {
        body: SUN,
        longitude: 0,
        latitude: 0,
        distance: 1,
        longitudeSpeed: 1,
        latitudeSpeed: 0,
        distanceSpeed: 0,
        retrograde: false,
      },
      {
        body: MOON,
        longitude: 125,
        latitude: 0,
        distance: 1,
        longitudeSpeed: 0.9,
        latitudeSpeed: 0,
        distanceSpeed: 0,
        retrograde: false,
      },
      {
        body: VENUS,
        longitude: 120,
        latitude: 0,
        distance: 1,
        longitudeSpeed: 0.99,
        latitudeSpeed: 0,
        distanceSpeed: 0,
        retrograde: false,
      },
    ];
    const result = judgePerfection(aspects, SUN, MOON, positions);
    expect(result.kind).toBe('directAspect');
    expect(result.timeToPerfectDays).toBeCloseTo(50);
  });

  it('reports prohibition when a third planet interposes between the significators (Lilly, p. 71)', () => {
    const aspects = [aspect(SUN, MOON, true, 5), aspect(VENUS, MOON, true, 1)];
    const positions = [pos(SUN, 0), pos(MOON, 10), pos(VENUS, 5)];
    const result = judgePerfection(aspects, SUN, MOON, positions);
    expect(result.kind).toBe('prohibition');
    expect(result.thirdBody).toBe(VENUS);
  });

  it('reports frustration when a third planet reaches the heavier significator without interposing (Lilly, p. 72)', () => {
    const aspects = [aspect(SUN, MOON, true, 5), aspect(VENUS, MOON, true, 1)];
    const positions = [pos(SUN, 0), pos(MOON, 10), pos(VENUS, 20)];
    const result = judgePerfection(aspects, SUN, MOON, positions);
    expect(result.kind).toBe('frustration');
    expect(result.thirdBody).toBe(VENUS);
    expect(result.impedimentBody).toBe(MOON);
  });

  it('keeps a sign change before perfection as its own result, not frustration (#798)', () => {
    const aspects = [aspect(SUN, MOON, true, 5)];
    const result = judgePerfection(aspects, SUN, MOON, undefined, {
      signChangeDays: new Map([[SUN, 2]]),
    });
    expect(result.kind).toBe('signChange');
    expect(result.impedimentBody).toBe(SUN);
  });

  it('reports refranation when a significator stations before perfection', () => {
    const aspects = [aspect(SUN, MOON, true, 5)];
    const result = judgePerfection(aspects, SUN, MOON, undefined, {
      stationDays: new Map([[MOON, 2]]),
    });
    expect(result.kind).toBe('refranation');
    expect(result.impedimentBody).toBe(MOON);
  });
});

describe('judgePerfection reads the aspect motion state (#2087)', () => {
  // Venus moves at 1.5 deg/day against the others' 1, so a relative speed exists and timeToPerfect is defined.
  const at = (body: number, longitude: number): BodyPosition => ({
    body,
    longitude,
    latitude: 0,
    longitudeSpeed: body === VENUS ? 1.5 : 1,
    latitudeSpeed: 0,
    distance: 1,
    distanceSpeed: 0,
    retrograde: false,
  });

  it('treats an exact direct aspect as a direct perfection (owner decision: exact applies)', () => {
    const aspects = [exactAspect(SUN, MOON)];
    expect(judgePerfection(aspects, SUN, MOON)).toEqual({ kind: 'directAspect', aspect: aspects[0] });
  });

  it('does not perfect by an indeterminate direct aspect', () => {
    const aspects = [indeterminateAspect(SUN, MOON)];
    expect(judgePerfection(aspects, SUN, MOON)).toEqual({ kind: 'none' });
  });

  it('does not translate when the third body is exact to one significator and applying to the other', () => {
    const aspects = [exactAspect(MARS, SUN), aspect(MARS, MOON, true)];
    // Mars at 255.5 deg in a day chart is weightier than the Sun and Moon and received by both.
    const positions = [pos(SUN, 0), pos(MOON, 10), pos(MARS, 255.5)];
    expect(receptionsOf(MARS, 255.5, SUN, 'day').length).toBeGreaterThan(0);
    expect(receptionsOf(MARS, 255.5, MOON, 'day').length).toBeGreaterThan(0);
    const result = judgePerfection(aspects, SUN, MOON, positions, undefined, {
      sect: 'day',
      rulershipScheme: 'traditional',
    });
    expect(result.kind).not.toBe('translation');
    // Exact applies to both, so the same pair is a collection instead.
    expect(result.kind).toBe('collection');
    expect(result.thirdBody).toBe(MARS);
  });

  it('still translates when the third body is strictly separating from one significator and applying to the other', () => {
    const aspects = [aspect(MARS, SUN, false), aspect(MARS, MOON, true)];
    const result = judgePerfection(aspects, SUN, MOON);
    expect(result.kind).toBe('translation');
    expect(result.thirdBody).toBe(MARS);
  });

  it('ignores an indeterminate third body in translation', () => {
    const fromQuerent = [indeterminateAspect(MARS, SUN), aspect(MARS, MOON, true)];
    expect(judgePerfection(fromQuerent, SUN, MOON)).toEqual({ kind: 'none' });
    const toQuesited = [aspect(MARS, SUN, false), indeterminateAspect(MARS, MOON)];
    expect(judgePerfection(toQuesited, SUN, MOON)).toEqual({ kind: 'none' });
  });

  it('ignores an indeterminate third body in collection', () => {
    const aspects = [indeterminateAspect(SATURN, SUN), aspect(SATURN, MOON, true)];
    expect(judgePerfection(aspects, SUN, MOON)).toEqual({ kind: 'none' });
    const both = [indeterminateAspect(SATURN, SUN), indeterminateAspect(SATURN, MOON)];
    expect(judgePerfection(both, SUN, MOON)).toEqual({ kind: 'none' });
  });

  it('ignores an indeterminate third body in prohibition and frustration', () => {
    const aspects = [aspect(SUN, MOON, true, 5), indeterminateAspect(VENUS, MOON, 0.5)];
    expect(judgePerfection(aspects, SUN, MOON).kind).toBe('directAspect');
  });

  // Doctrinal note (#2087, for astrologer review): an exact third body gets timeToPerfect 0, and the strict
  // `<` against the direct aspect's timing makes any exact third body "arrive first" at a wider direct aspect.
  it('pins: an exact third body that interposes prohibits a wider direct aspect, timeToPerfect 0', () => {
    const aspects = [aspect(SUN, MOON, true, 5), exactAspect(VENUS, MOON)];
    const positions = [at(SUN, 0), at(MOON, 10), at(VENUS, 5)];
    const result = judgePerfection(aspects, SUN, MOON, positions);
    expect(result.kind).toBe('prohibition');
    expect(result.thirdBody).toBe(VENUS);
    expect(result.timeToPerfectDays).toBe(0);
  });

  it('pins: an exact third body past the significator frustrates a wider direct aspect, timeToPerfect 0', () => {
    const aspects = [aspect(SUN, MOON, true, 5), exactAspect(VENUS, MOON)];
    const positions = [at(SUN, 0), at(MOON, 10), at(VENUS, 20)];
    const result = judgePerfection(aspects, SUN, MOON, positions);
    expect(result.kind).toBe('frustration');
    expect(result.thirdBody).toBe(VENUS);
    expect(result.impedimentBody).toBe(MOON);
    expect(result.timeToPerfectDays).toBe(0);
  });

  it('pins: an exact direct aspect is not frustrated by an exact third body (0 < 0 is false)', () => {
    const aspects = [exactAspect(SUN, MOON), exactAspect(VENUS, MOON)];
    const positions = [at(SUN, 0), at(MOON, 10), at(VENUS, 20)];
    expect(judgePerfection(aspects, SUN, MOON, positions).kind).toBe('directAspect');
  });
});

describe('judgePerfection enforces the one-year cap (#2242)', () => {
  const slow = (body: number, longitude: number, longitudeSpeed: number): BodyPosition => ({
    body,
    longitude,
    latitude: 0,
    longitudeSpeed,
    latitudeSpeed: 0,
    distance: 1,
    distanceSpeed: 0,
    retrograde: false,
  });

  it('does not report a direct aspect estimated at more than 365 days as a perfection time', () => {
    // Orb 5 deg at a relative speed of 0.01 deg/day is an estimate of 500 days.
    const aspects = [aspect(SUN, MOON, true, 5)];
    const positions = [slow(SUN, 0, 1), slow(MOON, 10, 1.01)];
    const result = judgePerfection(aspects, SUN, MOON, positions);
    expect(result.kind).toBe('directAspect');
    expect(result.timeToPerfectDays).toBeUndefined();
    expect(result.fromEphemeris).toBeUndefined();
  });

  it('pins: a direct aspect estimated inside 365 days keeps its estimate, labelled estimated', () => {
    // Orb 5 deg at a relative speed of 0.05 deg/day is an estimate of 100 days.
    const aspects = [aspect(SUN, MOON, true, 5)];
    const positions = [slow(SUN, 0, 1), slow(MOON, 10, 1.05)];
    const result = judgePerfection(aspects, SUN, MOON, positions);
    expect(result.kind).toBe('directAspect');
    expect(result.timeToPerfectDays).toBeCloseTo(100, 6);
    expect(result.fromEphemeris).toBeUndefined();
  });
});

describe('collection and order (#2100)', () => {
  const MERCURY = bodyByKey('mercury')?.id;
  if (MERCURY === undefined) throw new Error('fixture bug: mercury missing from BODIES');
  const day = { sect: 'day' as const, rulershipScheme: 'traditional' as const };
  const moving = (body: number, longitude: number, longitudeSpeed: number): BodyPosition => ({
    ...pos(body, longitude),
    longitudeSpeed,
  });

  it('the audit’s Mercury case: the fastest planet does not collect', () => {
    // Audit A-07: Mars 92 deg (0.50/day), Saturn 59 deg (0.03/day), Mercury 356 deg (1.50/day) applying to both.
    const positions = [moving(MARS, 92, 0.5), moving(SATURN, 59, 0.03), moving(MERCURY, 356, 1.5)];
    const aspects = [aspect(MERCURY, MARS, true), aspect(MERCURY, SATURN, true)];
    // Saturn does not receive Mercury at 356 deg, so condition (c) fails too; the next test isolates the weight.
    expect(receptionsOf(MERCURY, 356, MARS, 'day').length).toBeGreaterThan(0);
    expect(receptionsOf(MERCURY, 356, SATURN, 'day').length).toBe(0);
    expect(judgePerfection(aspects, MARS, SATURN, positions, undefined, day).kind).not.toBe('collection');
  });

  it('a lighter planet received by both significators does not collect: weight alone decides', () => {
    // Mercury at 58.5 deg is received by both Mars and Saturn, but Mercury is lighter than both.
    const positions = [moving(MARS, 92, 0.5), moving(SATURN, 59, 0.03), moving(MERCURY, 58.5, 1.5)];
    const aspects = [aspect(MERCURY, MARS, true), aspect(MERCURY, SATURN, true)];
    expect(receptionsOf(MERCURY, 58.5, MARS, 'day').length).toBeGreaterThan(0);
    expect(receptionsOf(MERCURY, 58.5, SATURN, 'day').length).toBeGreaterThan(0);
    expect(judgePerfection(aspects, MARS, SATURN, positions, undefined, day).kind).not.toBe('collection');
  });

  it('a weightier planet received by both collects', () => {
    const positions = [pos(SUN, 0), pos(MOON, 10), pos(JUPITER, 251.5)];
    const aspects = [aspect(JUPITER, SUN, true), aspect(JUPITER, MOON, true)];
    expect(receptionsOf(JUPITER, 251.5, SUN, 'day').length).toBeGreaterThan(0);
    expect(receptionsOf(JUPITER, 251.5, MOON, 'day').length).toBeGreaterThan(0);
    const result = judgePerfection(aspects, SUN, MOON, positions, undefined, day);
    expect(result.kind).toBe('collection');
    expect(result.thirdBody).toBe(JUPITER);
  });

  it('a weightier planet received by only one does not collect', () => {
    const positions = [pos(SUN, 100), pos(MOON, 110), pos(SATURN, 0.5)];
    const aspects = [aspect(SATURN, SUN, true), aspect(SATURN, MOON, true)];
    expect(receptionsOf(SATURN, 0.5, SUN, 'day').length).toBeGreaterThan(0);
    expect(receptionsOf(SATURN, 0.5, MOON, 'day').length).toBe(0);
    expect(judgePerfection(aspects, SUN, MOON, positions, undefined, day).kind).not.toBe('collection');
  });

  it('does not establish collection without positions and context', () => {
    const aspects = [aspect(SATURN, SUN, true), aspect(SATURN, MOON, true)];
    expect(judgePerfection(aspects, SUN, MOON)).toEqual({ kind: 'none' });
  });

  it('refranation: a station after the estimated perfection is not refranation', () => {
    // Relative speed 0.5 deg/day over a 5 deg orb: perfection in 10 days. The Moon stations at day 12.
    const positions = [moving(SUN, 0, 1), moving(MOON, 125, 0.5)];
    const aspects = [aspect(SUN, MOON, true, 5)];
    const late = judgePerfection(aspects, SUN, MOON, positions, { stationDays: new Map([[MOON, 12]]) });
    expect(late.kind).toBe('directAspect');
    expect(late.timeToPerfectDays).toBeCloseTo(10);
    const early = judgePerfection(aspects, SUN, MOON, positions, { stationDays: new Map([[MOON, 8]]) });
    expect(early.kind).toBe('refranation');
  });

  it('interference: equal estimated times do not prohibit (strict order)', () => {
    // Direct: orb 5 at 0.5 deg/day = 10 days. Venus to the Sun: orb 2.5 at 0.25 deg/day = 10 days.
    const positions = [moving(SUN, 0, 1), moving(MOON, 10, 0.5), moving(VENUS, 5, 0.75)];
    const equal = [aspect(SUN, MOON, true, 5), aspect(VENUS, SUN, true, 2.5)];
    expect(judgePerfection(equal, SUN, MOON, positions).kind).toBe('directAspect');
    const sooner = [aspect(SUN, MOON, true, 5), aspect(VENUS, SUN, true, 2)];
    expect(judgePerfection(sooner, SUN, MOON, positions).kind).toBe('prohibition');
  });

  it('sign-boundary perfection: perfection before the ingress stays directAspect; after it, signChange', () => {
    const positions = [moving(SUN, 0, 1), moving(MOON, 125, 0.5)];
    const aspects = [aspect(SUN, MOON, true, 5)];
    expect(judgePerfection(aspects, SUN, MOON, positions, { signChangeDays: new Map([[SUN, 12]]) }).kind).toBe(
      'directAspect',
    );
    const result = judgePerfection(aspects, SUN, MOON, positions, { signChangeDays: new Map([[SUN, 8]]) });
    expect(result.kind).toBe('signChange');
    expect(result.impedimentBody).toBe(SUN);
  });

  it('an exact contact to one significator is not translation', () => {
    // Exact to the Moon, applying to the Sun: exact is not separating, so nothing is carried away from the Moon.
    const aspects = [exactAspect(MARS, MOON), aspect(MARS, SUN, true)];
    expect(judgePerfection(aspects, SUN, MOON).kind).not.toBe('translation');
  });
});

describe('fixtures for #2100', () => {
  const MERCURY = bodyByKey('mercury')?.id;
  if (MERCURY === undefined) throw new Error('fixture bug: mercury missing from BODIES');
  const day = { sect: 'day' as const, rulershipScheme: 'traditional' as const };
  const moving = (body: number, longitude: number, longitudeSpeed: number): BodyPosition => ({
    ...pos(body, longitude),
    longitudeSpeed,
  });

  it('interference: two third bodies at equal estimated times do not prohibit (strict order, #2100)', () => {
    // Direct Sun–Moon: orb 5 at relative 0.5 deg/day = 10 days. Each interferer to the Sun: orb 2.5 at relative
    // 0.25 deg/day = 10 days. Both sit between the Sun (0 deg) and the Moon (10 deg), so each would interpose.
    const positions = [moving(SUN, 0, 1), moving(MOON, 10, 0.5), moving(VENUS, 4, 0.75), moving(MERCURY, 6, 1.25)];
    const direct = aspect(SUN, MOON, true, 5);
    // Precondition: the direct timing is 10 days, and an interferer at orb 2.4 (9.6 days) does prohibit, which
    // shows the same formula puts orb 2.5 at exactly 10 days.
    expect(judgePerfection([direct], SUN, MOON, positions)).toEqual({
      kind: 'directAspect',
      aspect: direct,
      timeToPerfectDays: 10,
    });
    const sooner = judgePerfection([direct, aspect(VENUS, SUN, true, 2.4)], SUN, MOON, positions);
    expect(sooner.kind).toBe('prohibition');
    expect(sooner.timeToPerfectDays).toBeCloseTo(9.6);
    // Each equal-time third body alone, and both together, do not prohibit under the strict `<`.
    expect(judgePerfection([direct, aspect(VENUS, SUN, true, 2.5)], SUN, MOON, positions).kind).toBe('directAspect');
    expect(judgePerfection([direct, aspect(MERCURY, SUN, true, 2.5)], SUN, MOON, positions).kind).toBe('directAspect');
    const both = [direct, aspect(VENUS, SUN, true, 2.5), aspect(MERCURY, SUN, true, 2.5)];
    expect(judgePerfection(both, SUN, MOON, positions).kind).toBe('directAspect');
  });

  it('sign-boundary perfection: perfection before the ingress stays directAspect; after it, signChange (#2100)', () => {
    // Direct Sun–Moon: orb 5 at relative 0.5 deg/day = 10 days. The Moon is the significator that changes sign.
    const positions = [moving(SUN, 0, 1), moving(MOON, 125, 0.5)];
    const aspects = [aspect(SUN, MOON, true, 5)];
    // Precondition: the perfection falls at 10 days.
    expect(judgePerfection(aspects, SUN, MOON, positions).timeToPerfectDays).toBeCloseTo(10);
    // Ingress at 10.1 days: perfection (10) falls before it, so the direct aspect stands.
    const before = judgePerfection(aspects, SUN, MOON, positions, { signChangeDays: new Map([[MOON, 10.1]]) });
    expect(before.kind).toBe('directAspect');
    // Ingress at 9.9 days: perfection (10) falls after it, so it is a sign change.
    const after = judgePerfection(aspects, SUN, MOON, positions, { signChangeDays: new Map([[MOON, 9.9]]) });
    expect(after.kind).toBe('signChange');
    expect(after.impedimentBody).toBe(MOON);
  });

  it('simultaneous links: two prohibitors perfecting at the same estimated time give a stable kind (#2100)', () => {
    // Venus (4 deg) and Mercury (6 deg) both sit between the Sun and the Moon. Each applies to the Sun at orb 2 and
    // relative 0.25 deg/day = 8 days, sooner than the direct 10 days. Which of the two is reported is not asserted:
    // the owner's "Heaviest wins" decision (#2100) covers collection only, not a tie between prohibitors.
    const positions = [moving(SUN, 0, 1), moving(MOON, 10, 0.5), moving(VENUS, 4, 0.75), moving(MERCURY, 6, 1.25)];
    const direct = aspect(SUN, MOON, true, 5);
    // Precondition: each contact alone reports 8 days, and the direct aspect reports 10.
    expect(judgePerfection([direct, aspect(VENUS, SUN, true, 2)], SUN, MOON, positions).timeToPerfectDays).toBeCloseTo(
      8,
    );
    expect(
      judgePerfection([direct, aspect(MERCURY, SUN, true, 2)], SUN, MOON, positions).timeToPerfectDays,
    ).toBeCloseTo(8);
    expect(judgePerfection([direct], SUN, MOON, positions).timeToPerfectDays).toBeCloseTo(10);
    const aspects = [direct, aspect(VENUS, SUN, true, 2), aspect(MERCURY, SUN, true, 2)];
    const first = judgePerfection(aspects, SUN, MOON, positions);
    expect(first.kind).toBe('prohibition');
    expect([VENUS, MERCURY]).toContain(first.thirdBody);
    expect(first.timeToPerfectDays).toBeCloseTo(8);
    // Repeated calls and a reversed array give the same result: nothing depends on array order here.
    expect(judgePerfection(aspects, SUN, MOON, positions)).toEqual(first);
    expect(judgePerfection([...aspects].reverse(), SUN, MOON, positions)).toEqual(first);
  });

  it('simultaneous links: two collectors applying to both significators give the same kind in any array order (#2100)', () => {
    // Saturn (255.5 deg) and Jupiter (251.5 deg) are both weightier than the Sun and Moon, and both receive
    // the Sun and Moon by dignity in a day chart. Both apply to both significators with equal orbs.
    const positions = [pos(SUN, 0), pos(MOON, 10), pos(SATURN, 255.5), pos(JUPITER, 251.5)];
    const aspects = [
      aspect(SATURN, SUN, true, 1),
      aspect(SATURN, MOON, true, 1),
      aspect(JUPITER, SUN, true, 1),
      aspect(JUPITER, MOON, true, 1),
    ];
    // Precondition: each of the four links has a reception by its significator.
    expect(receptionsOf(SATURN, 255.5, SUN, 'day').length).toBeGreaterThan(0);
    expect(receptionsOf(SATURN, 255.5, MOON, 'day').length).toBeGreaterThan(0);
    expect(receptionsOf(JUPITER, 251.5, SUN, 'day').length).toBeGreaterThan(0);
    expect(receptionsOf(JUPITER, 251.5, MOON, 'day').length).toBeGreaterThan(0);
    const first = judgePerfection(aspects, SUN, MOON, positions, undefined, day);
    expect(first.kind).toBe('collection');
    // Owner decision (#2100, "Heaviest wins"): the first qualifying planet in weight order collects, so Saturn.
    expect(first.thirdBody).toBe(SATURN);
    expect(judgePerfection([...aspects].reverse(), SUN, MOON, positions, undefined, day)).toEqual(first);
  });
});

describe('reception-aided perfection (#552)', () => {
  const mutualReception = { kind: 'mutual' as const, aFromB: [], bFromA: [], sameDignityType: false };

  it('counts reception as testimony only when an applying perfection is already present', () => {
    expect(receptionAidsPerfection({ kind: 'directAspect' }, mutualReception)).toBe(true);
    expect(receptionAidsPerfection({ kind: 'translation', thirdBody: VENUS }, mutualReception)).toBe(true);
    expect(receptionAidsPerfection({ kind: 'prohibition', thirdBody: MARS }, mutualReception)).toBe(false);
    expect(
      receptionAidsPerfection(
        { kind: 'directAspect' },
        { kind: 'none', aFromB: [], bFromA: [], sameDignityType: false },
      ),
    ).toBe(false);
  });
});

describe('Lilly merchant-ship worked judgment (#552)', () => {
  it('models Lilly’s Cancer ascendant, applying Moon–Jupiter trine, and stated two-day timing', () => {
    // Lilly, *Christian Astrology* II (1647), pp. 162–64: the merchant’s ship is signified by
    // Cancer/Moon, and Lilly judges the Moon’s imminent trine to Jupiter to perfect that night or
    // in two days. His prose gives the conclusion rather than a modern speed table, so the
    // normalized relative-motion fixture below encodes only its published two-day interval.
    const cusps = [0, 101.55, 130, 160, 190, 220, 250, 280, 310, 340, 10, 40, 70];
    expect(significatorOf(1, cusps).ruler).toBe(MOON);
    const perfection = judgePerfection([aspect(MOON, JUPITER, true, 0.5)], MOON, JUPITER, [
      {
        body: MOON,
        longitude: 0,
        latitude: 0,
        distance: 1,
        longitudeSpeed: 0.5,
        latitudeSpeed: 0,
        distanceSpeed: 0,
        retrograde: false,
      },
      {
        body: JUPITER,
        longitude: 120.5,
        latitude: 0,
        distance: 1,
        longitudeSpeed: 0.25,
        latitudeSpeed: 0,
        distanceSpeed: 0,
        retrograde: false,
      },
    ]);
    expect(perfection.kind).toBe('directAspect');
    expect(perfection.timeToPerfectDays).toBeCloseTo(2);
  });
});

describe('judgeHorary end to end (#552)', () => {
  it('against the real engine: reports significators, perfection, reception, and radicality together', async () => {
    const engine = await getEngine();
    const data: ChartData = await computeChartData(
      {
        civil: { year: 1990, month: 6, day: 15, hour: 14, minute: 30, second: 0 },
        coordinates: { latitude: 38.7478, longitude: -85.0672 },
        offsetOverrideMinutes: -300,
      },
      engine,
    );
    const judgment = judgeHorary(data, 7, { isVoidOfCourse: false });
    expect(judgment.querent.house).toBe(1);
    expect(judgment.quesited.house).toBe(7);
    expect(judgment.querent.ruler).toBeTypeOf('number');
    expect(judgment.quesited.ruler).toBeTypeOf('number');
    expect(['none', 'directAspect', 'translation', 'collection', 'prohibition']).toContain(judgment.perfection.kind);
    expect(['none', 'oneWay', 'mutual']).toContain(judgment.reception.kind);
    expect(typeof judgment.radical).toBe('boolean');
    expect(judgment.considerations).toHaveLength(5);
  });

  it('threads the caller-supplied void-of-course flag through to radicality, since this module cannot compute it itself', async () => {
    const engine = await getEngine();
    const data: ChartData = await computeChartData(
      {
        civil: { year: 1990, month: 6, day: 15, hour: 14, minute: 30, second: 0 },
        coordinates: { latitude: 38.7478, longitude: -85.0672 },
        offsetOverrideMinutes: -300,
      },
      engine,
    );
    const notVoid = judgeHorary(data, 7, { isVoidOfCourse: false });
    const isVoid = judgeHorary(data, 7, { isVoidOfCourse: true });
    expect(notVoid.considerations.find((c) => c.key === 'moon-void-of-course')?.applies).toBe(false);
    expect(isVoid.considerations.find((c) => c.key === 'moon-void-of-course')?.applies).toBe(true);
  });
});

describe('horary perfection uses only the Ptolemaic aspects, in Lilly moieties (#1960)', () => {
  function semisquare(bodyA: number, bodyB: number): Aspect {
    return {
      bodyA,
      bodyB,
      aspect: { key: 'semisquare', name: 'Semisquare', angle: 45, family: 'minor', tone: 'hard' },
      separation: 45,
      orb: 0,
      allowedOrb: 2.5,
      applying: true,
    };
  }

  it('does not perfect by an exact, applying minor aspect (a semisquare)', () => {
    expect(judgePerfection([semisquare(SUN, MOON)], SUN, MOON).kind).toBe('none');
  });

  it('does not use a minor aspect as the carrier of a translation or collection', () => {
    expect(judgePerfection([semisquare(MARS, SUN), semisquare(MARS, MOON)], SUN, MOON).kind).toBe('none');
  });

  it('still perfects by a major aspect, even when a minor aspect between the same pair is listed first', () => {
    const trine = aspect(SUN, MOON, true);
    expect(judgePerfection([semisquare(SUN, MOON), trine], SUN, MOON)).toEqual({ kind: 'directAspect', aspect: trine });
  });

  it('computes the horary chart in the moieties of lilly-1647-first-v1, and a major aspect inside them perfects', async () => {
    const engine = await getEngine();
    expect(HORARY_ORB_PROFILE).toBe('lilly-1647-first-v1');
    const moieties = CITED_ORB_PRESETS[HORARY_ORB_PROFILE].bodyOrbs;
    let checked = 0;
    for (let i = 0; i < 40 && checked < 3; i++) {
      const chart = await computeHoraryChart(
        {
          civil: { year: 2024, month: 3, day: 1 + (i % 28), hour: (i * 5) % 24, minute: 0, second: 0 },
          coordinates: { latitude: 51.5072, longitude: -0.1276 },
          zoneOverride: 'Europe/London',
        },
        engine,
      );
      for (const found of chart.data.aspects) {
        const keyA = bodyKeyOf(found.bodyA);
        const keyB = bodyKeyOf(found.bodyB);
        const halfA = moieties[keyA];
        const halfB = moieties[keyB];
        if (halfA === undefined || halfB === undefined) continue;
        expect(found.aspect.family).toBe('major');
        expect(found.allowedOrb).toBeCloseTo(halfA + halfB, 9);
        expect(found.orb).toBeLessThanOrEqual(found.allowedOrb);
        if (found.applying) {
          const result = judgePerfection([found], found.bodyA, found.bodyB);
          expect(result.kind).toBe('directAspect');
          expect(result.aspect).toBe(found);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  }, 120_000);
});

function bodyKeyOf(id: number): string {
  for (const key of ['saturn', 'jupiter', 'mars', 'sun', 'venus', 'mercury', 'moon', 'uranus', 'neptune', 'pluto']) {
    if (bodyByKey(key)?.id === id) return key;
  }
  return String(id);
}

describe('solved contact order (#2177)', () => {
  const sunAt = (longitude: number, speed: number): BodyPosition => ({ ...pos(SUN, longitude), longitudeSpeed: speed });
  const moonAt = (longitude: number, speed: number): BodyPosition => ({
    ...pos(MOON, longitude),
    longitudeSpeed: speed,
  });
  const venusAt = (longitude: number, speed: number): BodyPosition => ({
    ...pos(VENUS, longitude),
    longitudeSpeed: speed,
  });

  it('a solved root overrides the constant-speed order: a slow-estimated third body that solves later no longer prohibits', () => {
    const positions = [sunAt(0, 1), moonAt(10, 1), venusAt(5, 1)];
    const direct = aspect(SUN, MOON, true, 2);
    const third = aspect(VENUS, SUN, true, 1);
    // Estimate: the direct aspect perfects in 2 / 0 = undefined, so the orb decides and the third body (orb 1) prohibits.
    expect(judgePerfection([direct, third], SUN, MOON, positions).kind).toBe('prohibition');
    const solved = judgePerfection([direct, third], SUN, MOON, positions, {
      contactDays: new Map([
        [contactKey(SUN, MOON), 3],
        [contactKey(VENUS, SUN), 8],
      ]),
    });
    expect(solved.kind).toBe('directAspect');
    expect(solved.timeToPerfectDays).toBe(3);
    expect(solved.fromEphemeris).toBe(true);
  });

  it('a solved root that comes first prohibits and is not labelled estimated', () => {
    const positions = [sunAt(0, 1), moonAt(10, 1), venusAt(5, 1)];
    const direct = aspect(SUN, MOON, true, 2);
    const third = aspect(VENUS, SUN, true, 3);
    const solved = judgePerfection([direct, third], SUN, MOON, positions, {
      contactDays: new Map([
        [contactKey(SUN, MOON), 9],
        [contactKey(VENUS, SUN), 4],
      ]),
    });
    expect(solved.kind).toBe('prohibition');
    expect(solved.timeToPerfectDays).toBe(4);
    expect(solved.fromEphemeris).toBe(true);
    expect(orderIsEstimated(solved.kind, solved.fromEphemeris)).toBe(false);
  });

  it('keeps the estimate, unflagged and labelled, when a contact has no solved root', () => {
    const positions = [sunAt(0, 1), moonAt(10, 1), venusAt(5, 1)];
    const direct = aspect(SUN, MOON, true, 2);
    const third = aspect(VENUS, SUN, true, 1);
    const partly = judgePerfection([direct, third], SUN, MOON, positions, {
      contactDays: new Map([[contactKey(SUN, MOON), 3]]),
    });
    expect(partly.fromEphemeris).toBeUndefined();
    expect(orderIsEstimated(partly.kind, partly.fromEphemeris)).toBe(orderIsEstimated(partly.kind));
    expect(orderIsEstimated('prohibition')).toBe(true);
  });

  it('a mixed pair (direct solved, third estimated) is decided by orb and labelled estimated (#2239)', () => {
    // The Sun trines the Moon (orb 3, solved at 0.5 d); Venus trines the Sun (orb 2, estimated 2 / (3 - 1) = 1 d).
    const positions = [sunAt(0, 1), moonAt(10, 1), venusAt(5, 3)];
    const direct = aspect(SUN, MOON, true, 3);
    const third = aspect(VENUS, SUN, true, 2);
    const mixed = judgePerfection([direct, third], SUN, MOON, positions, {
      contactDays: new Map([[contactKey(SUN, MOON), 0.5]]),
    });
    // Time would say the direct aspect first (0.5 < 1); the orb rule says the tighter third body (2 < 3) perfects first.
    expect(mixed.kind).toBe('prohibition');
    expect(mixed.fromEphemeris).toBeUndefined();
    expect(orderIsEstimated(mixed.kind, mixed.fromEphemeris)).toBe(true);
  });

  it('a mixed pair (direct estimated, third solved) is decided by orb and labelled estimated (#2239)', () => {
    // The Sun trines the Moon (orb 2, estimated 2 / (3 - 1) = 1 d); Venus trines the Sun (orb 3, solved at 0.5 d).
    const positions = [sunAt(0, 1), moonAt(10, 3), venusAt(5, 1)];
    const direct = aspect(SUN, MOON, true, 2);
    const third = aspect(VENUS, SUN, true, 3);
    const contactDays = new Map([[contactKey(VENUS, SUN), 0.5]]);
    const mixed = judgePerfection([direct, third], SUN, MOON, positions, { contactDays });
    // Time would say the solved third body first (0.5 < 1); the orb rule says the direct aspect (2 < 3) is first.
    expect(mixed.kind).toBe('directAspect');
    expect(mixed.fromEphemeris).toBeUndefined();
    expect(orderIsEstimated('prohibition', mixed.fromEphemeris)).toBe(true);
  });

  it('a direct aspect that rejects an estimated third body is not labelled solved (#2240)', () => {
    // The Sun trines the Moon (orb 2, solved at 3 d); Venus trines the Sun (orb 3, estimated only). The orb rule rejects Venus.
    const positions = [sunAt(0, 1), moonAt(10, 1), venusAt(5, 3)];
    const direct = aspect(SUN, MOON, true, 2);
    const third = aspect(VENUS, SUN, true, 3);
    const result = judgePerfection([direct, third], SUN, MOON, positions, {
      contactDays: new Map([[contactKey(SUN, MOON), 3]]),
    });
    expect(result.kind).toBe('directAspect');
    expect(result.timeToPerfectDays).toBe(3);
    expect(result.fromEphemeris).toBeUndefined();
  });

  it('a direct aspect where every compared contact is solved is labelled solved (#2240)', () => {
    const positions = [sunAt(0, 1), moonAt(10, 1), venusAt(5, 3)];
    const direct = aspect(SUN, MOON, true, 2);
    const third = aspect(VENUS, SUN, true, 3);
    const result = judgePerfection([direct, third], SUN, MOON, positions, {
      contactDays: new Map([
        [contactKey(SUN, MOON), 3],
        [contactKey(VENUS, SUN), 8],
      ]),
    });
    expect(result.kind).toBe('directAspect');
    expect(result.timeToPerfectDays).toBe(3);
    expect(result.fromEphemeris).toBe(true);
  });

  it('both contacts estimated keeps the estimate order, unchanged (#2239)', () => {
    const positions = [sunAt(0, 1), moonAt(10, 3), venusAt(5, 3)];
    const direct = aspect(SUN, MOON, true, 3);
    // Venus estimated 2 / (3 - 1) = 1 d against the direct 3 / (3 - 1) = 1.5 d: the third body is first.
    const third = aspect(VENUS, SUN, true, 2);
    const result = judgePerfection([direct, third], SUN, MOON, positions);
    expect(result.kind).toBe('prohibition');
    expect(result.timeToPerfectDays).toBe(1);
    expect(result.fromEphemeris).toBeUndefined();
  });

  it('both contacts solved keeps the solved-time order against the orb, unchanged (#2239)', () => {
    const positions = [sunAt(0, 1), moonAt(10, 3), venusAt(5, 3)];
    const direct = aspect(SUN, MOON, true, 2);
    // The tighter-orb direct aspect solves later (4 d) than the third body (orb 3, 1 d): time wins, not orb.
    const third = aspect(VENUS, SUN, true, 3);
    const result = judgePerfection([direct, third], SUN, MOON, positions, {
      contactDays: new Map([
        [contactKey(SUN, MOON), 4],
        [contactKey(VENUS, SUN), 1],
      ]),
    });
    expect(result.kind).toBe('prohibition');
    expect(result.timeToPerfectDays).toBe(1);
    expect(result.fromEphemeris).toBe(true);
  });

  it('a solved station before the solved root is refranation; after it, direct aspect', () => {
    const positions = [sunAt(0, 1), moonAt(10, 1)];
    const direct = aspect(SUN, MOON, true, 2);
    const contactDays = new Map([[contactKey(SUN, MOON), 6]]);
    const before = judgePerfection([direct], SUN, MOON, positions, {
      contactDays,
      stationDays: new Map([[SUN, 2]]),
      solved: true,
    });
    expect(before.kind).toBe('refranation');
    expect(before.fromEphemeris).toBe(true);
    const after = judgePerfection([direct], SUN, MOON, positions, {
      contactDays,
      stationDays: new Map([[SUN, 9]]),
      solved: true,
    });
    expect(after.kind).toBe('directAspect');
  });

  describe('refranation and sign change show the time of the event they name (#2245)', () => {
    const positions = [sunAt(0, 1), moonAt(10, 1)];
    const direct = aspect(SUN, MOON, true, 2);
    const contactDays = new Map([[contactKey(SUN, MOON), 6]]);

    it('a refranation shows the station time, not the direct contact moment', () => {
      const result = judgePerfection([direct], SUN, MOON, positions, {
        contactDays,
        stationDays: new Map([[SUN, 2]]),
        solved: true,
      });
      expect(result.kind).toBe('refranation');
      expect(result.timeToPerfectDays).toBe(2);
      expect(result.fromEphemeris).toBe(true);
    });

    it('a sign change shows the ingress time, not the direct contact moment', () => {
      const result = judgePerfection([direct], SUN, MOON, positions, {
        contactDays,
        signChangeDays: new Map([[MOON, 3]]),
        solved: true,
      });
      expect(result.kind).toBe('signChange');
      expect(result.timeToPerfectDays).toBe(3);
      expect(result.fromEphemeris).toBe(true);
    });

    it('a refranation with no direct time still shows the station time', () => {
      const result = judgePerfection([direct], SUN, MOON, undefined, {
        stationDays: new Map([[MOON, 20]]),
        solved: true,
        windowDays: 30,
      });
      expect(result.kind).toBe('refranation');
      expect(result.timeToPerfectDays).toBe(20);
    });

    it('a directAspect time is unchanged: the direct contact moment', () => {
      const result = judgePerfection([direct], SUN, MOON, positions, {
        contactDays,
        stationDays: new Map([[SUN, 9]]),
        signChangeDays: new Map([[MOON, 9]]),
        solved: true,
      });
      expect(result.kind).toBe('directAspect');
      expect(result.timeToPerfectDays).toBe(6);
    });
  });

  describe('station and ingress bounded to the direct-aspect window (#2241)', () => {
    // No positions: the direct time is undefined, so only the search window bounds a station or ingress.
    const direct = [aspect(SUN, MOON, true, 5)];

    it('a station outside the window, with no direct time, is not refranation', () => {
      const result = judgePerfection(direct, SUN, MOON, undefined, {
        stationDays: new Map([[MOON, 200]]),
        solved: true,
        windowDays: 30,
      });
      expect(result.kind).toBe('directAspect');
    });

    it('an ingress outside the window, with no direct time, is not a sign change', () => {
      const result = judgePerfection(direct, SUN, MOON, undefined, {
        signChangeDays: new Map([[SUN, 200]]),
        solved: true,
        windowDays: 30,
      });
      expect(result.kind).toBe('directAspect');
    });

    it('a station inside the window, with no direct time, is refranation and stays labelled estimated', () => {
      const result = judgePerfection(direct, SUN, MOON, undefined, {
        stationDays: new Map([[MOON, 20]]),
        solved: true,
        windowDays: 30,
      });
      expect(result.kind).toBe('refranation');
      expect(result.impedimentBody).toBe(MOON);
      expect(result.fromEphemeris).toBeUndefined();
      expect(orderIsEstimated(result.kind, result.fromEphemeris)).toBe(true);
    });

    it('with a direct time the window does not change the comparison against it', () => {
      const positions = [sunAt(0, 1), moonAt(10, 1)];
      const contactDays = new Map([[contactKey(SUN, MOON), 6]]);
      const base = { contactDays, solved: true as const };
      expect(
        judgePerfection(direct, SUN, MOON, positions, { ...base, stationDays: new Map([[SUN, 2]]), windowDays: 1 })
          .kind,
      ).toBe('refranation');
      expect(
        judgePerfection(direct, SUN, MOON, positions, { ...base, stationDays: new Map([[SUN, 9]]), windowDays: 100 })
          .kind,
      ).toBe('directAspect');
    });
  });

  it('against the real engine: the time to perfection is the solved root, where the separation is on the angle', async () => {
    const engine = await getEngine();
    let checked = 0;
    for (let i = 0; i < 40 && checked < 2; i++) {
      const chart = await computeHoraryChart(
        {
          civil: { year: 2024, month: 3, day: 1 + (i % 28), hour: (i * 5) % 24, minute: 0, second: 0 },
          coordinates: { latitude: 51.5072, longitude: -0.1276 },
          zoneOverride: 'Europe/London',
        },
        engine,
      );
      const judgment = await judgeHoraryWithMotion(chart.data, chart.jd, engine, 7, { isVoidOfCourse: false });
      const { perfection } = judgment;
      if (perfection.kind !== 'directAspect' || perfection.aspect === undefined) continue;
      expect(perfection.fromEphemeris).toBe(true);
      const days = perfection.timeToPerfectDays;
      expect(days).toBeDefined();
      if (days === undefined) continue;
      const [a, b] = await engine.positions(chart.jd + days, [perfection.aspect.bodyA, perfection.aspect.bodyB]);
      const separation = ((((b?.longitude ?? 0) - (a?.longitude ?? 0)) % 360) + 360) % 360;
      const nearest = Math.min(
        Math.abs(separation - perfection.aspect.aspect.angle),
        Math.abs(360 - separation - perfection.aspect.aspect.angle),
      );
      expect(nearest).toBeLessThan(0.001);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  }, 300_000);
});
