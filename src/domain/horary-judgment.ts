/**
 * Horary judgment (#552): significator selection, perfection by direct aspect, reception,
 * translation of light, collection of light, prohibition, frustration, and refranation — the apparatus a horary question
 * needs beyond `horary.ts`'s existing "considerations before judgment" (#406), which only checks
 * whether a chart is fit to be judged at all, not what it says once it is.
 *
 * Built entirely on this project's existing engines — rulership (`dignities.ts`'s `rulerOf`),
 * aspects (`aspects.ts`, already computed on `ChartData.aspects`), and reception (`reception.ts`'s
 * `mutualReceptionBetween`) — nothing here is new spherical trigonometry, only a horary-specific
 * composition of what already exists.
 *
 * Scoped to the seven classical planets throughout (significators, translators, collectors,
 * prohibitors): horary's own tradition never uses the outer planets, nodes, or asteroids in this
 * role, matching the same scope `planetary-condition.ts`/`reception.ts` already use.
 *
 * Prohibition uses solved aspect roots when the caller supplies them (#2177), otherwise relative-motion estimates. Frustration is reported
 * when a significator changes sign before that estimate can perfect; refranation is reported when
 * a supplied station forecast turns a significator retrograde/direct before perfection.
 * Frustration follows Lilly (Christian Astrology, 1647, Book I, p. 72): a swift planet would join a more ponderous one, but a third planet
 * reaches the ponderous one first, so the swift planet is frustrated of its perfection. A sign change of a significator before perfection is
 * reported separately as `'signChange'`, not as frustration (#798).
 */
/**
 * @module domain/horary-judgment
 * @purpose Horary significator selection, perfection and impediment detection, reception, and relative-motion timing.
 * @conventions Scoped to the seven classical planets; forward station forecasts are supplied by the caller because ChartData has no future ephemeris context. Collection follows Lilly (Christian Astrology, 1647, p. 126): both significators cast an aspect to a weightier planet than themselves and both receive it in an essential dignity. The weight is the sphere order of `HORARY_PLANET_IDS` (Lilly p. 108: application goes from the lighter to the more ponderous; p. 113: Saturn, Jupiter and Mars are the ponderous planets). Without positions and a sect/rulership context, collection cannot be established and is not reported. Which contact comes first (interference, sign change, refranation) is solved from ephemeris roots (exact aspect, station, sign ingress) by `judgeHoraryWithMotion` (#2177); a contact without a settled root (none, or a sampled step that could hide an earlier touch, #2244) keeps the constant-speed estimate (`timeToPerfect`) and stays labelled estimated.
 * @exports HORARY_PLANET_IDS, Significator, significatorOf, PerfectionKind, PerfectionResult, HoraryMotionForecast, judgePerfection, CollectionContext, contactKey, orderIsEstimated, HoraryJudgmentOptions, HoraryMoonInput, HoraryJudgment, receptionAidsPerfection, judgeHorary, judgeHoraryWithMotion, HORARY_PRACTITIONER_KEYS, HoraryPractitionerKey, HoraryPractitionerInput, HORARY_PRACTITIONER_REASON_MAX_CHARACTERS, HORARY_PRACTITIONER_REASONS, practitionerInputFor
 */
import { bodyById, bodyByKey } from '../astrology/bodies.js';
import { aspectMotionOf, type Aspect } from '../astrology/aspects.js';
import { rulerOf, type RulershipScheme } from '../astrology/dignities.js';
import { horaryConsiderations, isRadical, type HoraryConsideration, type HoraryInput } from '../astrology/horary.js';
import { mutualReceptionBetween, receptionsOf, type MutualReceptionResult } from '../astrology/reception.js';
import type { Sect } from '../astrology/sect.js';
import { signIndex } from '../astrology/signs.js';
import { findAspectRoots } from '../astrology/aspect-roots.js';
import { findFirstSignIngress } from '../astrology/sign-ingress.js';
import { findStations } from '../astrology/stations.js';
import type { BodyId, BodyPosition, Degrees, EphemerisProvider, JulianDayUT } from '../ephemeris/types.js';
import type { ChartData } from './chart-compute.js';
import { houseOf } from '../astrology/emphasis.js';

