/**
 * The Ptolemaic and minor aspects between two bodies, with configurable orbs
 * and motion direction (#24). Motion has four states (#2087): `applying`,
 * `exact` (on the aspect angle), `separating`, and `indeterminate` (equal speeds
 * away from exact); `applying` is the only one that sets `AspectMatch.applying`.
 *
 * Purely arithmetic over longitudes and longitude speeds already returned by
 * the ephemeris — no dependency on the engine itself, matching the rest of
 * `src/astrology/**`.
 *
 * The "quintile series" is the family built on a fifth of the circle (72°):
 * quintile and biquintile. The decile (36°, a tenth of the circle) is
 * sometimes lumped in with it by name but is a different division, so it is
 * not part of that series: with the septile (360/7) and novile (40°) it forms
 * the `higher-harmonic` family (#1184), angles exact as 360/n.
 *
 * `harmonicFamilyOf` (#557) is a second, distinct grouping from the major/minor
 * `AspectFamily` above: John Addey's harmonic theory (*Harmonics in Astrology*, 1976, ch. 9, "Harmonics in the
 * Aspect Circle", pp. 67-68; `addey-harmonics-in-astrology-1976`) groups
 * every aspect by the smallest division of the circle it is a multiple of — conjunction = H1,
 * opposition = H2, trine = H3, square = H4, quintile/biquintile = H5 (both multiples of 72°),
 * sextile = H6, semisquare/sesquiquadrate = H8, semisextile/quincunx = H12 — rather than the
 * "major vs minor" distinction, which is a modern practical-use convention with no equivalent
 * claim to a single historical source.
 */

/**
 * @module Aspects
 * @purpose Computes Ptolemaic and minor aspects between bodies, including configurable orbs and the four motion states: applying, exact, separating and indeterminate (`aspectMotionOf` reads the state).
 * @conventions Three orb tiers (major, sextile, minor) widened for luminaries, scaled by a global percentage; Astraya's own defaults, with no verified published source (majors 7°/10° with a luminary, sextile 4°/5°30', minors flat 2°30', Astraya's convention (#869): Avelar p.238 and Marks p.73 give ranges, not this value); minor and higher-harmonic (decile, septile, novile; angles exactly 360/n; same flat 2°30' tier as the minors, no published source claimed, #1184) aspects are opt-in via enabledMinorAspects; `harmonicFamilyOf` is Addey's harmonic-number grouping, a distinct concept from the major/minor `AspectFamily`; a calculated point's orb is the aspecting body's own moiety when the config has moieties (Lilly p. 208 for the Ascendant, an Astraya extension for MC/Vertex/lots), else the tier, and the rule used is recorded (#796); motion is one of four states (#2087): `applying`, `exact` (on the aspect angle), `separating`, and `indeterminate` (equal speeds away from exact), with `applying` the only state that sets `AspectMatch.applying`, and `aspectMotionOf` reads the state back; each body pair keeps one aspect, the closest admitted across the majors and the enabled minors (ties to the earlier entry of `ASPECTS`), chosen before any display filter, so a filter that hides minors cannot bring back a major the minor displaced (owner decision on #2105).
 * @exports ASPECTS, AspectTone, aspectTone, aspectKeysByTone, DEFAULT_ORB_CONFIG, orbFor, orbForPoint, matchPointAspect, pointOrbConventionOf, angularSeparation, matchAspect, findAspects, findCrossAspects, subjectsFrom, fixedSubjects, harmonicFamilyOf, aspectHarmonicFamily, AspectMotion, motionFrom, aspectMotionOf
 */
import { bodyById, type BodyCategory } from './bodies.ts';
import type { BodyId, BodyPosition, Degrees } from '../ephemeris/types.js';

/**
 * `higher-harmonic` holds the decile (H10), septile (H7) and novile (H9): divisions of the circle
 * distinct from the quintile series (the decile is twice H5 but is a tenth, not a fifth, of the circle), so they sit in neither `minor` nor the quintile pair (#1184).
 */
