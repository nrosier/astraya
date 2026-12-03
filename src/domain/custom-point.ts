/**
 * User-defined points (#566): a named point computed from a user-typed formula over this
 * chart's own bodies and angles — "Sun + Moon - Ascendant", matching the Lot of Fortune's own
 * day-formula shape (`arabic-parts.ts`'s `LotFormula.dayFormula`, shown there only as display
 * text, never parsed). `astrology/formula-parser.ts` is the safe parser/evaluator this builds
 * on; this module is only the "which identifier names does a chart actually have, and what are
 * their longitudes" half — the parser itself has no opinion on chart vocabulary.
 *
 * Formula validation stays separate from persistence and rendering: callers can reject a custom
 * name/formula that is redundant with a built-in point before adding it to their own chart view.
 */
/**
 * @module domain/custom-point
 * @purpose Resolves a chart's bodies/angles by name, evaluates a user-typed formula against them, and detects built-in-point redundancy.
 * @conventions Identifier names are the same lowercase body keys `bodies.ts` already uses (`sun`, `moon`, …) plus `ascendant`/`midheaven`/`vertex`/`partoffortune`/`partofspirit` for the angles/lots `ChartData` carries directly (not in `positions`) — case-insensitive, matching how a user is likely to type a formula, not an enforced style. A formula point's speed is the formula over its operands' rates (angles and lots from `anglePointSpeeds`, literals contribute 0), so it sweeps with its operands (#2102).
 * @exports resolveChartIdentifier, customPointLongitude, customPointSpeed, redundantBuiltInPoint, materializeCustomPoints, customPointBodyId, customPointByBody, ComputedCustomPoint, FormulaError
 */
import { bodyById, bodyByKey } from '../astrology/bodies.js';
import {
  evaluateFormula,
  evaluateFormulaRate,
  FormulaError,
  type IdentifierResolver,
} from '../astrology/formula-parser.js';
import type { BodyId, BodyPosition, Degrees } from '../ephemeris/types.js';
import type { ChartData } from './chart-compute.js';
import type { CustomPointDefinition } from './person.js';

/** A saved formula point materialized for one computed chart. */
export interface ComputedCustomPoint {
  /** Stable point identity derived from the persisted definition id, kept outside Swiss Ephemeris ids. */
  readonly body: BodyId;
  readonly id: string;
  readonly name: string;
  readonly formula: string;
  readonly position: BodyPosition;
}

/**
 * Converts an opaque persisted id into a deterministic negative `BodyId`, avoiding every Swiss
 * Ephemeris id and the `-1` sentinel used internally for angle-aspect matching.
 */
export function customPointBodyId(id: string): BodyId {
  let hash = 2_166_136_261;
  for (const character of id) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16_777_619);
  }
  return -2 - (hash >>> 0);
}

// A `Map`, not a plain object literal: an object literal's lookup falls through the prototype
// chain, so a user-typed name like "__proto__"/"constructor" would silently resolve to a
// built-in object instead of `undefined` — a real footgun for a resolver keyed by untrusted
// input. `Map.get` has no such fallthrough.
const ANGLE_RESOLVERS: ReadonlyMap<string, (data: ChartData) => Degrees> = new Map([
  ['ascendant', (data: ChartData) => data.houses.ascendant],
  ['asc', (data: ChartData) => data.houses.ascendant],
  ['midheaven', (data: ChartData) => data.houses.midheaven],
  ['mc', (data: ChartData) => data.houses.midheaven],
  ['vertex', (data: ChartData) => data.houses.vertex],
  ['partoffortune', (data: ChartData) => data.partOfFortune],
  ['fortune', (data: ChartData) => data.partOfFortune],
  ['partofspirit', (data: ChartData) => data.partOfSpirit],
  ['spirit', (data: ChartData) => data.partOfSpirit],
]);