function idOf(key: string): BodyId {
  const body = bodyByKey(key);
  if (body === undefined) throw new Error(`unreachable: "${key}" is always in BODIES`);
  return body.id;
}

/** The seven classical planets — the only bodies horary tradition uses as significator, translator, collector, or prohibitor. */
export const HORARY_PLANET_IDS: readonly BodyId[] = (
  ['saturn', 'jupiter', 'mars', 'sun', 'venus', 'mercury', 'moon'] as const
)
  .map((key) => bodyByKey(key)?.id)
  .filter((id): id is BodyId => id !== undefined);

export interface Significator {
  readonly house: number;
  readonly ruler: BodyId;
  readonly rulerKey: string;
}

/** The ruler of a house's own cusp sign — a querent's or quesited's significator. */
export function significatorOf(
  house: number,
  cusps: readonly Degrees[],
  scheme: RulershipScheme = 'traditional',
): Significator {
  const cusp = cusps[house];
  if (cusp === undefined) throw new RangeError(`house ${house} has no cusp in a 13-entry cusps array`);
  const ruler = rulerOf(signIndex(cusp), scheme);
  return { house, ruler, rulerKey: bodyById(ruler)?.key ?? String(ruler) };
}

/**
 * The Ptolemaic aspect (conjunction, sextile, square, trine, opposition) between two bodies, if any. Only the major
 * family perfects in horary (#1960): a minor or higher-harmonic aspect is never returned, however exact. Each
 * aspect in `aspects` was admitted within its own `allowedOrb`, which for a horary chart is Lilly's moiety sum.
 */
function aspectBetween(aspects: readonly Aspect[], a: BodyId, b: BodyId): Aspect | undefined {
  return aspects.find(
    (aspect) =>
      aspect.aspect.family === 'major' &&
      ((aspect.bodyA === a && aspect.bodyB === b) || (aspect.bodyA === b && aspect.bodyB === a)),
  );
}

/**
 * Whether a third body's longitude lies on the shorter arc between the two significators (Lilly, p. 71:
 * a planet that interposes its body or aspect). Undefined when positions are not supplied, because the
 * answer cannot be read from the aspects alone (#798).
 */
function interposes(
  third: BodyId,
  querent: BodyId,
  quesited: BodyId,
  positions: readonly BodyPosition[] | undefined,
): boolean | undefined {
  if (positions === undefined) return undefined;
  const at = (body: BodyId): number | undefined => positions.find((position) => position.body === body)?.longitude;
  const t = at(third);
  const a = at(querent);
  const b = at(quesited);
  if (t === undefined || a === undefined || b === undefined) return undefined;
  const norm = (x: number): number => ((x % 360) + 360) % 360;
  const fromA = norm(t - a);
  const span = norm(b - a);
  // The shorter arc from querent to quesited; the third body is between them if it lies on that arc.
  if (span <= 180) return fromA > 0 && fromA < span;
  return fromA > span && fromA < 360;
}

export type PerfectionKind =
  'directAspect' | 'translation' | 'collection' | 'prohibition' | 'frustration' | 'signChange' | 'refranation' | 'none';

export interface PerfectionResult {
  readonly kind: PerfectionKind;
  /** Set for `'directAspect'`. */
  readonly aspect?: Aspect;
  /** The carrying/collecting/prohibiting body, set for every kind but `'directAspect'`/`'none'`. */
  readonly thirdBody?: BodyId;
  readonly thirdBodyKey?: string;
  /**
   * Days from the question moment to exactness: a solved ephemeris root when `fromEphemeris` is true, otherwise a
   * linear relative-motion estimate from the current chart (#2177).
   */
  readonly timeToPerfectDays?: number;
  /**
   * True when `timeToPerfectDays` and every contact whose order was compared were solved from ephemeris roots
   * (#2177). For `'directAspect'` that includes each applying third-body contact compared against the direct aspect,
   * a rejected one too (#2240): a rejected body with only an estimated time makes the label estimated. Absent
   * otherwise, and the UI then labels the time and the order as estimated.
   */
  readonly fromEphemeris?: true;
  readonly impedimentBody?: BodyId;
  /**
   * Other rules that also held, in the code's fixed order, never the chosen kind (#1960). Absent when none. It only
   * feeds the practitioner note: the kind above is unchanged by it.
   */
  readonly alsoApplies?: readonly PerfectionKind[];
}