export type AspectFamily = 'major' | 'minor' | 'higher-harmonic';

/** The colour and dash grouping of an aspect (#1532): `hard` and `soft` are the classical pair, `minor` the rest. Separate from `family`. */
export type AspectTone = 'hard' | 'soft' | 'minor';

export interface AspectDefinition {
  readonly key: string;
  readonly name: string;
  /** The exact angular separation this aspect names, in [0, 180]. */
  readonly angle: Degrees;
  readonly family: AspectFamily;
  readonly tone: AspectTone;
}

export const ASPECTS: readonly AspectDefinition[] = [
  { key: 'conjunction', name: 'Conjunction', angle: 0, family: 'major', tone: 'hard' },
  { key: 'semisextile', name: 'Semisextile', angle: 30, family: 'minor', tone: 'minor' },
  { key: 'decile', name: 'Decile', angle: 360 / 10, family: 'higher-harmonic', tone: 'minor' },
  { key: 'novile', name: 'Novile', angle: 360 / 9, family: 'higher-harmonic', tone: 'minor' },
  { key: 'semisquare', name: 'Semisquare', angle: 45, family: 'minor', tone: 'hard' },
  { key: 'septile', name: 'Septile', angle: 360 / 7, family: 'higher-harmonic', tone: 'minor' },
  { key: 'sextile', name: 'Sextile', angle: 60, family: 'major', tone: 'soft' },
  { key: 'quintile', name: 'Quintile', angle: 72, family: 'minor', tone: 'minor' },
  { key: 'square', name: 'Square', angle: 90, family: 'major', tone: 'hard' },
  { key: 'trine', name: 'Trine', angle: 120, family: 'major', tone: 'soft' },
  { key: 'sesquiquadrate', name: 'Sesquiquadrate', angle: 135, family: 'minor', tone: 'hard' },
  { key: 'biquintile', name: 'Biquintile', angle: 144, family: 'minor', tone: 'minor' },
  { key: 'quincunx', name: 'Quincunx', angle: 150, family: 'minor', tone: 'minor' },
  { key: 'opposition', name: 'Opposition', angle: 180, family: 'major', tone: 'hard' },
];

const BY_KEY = new Map<string, AspectDefinition>(ASPECTS.map((aspect) => [aspect.key, aspect]));

export function aspectByKey(key: string): AspectDefinition | undefined {
  return BY_KEY.get(key);
}

/** The tone of a catalogue aspect (#1532). Throws on an unknown key rather than returning undefined. */
export function aspectTone(key: string): AspectTone {
  const aspect = BY_KEY.get(key);
  if (aspect === undefined) {
    throw new RangeError(`no tone defined for aspect "${key}"`);
  }
  return aspect.tone;
}

/** The keys of every aspect with the given tone, in `ASPECTS` order (#1532). */
export function aspectKeysByTone(tone: AspectTone): readonly string[] {
  return ASPECTS.filter((aspect) => aspect.tone === tone).map((aspect) => aspect.key);
}

/**
 * Addey's harmonic number for an aspect angle (#557; Addey 1976, ch. 9, pp. 67-68): the smallest `n` such that `angle` is a
 * whole-number multiple of `360/n` — e.g. a 90° square is H4 (`360/4 = 90`), a 72° quintile and
 * a 144° biquintile are both H5, and the septile (360/7, not a whole number of degrees) is H7
 * (#1184). A 0° conjunction is a multiple of the whole circle, so it comes back as H1. The test
 * allows a rounding tolerance because 360/7 is not exact in floating point.
 */
export function harmonicFamilyOf(angle: Degrees): number {
  for (let n = 1; n <= 360; n++) {
    const multiple = (angle * n) / 360;
    if (Math.abs(multiple - Math.round(multiple)) < 1e-9) return n;
  }
  return 360;
}

/** `harmonicFamilyOf` for a named aspect, or `undefined` for an unknown key. */
export function aspectHarmonicFamily(aspectKey: string): number | undefined {
  const aspect = aspectByKey(aspectKey);
  return aspect === undefined ? undefined : harmonicFamilyOf(aspect.angle);
}