// The rate of each angle/lot operand, from the chart's second sample (`anglePointSpeeds`). When the
// houses cannot be used that sample is undefined; the rate is then 0 (the former behaviour), never
// undefined, so a chart that computes today cannot start throwing (#2102).
const ANGLE_RATE_RESOLVERS: ReadonlyMap<string, (data: ChartData) => number> = new Map([
  ['ascendant', (data: ChartData) => data.anglePointSpeeds?.ascendant ?? 0],
  ['asc', (data: ChartData) => data.anglePointSpeeds?.ascendant ?? 0],
  ['midheaven', (data: ChartData) => data.anglePointSpeeds?.midheaven ?? 0],
  ['mc', (data: ChartData) => data.anglePointSpeeds?.midheaven ?? 0],
  ['vertex', (data: ChartData) => data.anglePointSpeeds?.vertex ?? 0],
  ['partoffortune', (data: ChartData) => data.anglePointSpeeds?.partOfFortune ?? 0],
  ['fortune', (data: ChartData) => data.anglePointSpeeds?.partOfFortune ?? 0],
  ['partofspirit', (data: ChartData) => data.anglePointSpeeds?.partOfSpirit ?? 0],
  ['spirit', (data: ChartData) => data.anglePointSpeeds?.partOfSpirit ?? 0],
]);

/**
 * Resolves one identifier name (a body key or an angle/lot name, case-insensitive) to its
 * longitude in `data`, or `undefined` if the name is unrecognised or that body isn't present in
 * this chart's own position list (e.g. a modern point hidden by the active visibility policy).
 */
export function resolveChartIdentifier(data: ChartData, name: string): Degrees | undefined {
  const lower = name.toLowerCase();
  const angle = ANGLE_RESOLVERS.get(lower);
  if (angle !== undefined) return angle(data);
  const body = bodyByKey(lower);
  if (body === undefined) return undefined;
  return data.positions.find((position) => position.body === body.id)?.longitude;
}

/** Evaluates `formula` against `data`'s own bodies/angles, wrapped into [0, 360). Throws `FormulaError` on any parse or unresolved-name failure — the caller decides how to surface that to a user. */
export function customPointLongitude(data: ChartData, formula: string): Degrees {
  const resolve: IdentifierResolver = (name) => resolveChartIdentifier(data, name);
  return evaluateFormula(formula, resolve);
}

/** The speed of `formula` in degrees/day: the formula over its operands' rates (#2102). An unknown name throws `FormulaError`, as for the longitude. */
export function customPointSpeed(data: ChartData, formula: string): number {
  const resolveRate: IdentifierResolver = (name) => {
    const lower = name.toLowerCase();
    const angle = ANGLE_RATE_RESOLVERS.get(lower);
    if (angle !== undefined) return angle(data);
    const body = bodyByKey(lower);
    if (body === undefined) return undefined;
    return data.positions.find((position) => position.body === body.id)?.longitudeSpeed;
  };
  return evaluateFormulaRate(formula, resolveRate);
}

/** A built-in identifier the formula duplicates at the supplied chart moment, or `undefined` when it is distinct. */
export function redundantBuiltInPoint(data: ChartData, formula: string, tolerance = 1e-9): string | undefined {
  const longitude = customPointLongitude(data, formula);
  const candidates = [
    ...data.positions.map((position) => bodyById(position.body)?.key),
    'ascendant',
    'midheaven',
    'vertex',
    'partoffortune',
    'partofspirit',
  ].filter((candidate): candidate is string => candidate !== undefined);
  for (const candidate of candidates) {
    const candidateLongitude = resolveChartIdentifier(data, candidate);
    if (candidateLongitude === undefined) continue;
    const separation = Math.abs(((longitude - candidateLongitude + 540) % 360) - 180);
    if (separation <= tolerance) return candidate;
  }
  return undefined;
}

/** Resolves persisted formula definitions into chart positions without executing user code. */
export function materializeCustomPoints(
  data: ChartData,
  definitions: readonly CustomPointDefinition[] | undefined,
): readonly ComputedCustomPoint[] {
  if (definitions === undefined || definitions.length === 0) return [];
  const usedBodies = new Set<BodyId>();
  return definitions
    .filter((definition) => definition.enabled !== false)
    .map((definition) => {
      const body = customPointBodyId(definition.id);
      if (usedBodies.has(body)) throw new FormulaError(`Custom point id collision for "${definition.name}"`);
      usedBodies.add(body);
      const longitude = customPointLongitude(data, definition.formula);
      return {
        body,
        id: definition.id,
        name: definition.name,
        formula: definition.formula,
        position: {
          body,
          longitude,
          latitude: 0,
          distance: 0,
          longitudeSpeed: customPointSpeed(data, definition.formula),
          latitudeSpeed: 0,
          distanceSpeed: 0,
          retrograde: false,
        },
      };
    });
}

/** Returns the materialized custom point for a numeric chart-body identity. */
export function customPointByBody(data: ChartData, body: BodyId): ComputedCustomPoint | undefined {
  return data.customPoints?.find((point) => point.body === body);
}

export { FormulaError };