/**
 * Whether an aspect perfects in horary: applying, or exact (orb 0). Exact counts as applying by the owner's decision
 * (#2087); an indeterminate aspect (equal speeds, not exact) neither perfects nor carries light and is ignored.
 */
function perfects(aspect: Aspect | undefined): aspect is Aspect {
  if (aspect === undefined) return false;
  const motion = aspectMotionOf(aspect);
  return motion === 'applying' || motion === 'exact';
}

/** Strictly separating: exact and indeterminate aspects are not separating, so they never carry light away. */
function separates(aspect: Aspect | undefined): aspect is Aspect {
  return aspect !== undefined && aspectMotionOf(aspect) === 'separating';
}

/** What collection needs to read reception: the chart's sect and the rulership scheme. */
export interface CollectionContext {
  readonly sect: Sect;
  readonly rulershipScheme: RulershipScheme;
}

function perfectsBoth(aspects: readonly Aspect[], third: BodyId, querent: BodyId, quesited: BodyId): boolean {
  return perfects(aspectBetween(aspects, third, querent)) && perfects(aspectBetween(aspects, third, quesited));
}

/**
 * The third body that collects the light of both significators (Lilly, Christian Astrology, p. 126): both contacts
 * apply, it is weightier than both significators (earlier in `HORARY_PLANET_IDS`, p. 108 and p. 113), and each
 * significator receives it in an essential dignity. Undefined without positions and context. The first qualifying
 * planet in `HORARY_PLANET_IDS` order wins.
 */
function collectorOf(
  aspects: readonly Aspect[],
  others: readonly BodyId[],
  querent: BodyId,
  quesited: BodyId,
  positions: readonly BodyPosition[] | undefined,
  context: CollectionContext | undefined,
): BodyId | undefined {
  if (positions === undefined || context === undefined) return undefined;
  const weight = (body: BodyId): number => HORARY_PLANET_IDS.indexOf(body);
  return others.find((third) => {
    if (!perfectsBoth(aspects, third, querent, quesited)) return false;
    if (weight(third) >= weight(querent) || weight(third) >= weight(quesited)) return false;
    const at = positions.find((position) => position.body === third)?.longitude;
    if (at === undefined) return false;
    return [querent, quesited].every(
      (significator) => receptionsOf(third, at, significator, context.sect, context.rulershipScheme).length > 0,
    );
  });
}

function collectionHolds(
  aspects: readonly Aspect[],
  others: readonly BodyId[],
  querent: BodyId,
  quesited: BodyId,
  positions: readonly BodyPosition[] | undefined,
  context: CollectionContext | undefined,
): boolean {
  return collectorOf(aspects, others, querent, quesited, positions, context) !== undefined;
}

/**
 * Whether the order of a perfection kind rests on constant-speed estimates, so the UI labels it as estimated. An order
 * solved from ephemeris roots (`fromEphemeris`, #2177) is not estimated.
 */
export function orderIsEstimated(kind: PerfectionKind, fromEphemeris?: boolean): boolean {
  if (fromEphemeris === true) return false;
  return kind === 'prohibition' || kind === 'frustration' || kind === 'signChange' || kind === 'refranation';
}

/** The result with the other rules that also held, in order and without the chosen kind. Absent when there are none. */
function withAlsoApplies(result: PerfectionResult, kinds: readonly PerfectionKind[]): PerfectionResult {
  const also = kinds.filter((kind, index) => kind !== result.kind && kinds.indexOf(kind) === index);
  return also.length === 0 ? result : { ...result, alsoApplies: also };
}