/**
 * Orb configuration: three tiers (the four non-sextile major aspects,
 * sextile on its own, and the six minors and the three higher-harmonic aspects as a single flat tier), each widened
 * when either body in the pair is a luminary (Sun or Moon) — the traditional
 * allowance for how much more an aspect involving a luminary is felt to
 * "reach" — followed by a global percentage scale applied to every tier at
 * once.
 *
 * These three tiers and their numbers are Astraya's own defaults: major aspects
 * at 7°, enlarged to 10° with a luminary; sextile at 4°, enlarged to 5°30'; every
 * minor and higher-harmonic aspect at a flat 2°30' regardless of which bodies are involved. They were
 * set to resemble common astrology software, but no published source for them has
 * been verified (see #590), so they are not presented as a citation.
 * `enabledMinorAspects` is which of the minor and higher-harmonic aspects `matchAspect`
 * considers at all — empty by default, since minor aspects are opt-in on
 * most tools rather than shown alongside the majors unconditionally.
 */
export interface OrbRule {
  readonly base: Degrees;
  readonly luminaryBonus: Degrees;
}

export interface OrbConfig {
  readonly majorOrb: OrbRule;
  readonly sextileOrb: OrbRule;
  readonly minorOrb: Degrees;
  /** Percentage adjustment applied to every orb above, e.g. -90..90. */
  readonly scalePercent: number;
  /** Which minor-family aspect keys `matchAspect` considers; empty means none. */
  readonly enabledMinorAspects: readonly string[];
  /**
   * User-defined per-aspect orbs (#590), keyed by aspect key, each replacing that aspect's
   * tier (base plus luminary bonus). Absent means every aspect uses its tier, as before.
   * A plain object, never a Map, so it survives JSON round trips (share links, exports).
   */
  readonly aspectOrbs?: Readonly<Record<string, OrbRule>>;
  /**
   * User-defined per-body half-orbs, "moieties" (#590), keyed by body key. When both bodies of a
   * pair have an entry the pair's orb is their sum; with one or none the aspect's own orb applies.
   * Astraya ships no moiety values: these exist only when a practitioner enters their own.
   */
  readonly bodyOrbs?: Readonly<Record<string, Degrees>>;
}

export const DEFAULT_ORB_CONFIG: OrbConfig = {
  majorOrb: { base: 7, luminaryBonus: 3 },
  sextileOrb: { base: 4, luminaryBonus: 1.5 },
  minorOrb: 2.5,
  scalePercent: 0,
  enabledMinorAspects: [],
};

/**
 * Which rule produced an orb limit (#796): `moiety-sum` (both bodies of a pair have a moiety),
 * `body-moiety` (a calculated point takes the aspecting body's own moiety), `aspect-override` (a
 * per-aspect entry), `tier` (the built-in tiers) or `tier-fallback` (a body profile is selected
 * but this body has no moiety, so the tiers applied). Recorded so a fall back is never silent.
 */
export type OrbRuleKind = 'moiety-sum' | 'body-moiety' | 'aspect-override' | 'tier' | 'tier-fallback';

export interface OrbResolution {
  readonly allowedOrb: Degrees;
  readonly rule: OrbRuleKind;
}

/**
 * How a calculated point's orb is read from a config (#796): `body-moiety-extended` when the config
 * carries body moieties (the aspecting body's moiety governs the point: Lilly for the Ascendant,
 * an Astraya extension of the same rule for the MC, Vertex and the two lots), else `tier`.
 */
export type PointOrbConvention = 'body-moiety-extended' | 'tier';

/** Whether a config carries any body moieties. */
function hasBodyMoieties(config: OrbConfig): boolean {
  return config.bodyOrbs !== undefined && Object.keys(config.bodyOrbs).length > 0;
}