export interface HoraryMotionForecast {
  /** Days from the question moment to a significator's next station, if one occurs in the search window. */
  readonly stationDays?: ReadonlyMap<BodyId, number>;
  /**
   * Days from the question moment to a significator's first solved sign ingress (the ephemeris root, #2177). A body with
   * no ingress root in the window is absent, so no sign change is held for it. No constant-speed estimate stands in for
   * this day; the estimate is used only for a contact's own time when that contact has no root.
   */
  readonly signChangeDays?: ReadonlyMap<BodyId, number>;
  /**
   * Solved days from the question moment to each aspect's exact moment, keyed by `contactKey` (#2177). A contact
   * missing here is unsettled and falls back to the constant-speed estimate.
   */
  readonly contactDays?: ReadonlyMap<string, number>;
  /**
   * True when `stationDays` and `signChangeDays` are solved roots over a search window, so a body absent from them has
   * no such event there (#2177). Absent for caller-supplied or estimated forecasts.
   */
  readonly solved?: boolean;
  /**
   * The length in days of the one search window `[questionJd, questionJd + windowDays]` that served the direct aspect,
   * every station and every ingress (#2241). With no direct time, a station or ingress later than this is not counted
   * as refranation or sign change. Absent for caller-supplied forecasts, which carry no window to bound by.
   */
  readonly windowDays?: number;
}

/** The key of an unordered body pair in `HoraryMotionForecast.contactDays`. */
export function contactKey(a: BodyId, b: BodyId): string {
  return `${Math.min(a, b)}:${Math.max(a, b)}`;
}

function timeToPerfect(aspect: Aspect, positions: readonly BodyPosition[] | undefined): number | undefined {
  if (positions === undefined) return undefined;
  const a = positions.find((position) => position.body === aspect.bodyA);
  const b = positions.find((position) => position.body === aspect.bodyB);
  if (a === undefined || b === undefined) return undefined;
  const relativeSpeed = Math.abs(a.longitudeSpeed - b.longitudeSpeed);
  return relativeSpeed === 0 ? undefined : aspect.orb / relativeSpeed;
}

/**
 * Whether and how the question perfects. A direct applying aspect between the significators is
 * the base case, but it is checked for prohibition first — a third body applying to either
 * significator with a tighter orb reaches its own perfection first and prevents the direct
 * aspect from completing, so `'prohibition'` outranks `'directAspect'` precisely when there was
 * a direct aspect to prohibit in the first place. Without a (forming) direct aspect at all,
 * translation of light is checked next, then collection; otherwise no perfection is found among
 * the seven classical planets.
 */