/** The point-orb convention a config implies; derived, never stored. */
export function pointOrbConventionOf(config: OrbConfig): PointOrbConvention {
  return hasBodyMoieties(config) ? 'body-moiety-extended' : 'tier';
}

function aspectOrThrow(aspectKey: string): AspectDefinition {
  const aspect = aspectByKey(aspectKey);
  if (aspect === undefined) {
    throw new RangeError(`no orb configured for aspect "${aspectKey}"`);
  }
  return aspect;
}

/** The aspect's override or tier orb (unscaled), with whether it came from an override. */
function overrideOrTier(
  aspect: AspectDefinition,
  hasLuminary: boolean,
  config: OrbConfig,
): { readonly raw: Degrees; readonly overridden: boolean } {
  const override = config.aspectOrbs?.[aspect.key];
  if (override !== undefined) {
    return { raw: hasLuminary ? override.base + override.luminaryBonus : override.base, overridden: true };
  }
  const raw =
    aspect.key === 'sextile'
      ? hasLuminary
        ? config.sextileOrb.base + config.sextileOrb.luminaryBonus
        : config.sextileOrb.base
      : aspect.family === 'major'
        ? hasLuminary
          ? config.majorOrb.base + config.majorOrb.luminaryBonus
          : config.majorOrb.base
        : config.minorOrb;
  return { raw, overridden: false };
}

/** `orbFor` with the rule that produced the limit. */
function resolveOrb(
  aspectKey: string,
  categoryA: BodyCategory,
  categoryB: BodyCategory,
  config: OrbConfig,
  bodies?: { readonly a: string; readonly b: string },
): OrbResolution {
  const aspect = aspectOrThrow(aspectKey);
  const scale = 1 + config.scalePercent / 100;
  if (bodies !== undefined && config.bodyOrbs !== undefined) {
    const halfA = config.bodyOrbs[bodies.a];
    const halfB = config.bodyOrbs[bodies.b];
    if (halfA !== undefined && halfB !== undefined) return { allowedOrb: (halfA + halfB) * scale, rule: 'moiety-sum' };
  }
  const { raw, overridden } = overrideOrTier(aspect, categoryA === 'luminary' || categoryB === 'luminary', config);
  return { allowedOrb: raw * scale, rule: overridden ? 'aspect-override' : 'tier' };
}

/**
 * The orb limit for one aspect between two bodies. Resolution order (#590): a per-body moiety sum
 * when `bodies` is given and both have a `bodyOrbs` entry; else the aspect's own `aspectOrbs`
 * entry; else its tier. `scalePercent` then multiplies whichever applied. With neither new field
 * set the result is exactly the tiered value it always was.
 */
export function orbFor(
  aspectKey: string,
  categoryA: BodyCategory,
  categoryB: BodyCategory,
  config: OrbConfig = DEFAULT_ORB_CONFIG,
  bodies?: { readonly a: string; readonly b: string },
): Degrees {
  return resolveOrb(aspectKey, categoryA, categoryB, config, bodies).allowedOrb;
}

/**
 * The orb limit for a calculated point (Ascendant, MC, Vertex, a lot) and one body (#796). Order: the
 * aspecting body's own moiety times scale (`body-moiety`); else the aspect's `aspectOrbs` override;
 * else the tier, with the luminary bonus from the body side only. When the config carries moieties
 * but this body has none (Uranus, Neptune, Pluto under Lilly) the tier applies and the rule is
 * `tier-fallback`, so the fall back is recorded rather than silent.
 *
 * Sources: Lilly, Christian Astrology (1647), Book II p. 208, for the Ascendant: "to the degree
 * ascending, within the moyity of his owne Orbs". Using the same body-moiety rule for the MC, Vertex,
 * Part of Fortune and Part of Spirit is an Astraya extension beyond Lilly's text.
 */