export function judgePerfection(
  aspects: readonly Aspect[],
  querent: BodyId,
  quesited: BodyId,
  positions?: readonly BodyPosition[],
  motionForecast?: HoraryMotionForecast,
  context?: CollectionContext,
): PerfectionResult {
  const direct = aspectBetween(aspects, querent, quesited);
  const others = HORARY_PLANET_IDS.filter((id) => id !== querent && id !== quesited);

  // A contact's time: the solved root when the forecast has one, else the constant-speed estimate (#2177).
  const timingOf = (aspect: Aspect): { readonly days: number | undefined; readonly solved: boolean } => {
    const root = motionForecast?.contactDays?.get(contactKey(aspect.bodyA, aspect.bodyB));
    return root === undefined
      ? { days: timeToPerfect(aspect, positions), solved: false }
      : { days: root, solved: true };
  };
  // Whether `other` reaches perfection before the direct aspect. Two solved times, or two estimates, compare by time. A
  // mixed pair (one solved root, one constant-speed estimate) never compares a solved time with an estimate (#2239): it
  // falls back to the orb comparison the estimate path already uses (the tighter orb perfects first), and the result
  // stays unflagged, so it is labelled estimated.
  const reachesBefore = (
    other: { readonly days: number | undefined; readonly solved: boolean },
    otherAspect: Aspect,
    directTimingOf: { readonly days: number | undefined; readonly solved: boolean },
    directAspect: Aspect,
  ): boolean =>
    other.days !== undefined && directTimingOf.days !== undefined && other.solved === directTimingOf.solved
      ? other.days < directTimingOf.days
      : otherAspect.orb < directAspect.orb;
  const solvedFlag = (...solved: readonly boolean[]): { readonly fromEphemeris?: true } =>
    solved.every(Boolean) ? { fromEphemeris: true } : {};

  if (perfects(direct)) {
    const directRoot = timingOf(direct);
    const directTiming = directRoot.days;
    // The one-year cap (`MAX_SEARCH_DAYS`): a direct time past a year is not reported as a perfection time. The
    // uncapped `directTiming` still orders the contacts above and below.
    const reportedDirectTiming =
      directTiming !== undefined && directTiming > MAX_SEARCH_DAYS ? undefined : directTiming;
    // Every impediment that holds for the direct aspect is collected in the fixed order below; the first is the
    // reported kind and the rest are `alsoApplies` (#1960, practitioner note). The order is the code's own choice.
    const held: PerfectionResult[] = [];
    // Whether each applying third-body contact whose order was compared against the direct aspect was solved,
    // including a contact the comparison rejected (#2240). A directAspect time is labelled solved only if all are.
    const comparedSolved: boolean[] = [];
    // Prohibition (simplification — see the module's own header): a third body's applying
    // aspect to either significator with a tighter orb reaches its own perfection first.
    prohibition: for (const third of others) {
      for (const target of [querent, quesited]) {
        const toThird = aspectBetween(aspects, third, target);
        const interference = toThird === undefined ? undefined : timingOf(toThird);
        const interferenceTiming = interference?.days;
        if (interference !== undefined && perfects(toThird)) comparedSolved.push(interference.solved);
        const perfectsFirst =
          toThird !== undefined &&
          interference !== undefined &&
          reachesBefore(interference, toThird, directRoot, direct);
        if (perfects(toThird) && perfectsFirst) {
          // Lilly, p. 71: prohibition is a planet that interposes between the significators. A planet
          // that reaches only one significator, without interposing, frustrates it (p. 72, handled below).
          // Without positions the interposition cannot be read, so it is reported as prohibition as before.
          if (interposes(third, querent, quesited, positions) === false) continue;
          held.push({
            kind: 'prohibition',
            thirdBody: third,
            thirdBodyKey: bodyById(third)?.key ?? String(third),
            ...(interferenceTiming === undefined ? {} : { timeToPerfectDays: interferenceTiming }),
            ...solvedFlag(interference.solved, directRoot.solved),
          });
          break prohibition;
        }
      }
    }
    // Frustration (Lilly, p. 72): a third body reaches one significator before the direct aspect
    // perfects, so the matter is frustrated of its perfection. Only a third body that is not a
    // significator itself counts. This is the rule the prohibition check above was approximating.
    frustration: for (const third of others) {
      for (const target of [querent, quesited]) {
        const toTarget = aspectBetween(aspects, third, target);
        if (!perfects(toTarget)) continue;
        const reach = timingOf(toTarget);
        comparedSolved.push(reach.solved);
        const reachTiming = reach.days;
        const reachesFirst = reachesBefore(reach, toTarget, directRoot, direct);
        if (reachesFirst) {
          held.push({
            kind: 'frustration',
            aspect: direct,
            thirdBody: third,
            thirdBodyKey: bodyById(third)?.key ?? String(third),
            impedimentBody: target,
            ...(reachTiming === undefined ? {} : { timeToPerfectDays: reachTiming }),
            ...solvedFlag(reach.solved, directRoot.solved),
          });
          break frustration;
        }
      }
    }
    const significatorIds = [querent, quesited];
    // With no direct time there is no direct moment to precede, so the search window is the only bound (#2241, owner
    // decision): a station or ingress later than `windowDays` is outside the window the direct aspect used.
    const windowDays = motionForecast?.windowDays;
    const precedesDirect = (days: number): boolean =>
      directTiming === undefined ? windowDays === undefined || days <= windowDays : days < directTiming;
    for (const body of significatorIds) {
      const stationDays = motionForecast?.stationDays?.get(body);
      if (stationDays !== undefined && precedesDirect(stationDays)) {
        held.push({
          kind: 'refranation',
          aspect: direct,
          // The station that defines the event, not the direct contact's exact moment, which can be a later re-crossing (#2245).
          timeToPerfectDays: stationDays,
          impedimentBody: body,
          ...solvedFlag(directRoot.solved, motionForecast?.solved === true),
        });
      }
      const signChangeDays = motionForecast?.signChangeDays?.get(body);
      if (signChangeDays !== undefined && precedesDirect(signChangeDays)) {
        held.push({
          kind: 'signChange',
          aspect: direct,
          // The ingress that defines the event, not the direct contact's exact moment (#2245).
          timeToPerfectDays: signChangeDays,
          impedimentBody: body,
          ...solvedFlag(directRoot.solved, motionForecast?.solved === true),
        });
      }
    }
    const [chosen, ...rest] = held;
    if (chosen === undefined) {
      return {
        kind: 'directAspect',
        aspect: direct,
        ...(reportedDirectTiming === undefined ? {} : { timeToPerfectDays: reportedDirectTiming }),
        ...solvedFlag(directRoot.solved, ...comparedSolved),
      };
    }
    return withAlsoApplies(
      chosen,
      rest.map((result) => result.kind),
    );
  }

  // Translation: a third body separating from one significator, applying to the other.
  for (const third of others) {
    const toQuerent = aspectBetween(aspects, third, querent);
    const toQuesited = aspectBetween(aspects, third, quesited);
    const carriesFromQuerent = separates(toQuerent) && perfects(toQuesited);
    const carriesFromQuesited = separates(toQuesited) && perfects(toQuerent);
    if (carriesFromQuerent || carriesFromQuesited) {
      return withAlsoApplies(
        { kind: 'translation', thirdBody: third, thirdBodyKey: bodyById(third)?.key ?? String(third) },
        collectionHolds(aspects, others, querent, quesited, positions, context) ? ['collection'] : [],
      );
    }
  }

  // Collection: a third body applying from both significators at once.
  const collector = collectorOf(aspects, others, querent, quesited, positions, context);
  if (collector !== undefined) {
    return { kind: 'collection', thirdBody: collector, thirdBodyKey: bodyById(collector)?.key ?? String(collector) };
  }

  return { kind: 'none' };
}

export interface HoraryJudgmentOptions {
  readonly rulershipScheme?: RulershipScheme;
  readonly motionForecast?: HoraryMotionForecast;
}

/**
 * Whether the Moon is void of course — `void-of-course.ts`'s own concern, which needs an
 * ephemeris provider to search forward for the Moon's next aspect and so cannot be computed from
 * an already-built `ChartData` alone. `judgeHorary` therefore takes it as a required input
 * rather than silently defaulting it (to `false`, say) and reporting a consideration that was
 * never actually checked.
 */
export interface HoraryMoonInput {
  readonly isVoidOfCourse: boolean;
}

export interface HoraryJudgment {
  readonly querent: Significator;
  readonly quesited: Significator;
  readonly perfection: PerfectionResult;
  readonly reception: MutualReceptionResult;
  /** Reception can strengthen an otherwise-applying perfection; it never becomes a verdict by itself. */
  readonly receptionAidsPerfection: boolean;
  readonly considerations: readonly HoraryConsideration[];
  readonly radical: boolean;
}

/** Whether reception accompanies a method of perfection rather than merely describing the two significators' condition. */
export function receptionAidsPerfection(perfection: PerfectionResult, reception: MutualReceptionResult): boolean {
  return (
    reception.kind !== 'none' &&
    (perfection.kind === 'directAspect' || perfection.kind === 'translation' || perfection.kind === 'collection')
  );
}

/**
 * The full judgment for one horary question: the querent's own significator (always house 1)
 * and the quesited's (`quesitedHouse`, the caller's own assignment of which house the matter
 * asked about belongs to — no chart alone can know that), whether and how it perfects, whether
 * the two significators receive each other, and whether the chart is radical at all
 * (`horary.ts`'s existing considerations).
 */
export function judgeHorary(
  data: ChartData,
  quesitedHouse: number,
  moon: HoraryMoonInput,
  options: HoraryJudgmentOptions = {},
): HoraryJudgment {
  const scheme = options.rulershipScheme ?? 'traditional';
  const querent = significatorOf(1, data.houses.cusps, scheme);
  const quesited = significatorOf(quesitedHouse, data.houses.cusps, scheme);
  const perfection = judgePerfection(
    data.aspects,
    querent.ruler,
    quesited.ruler,
    data.positions,
    options.motionForecast,
    { sect: data.sect, rulershipScheme: scheme },
  );

  const querentPosition = data.positions.find((p) => p.body === querent.ruler);
  const quesitedPosition = data.positions.find((p) => p.body === quesited.ruler);
  const reception =
    querentPosition === undefined || quesitedPosition === undefined
      ? { kind: 'none' as const, aFromB: [], bFromA: [], sameDignityType: false }
      : mutualReceptionBetween(
          querent.ruler,
          querentPosition.longitude,
          quesited.ruler,
          quesitedPosition.longitude,
          data.sect,
          scheme,
        );

  const moonPosition = data.positions.find((p) => p.body === idOf('moon'));
  const saturnPosition = data.positions.find((p) => p.body === idOf('saturn'));
  const considerations = horaryConsiderations({
    ascendant: data.houses.ascendant,
    moonLongitude: moonPosition?.longitude ?? 0,
    saturnHouse: saturnPosition === undefined ? undefined : houseOf(saturnPosition.longitude, data.houses.cusps),
    moonIsVoid: moon.isVoidOfCourse,
  } satisfies HoraryInput);

  return {
    querent,
    quesited,
    perfection,
    reception,
    receptionAidsPerfection: receptionAidsPerfection(perfection, reception),
    considerations,
    radical: isRadical(considerations),
  };
}