export function orbForPoint(
  aspectKey: string,
  body: { readonly key: string | undefined; readonly category: BodyCategory },
  config: OrbConfig = DEFAULT_ORB_CONFIG,
): OrbResolution {
  const aspect = aspectOrThrow(aspectKey);
  const scale = 1 + config.scalePercent / 100;
  const moiety = body.key === undefined ? undefined : config.bodyOrbs?.[body.key];
  if (moiety !== undefined) return { allowedOrb: moiety * scale, rule: 'body-moiety' };
  const { raw, overridden } = overrideOrTier(aspect, body.category === 'luminary', config);
  const rule: OrbRuleKind = overridden ? 'aspect-override' : hasBodyMoieties(config) ? 'tier-fallback' : 'tier';
  return { allowedOrb: raw * scale, rule };
}

/** Normalise to the half-open interval [0, 360). */
function norm360(degrees: Degrees): Degrees {
  const value = degrees % 360;
  return value < 0 ? value + 360 : value;
}

/** The shortest-path angle from `a` to `b`, signed, in (-180, 180]. */
function signedSeparation(a: Degrees, b: Degrees): Degrees {
  const raw = norm360(b - a);
  return raw > 180 ? raw - 360 : raw;
}

/** The angular separation between two longitudes, unsigned, in [0, 180]. */
export function angularSeparation(a: Degrees, b: Degrees): Degrees {
  return Math.abs(signedSeparation(a, b));
}

/**
 * The four states of an aspect's motion (#2087): `exact` when the separation sits on the aspect
 * angle; `indeterminate` when the two bodies have equal speeds, so neither closes nor widens;
 * otherwise `applying` (closing toward the angle) or `separating` (widening away from it).
 */
export type AspectMotion = 'applying' | 'exact' | 'separating' | 'indeterminate';

/**
 * The motion state from the signed distance of the separation from its aspect angle and the rate
 * at which that signed distance changes. Checked in this order, with strict equality and no
 * tolerance: distance 0 is `exact` (an exact conjunction also has rate 0, so it is checked first);
 * rate 0 is `indeterminate`; opposite signs are `applying` (the rate pushes the distance back
 * toward the angle); anything else is `separating`.
 */
export function motionFrom(distanceFromExact: number, separationRate: number): AspectMotion {
  if (distanceFromExact === 0) return 'exact';
  if (separationRate === 0) return 'indeterminate';
  if (distanceFromExact * separationRate < 0) return 'applying';
  return 'separating';
}

/**
 * The motion of the separation between `a` and `b` against `aspectAngle`, from their instantaneous
 * longitude speeds.
 *
 * Let `D` be the signed separation from `a` to `b`; its rate of change is
 * `b.longitudeSpeed - a.longitudeSpeed` regardless of which body is "ahead",
 * since normalising `D` into a fixed branch only ever shifts it by a multiple
 * of 360°. `|D|`'s rate is that same quantity signed by `D`'s own sign, and the
 * aspect is applying exactly when that rate pushes `|D|` back toward
 * `aspectAngle` rather than away from it. The four states are described on
 * `AspectMotion`; `applying` is the only one that is true of `AspectMatch.applying`.
 */
function motionOf(a: BodyPosition, b: BodyPosition, aspectAngle: Degrees): AspectMotion {
  const separation = signedSeparation(a.longitude, b.longitude);
  const distanceFromExact = Math.abs(separation) - aspectAngle;
  const separationRate = Math.sign(separation) * (b.longitudeSpeed - a.longitudeSpeed);
  return motionFrom(distanceFromExact, separationRate);
}

/**
 * The motion to record on a match (#2087, owner decision 3). Only `exact` and `indeterminate`
 * are written, so an ordinary applying or separating aspect has no `motion` key and older
 * calculation artifacts still verify.
 */
function motionEntry(motion: AspectMotion): { readonly motion?: AspectMotion } {
  return motion === 'exact' || motion === 'indeterminate' ? { motion } : {};
}

/**
 * The motion of a stored aspect (#2087, owner decision 2). Returns the recorded `motion` when
 * present; otherwise derives it from the old `applying` boolean, so results saved before the
 * four-state change keep their label. Never rewrites stored data.
 */