/**
 * The points where horary practice differs and this code made a choice (#1960, owner decisions, Part 3). A closed list:
 * a key cannot be added inside record version 2 without older builds reading the record as unknown.
 */
export const HORARY_PRACTITIONER_KEYS = [
  'non-radical-chart',
  'late-ascendant-limit',
  'house-by-exact-cusp',
  'perfection-orbs',
  'rule-order',
  'sign-change',
] as const;
export type HoraryPractitionerKey = (typeof HORARY_PRACTITIONER_KEYS)[number];

/** One practitioner note on a judgment: the key and its reason, the canonical English text frozen at save time. */
export interface HoraryPractitionerInput {
  readonly key: HoraryPractitionerKey;
  readonly reason: string;
}

/** The longest a stored reason may be, in code points. */
export const HORARY_PRACTITIONER_REASON_MAX_CHARACTERS = 120;

/**
 * The canonical English reason per key, stored on the record and frozen at save time, so the store can check a stored
 * reason against its key. The en and nl display text lives in `ui/HoraryView.messages`, and a test keeps its en equal
 * to this table.
 */
export const HORARY_PRACTITIONER_REASONS: Readonly<Record<HoraryPractitionerKey, string>> = {
  'non-radical-chart': 'The chart is not radical. It is judged anyway; some practitioners would not judge it.',
  'late-ascendant-limit':
    "Lilly's late Ascendant (27, 28 or 29 degrees) is read here as from 27°00′; readings of the limit differ.",
  'house-by-exact-cusp':
    'A planet is in the house its degree falls in, by exact cusp, with no 5-degree rule; practitioners differ.',
  'perfection-orbs':
    "Perfection counts only the five Ptolemaic aspects within Lilly's moieties; orb tables differ by author.",
  'rule-order':
    'More than one rule applies. The code reports the first in its own fixed order, not an order from the texts.',
  'sign-change':
    'A significator changes sign before the aspect perfects; practitioners differ on whether it still counts.',
};

/**
 * The practitioner notes for one judgment, in the closed list's order. Pure, and it changes no verdict: a sign change
 * stays an impediment, and the note never says it counts as perfection.
 *
 * `saturnHouse` is Saturn's house by exact cusp (`judgeHorary` reads it for the considerations but does not keep it);
 * it is `undefined` when the houses could not be cast. A rule-order note needs two rules that held for one aspect
 * (`alsoApplies`), so it never appears for a judgment that perfects one way only.
 */
export function practitionerInputFor(
  judgment: HoraryJudgment,
  saturnHouse: number | undefined,
): readonly HoraryPractitionerInput[] {
  const { perfection } = judgment;
  const kind = perfection.kind;
  const held = new Set<PerfectionKind>([kind, ...(perfection.alsoApplies ?? [])]);
  const directRules: readonly PerfectionKind[] = ['prohibition', 'frustration', 'refranation', 'signChange'];
  const directHeld = directRules.filter((rule) => held.has(rule)).length;
  const lateAscendant = judgment.considerations.some((c) => c.key === 'ascendant-too-late' && c.applies);
  const applies: Readonly<Record<HoraryPractitionerKey, boolean>> = {
    'non-radical-chart': !judgment.radical,
    'late-ascendant-limit': lateAscendant,
    'house-by-exact-cusp': saturnHouse === 6 || saturnHouse === 7,
    'perfection-orbs': kind !== 'none',
    'rule-order': directHeld >= 2 || (held.has('translation') && held.has('collection')),
    'sign-change': kind === 'signChange',
  };
  return HORARY_PRACTITIONER_KEYS.filter((key) => applies[key]).map((key) => ({
    key,
    reason: HORARY_PRACTITIONER_REASONS[key],
  }));
}