export function aspectMotionOf(aspect: { readonly applying: boolean; readonly motion?: AspectMotion }): AspectMotion {
  if (aspect.motion !== undefined) return aspect.motion;
  return aspect.applying ? 'applying' : 'separating';
}

export interface AspectMatch {
  readonly aspect: AspectDefinition;
  /** The measured angular separation between the two bodies, in [0, 180]. */
  readonly separation: Degrees;
  /** How far `separation` sits from `aspect.angle`; 0 is an exact hit. */
  readonly orb: Degrees;
  /**
   * The orb limit that admitted this aspect — the effective allowance (#720): custom profile,
   * per-aspect override, body moieties and scale all applied. Recorded so anything ranking the
   * aspect by tightness (`orb / allowedOrb`) uses the rule that produced it, never a re-lookup
   * against the default tiers.
   */
  readonly allowedOrb: Degrees;
  /** True only while the aspect is forming (motion `applying`); false for exact, separating and indeterminate. */
  readonly applying: boolean;
  /**
   * The four-state motion (#2087). Written only for `exact` and `indeterminate` aspects; for an
   * ordinary applying or separating aspect the key is absent, so older artifacts still verify.
   * Read it through `aspectMotionOf`, which derives the label from `applying` when it is absent.
   */
  readonly motion?: AspectMotion;
}

/**
 * An aspect between a calculated point and a body, with the provenance of its orb (#796): which rule
 * admitted it and which point-orb convention the config implies.
 */
export interface PointAspectMatch extends AspectMatch {
  readonly orbRule: OrbRuleKind;
  readonly pointConvention: PointOrbConvention;
}

/**
 * The one aspect kept for a pair (#2105): the closest admitted, across the majors and the enabled
 * minors. On an equal orb, the earlier entry of `ASPECTS` is kept. Display filters run later and
 * cannot recover a displaced aspect.
 */
function bestMatch(
  a: BodyPosition,
  b: BodyPosition,
  config: OrbConfig,
  resolve: (aspectKey: string) => OrbResolution,
): (AspectMatch & { readonly orbRule: OrbRuleKind }) | undefined {
  const separation = angularSeparation(a.longitude, b.longitude);
  let best: (AspectMatch & { readonly orbRule: OrbRuleKind }) | undefined;
  for (const aspect of ASPECTS) {
    if (aspect.family !== 'major' && !config.enabledMinorAspects.includes(aspect.key)) continue;
    const orb = Math.abs(separation - aspect.angle);
    const { allowedOrb, rule } = resolve(aspect.key);
    if (orb > allowedOrb) continue;
    if (best !== undefined && orb >= best.orb) continue;
    const motion = motionOf(a, b, aspect.angle);
    best = {
      aspect,
      separation,
      orb,
      allowedOrb,
      applying: motion === 'applying',
      ...motionEntry(motion),
      orbRule: rule,
    };
  }
  return best;
}

/**
 * The closest aspect between two bodies that falls within its configured orb,
 * or `undefined` if none does. When more than one aspect's orb range would
 * cover the same separation (for example a moiety sum, which applies one allowance to every
 * family, or wide custom orbs), the one with the smaller orb wins, since that is the more
 * specific claim. See `bestMatch` and `docs/domain/ORBS.md` (#2105).
 */
export function matchAspect(
  a: BodyPosition,
  categoryA: BodyCategory,
  b: BodyPosition,
  categoryB: BodyCategory,
  config: OrbConfig = DEFAULT_ORB_CONFIG,
): AspectMatch | undefined {
  const keyA = bodyById(a.body)?.key;
  const keyB = bodyById(b.body)?.key;
  const bodyKeys = keyA === undefined || keyB === undefined ? undefined : { a: keyA, b: keyB };
  const best = bestMatch(a, b, config, (key) => resolveOrb(key, categoryA, categoryB, config, bodyKeys));
  if (best === undefined) return undefined;
  return {
    aspect: best.aspect,
    separation: best.separation,
    orb: best.orb,
    allowedOrb: best.allowedOrb,
    applying: best.applying,
    ...(best.motion === undefined ? {} : { motion: best.motion }),
  };
}