/**
 * The longest forward search, in days, and the cap on a reported direct-aspect time: `judgePerfection` does not report
 * a time past it, and `solveMotionForecast` searches no further. The 30-day floor and the factor 2 in the window
 * formula and this 365 are the code's own choices, not cited from a source (#2242).
 */
const MAX_SEARCH_DAYS = 365;

/**
 * Solves the order of the contacts from the real ephemeris (#2177, owner decision: solve, do not estimate). Over one
 * window starting at the question moment it finds, for every major aspect that involves a significator, the first
 * exact moment (a root of the separation minus the aspect angle), each significator's first station and its first
 * sign ingress, all by sample-then-bisect to a second. The window is twice the longest constant-speed estimate among
 * those contacts, at least 30 days and at most `MAX_SEARCH_DAYS`. A contact with no root in the window keeps its
 * estimate and the result stays labelled estimated.
 */
async function solveMotionForecast(
  data: ChartData,
  questionJd: JulianDayUT,
  provider: EphemerisProvider,
  significators: readonly BodyId[],
): Promise<HoraryMotionForecast> {
  const contacts = data.aspects.filter(
    (found) =>
      found.aspect.family === 'major' &&
      HORARY_PLANET_IDS.includes(found.bodyA) &&
      HORARY_PLANET_IDS.includes(found.bodyB) &&
      (significators.includes(found.bodyA) || significators.includes(found.bodyB)),
  );
  const estimates = contacts.map((found) => timeToPerfect(found, data.positions) ?? 0);
  const window = Math.min(MAX_SEARCH_DAYS, Math.max(30, 2 * Math.max(0, ...estimates)));
  const toJd = questionJd + window;

  const { roots: rootsByIndex, unsettled } = await findAspectRoots(
    provider,
    contacts.map((found) => ({ bodyA: found.bodyA, bodyB: found.bodyB, angle: found.aspect.angle })),
    questionJd,
    toJd,
  );
  const contactDays = new Map<string, number>();
  for (const [index, jd] of rootsByIndex) {
    // A sampled step before the root could have hidden a touch, so this root may not be the first: keep the estimate (#2244).
    if (unsettled.has(index)) continue;
    const found = contacts[index];
    if (found !== undefined) contactDays.set(contactKey(found.bodyA, found.bodyB), jd - questionJd);
  }

  const stations = await findStations(provider, significators, questionJd, toJd);
  const stationDays = new Map<BodyId, number>();
  for (const station of stations) {
    if (!stationDays.has(station.body)) stationDays.set(station.body, station.jd - questionJd);
  }
  const signChangeDays = new Map<BodyId, number>();
  for (const body of significators) {
    const first = await findFirstSignIngress(body, questionJd, toJd, provider);
    if (first !== undefined) signChangeDays.set(body, first.jd - questionJd);
  }
  return { stationDays, signChangeDays, contactDays, solved: true, windowDays: window };
}

/**
 * Solves the order of the contacts from the real ephemeris, then judges with prohibition, frustration, sign change and
 * refranation read from those solved times (#2177). Where a contact cannot be solved the estimate stays and the
 * result is not marked `fromEphemeris`.
 */
export async function judgeHoraryWithMotion(
  data: ChartData,
  questionJd: JulianDayUT,
  provider: EphemerisProvider,
  quesitedHouse: number,
  moon: HoraryMoonInput,
  options: HoraryJudgmentOptions = {},
): Promise<HoraryJudgment> {
  const initial = judgeHorary(data, quesitedHouse, moon, options);
  const forecast = await solveMotionForecast(data, questionJd, provider, [
    ...new Set([initial.querent.ruler, initial.quesited.ruler]),
  ]);
  return judgeHorary(data, quesitedHouse, moon, { ...options, motionForecast: forecast });
}