/**
 * The closest aspect between a calculated point (Ascendant, MC, Vertex, a lot: it has no real body id)
 * and a body, with the body's own orb rule (`orbForPoint`) and the recorded provenance (#796).
 */
export function matchPointAspect(
  point: BodyPosition,
  body: BodyPosition,
  category: BodyCategory,
  config: OrbConfig = DEFAULT_ORB_CONFIG,
): PointAspectMatch | undefined {
  const key = bodyById(body.body)?.key;
  const best = bestMatch(point, body, config, (aspectKey) => orbForPoint(aspectKey, { key, category }, config));
  if (best === undefined) return undefined;
  return { ...best, pointConvention: pointOrbConventionOf(config) };
}

export interface AspectSubject {
  readonly body: BodyId;
  readonly position: BodyPosition;
  readonly category: BodyCategory;
}

export interface Aspect extends AspectMatch {
  readonly bodyA: BodyId;
  readonly bodyB: BodyId;
}

/**
 * Aspect subjects using each position's own real speed — the everyday case
 * for a single chart, or for the moving side of a cross-chart comparison
 * (a progressed, directed, returned or transiting position genuinely moving
 * at that moment).
 */
export function subjectsFrom(
  positions: readonly BodyPosition[],
  categoryOf: (body: BodyId) => BodyCategory,
): readonly AspectSubject[] {
  return positions.map((position) => ({ body: position.body, category: categoryOf(position.body), position }));
}

/**
 * Aspect subjects with speed forced to zero, for the side of a cross-chart
 * comparison being held fixed as a reference — a natal chart being checked
 * against a progression, direction, return or transit. Without this, the
 * fixed side's own speed *at its own moment* (e.g. natal motion at birth)
 * would leak into the applying/separating calculation, which only makes
 * sense relative to the side that is actually moving now.
 */
export function fixedSubjects(
  positions: readonly BodyPosition[],
  categoryOf: (body: BodyId) => BodyCategory,
): readonly AspectSubject[] {
  return positions.map((position) => ({
    body: position.body,
    category: categoryOf(position.body),
    position: { ...position, longitudeSpeed: 0, latitudeSpeed: 0 },
  }));
}

/** Every aspect among a set of bodies, one entry per pair that is in orb. */
export function findAspects(
  subjects: readonly AspectSubject[],
  config: OrbConfig = DEFAULT_ORB_CONFIG,
): readonly Aspect[] {
  const aspects: Aspect[] = [];
  for (let i = 0; i < subjects.length; i++) {
    for (let j = i + 1; j < subjects.length; j++) {
      const subjectA = subjects[i];
      const subjectB = subjects[j];
      if (!subjectA || !subjectB) continue;
      const match = matchAspect(subjectA.position, subjectA.category, subjectB.position, subjectB.category, config);
      if (match) aspects.push({ ...match, bodyA: subjectA.body, bodyB: subjectB.body });
    }
  }
  return aspects;
}

/**
 * Every aspect between two distinct sets of subjects — e.g. a directed or
 * progressed chart against the natal one — checking every pairing between
 * the two lists rather than only i<j within a single one. A body appearing
 * in both lists (its directed self against its own natal self, say) is
 * compared like any other pair: nothing here assumes the two sets are
 * disjoint.
 */
export function findCrossAspects(
  subjectsA: readonly AspectSubject[],
  subjectsB: readonly AspectSubject[],
  config: OrbConfig = DEFAULT_ORB_CONFIG,
): readonly Aspect[] {
  const aspects: Aspect[] = [];
  for (const subjectA of subjectsA) {
    for (const subjectB of subjectsB) {
      const match = matchAspect(subjectA.position, subjectA.category, subjectB.position, subjectB.category, config);
      if (match) aspects.push({ ...match, bodyA: subjectA.body, bodyB: subjectB.body });
    }
  }
  return aspects;
}
