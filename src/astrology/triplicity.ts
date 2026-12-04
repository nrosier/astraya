/**
 * Triplicity rulers: day, night and participating (#26).
 *
 * Each of the four elements has three rulers rather than one, following the
 * Dorothean table (Brennan, Hellenistic Astrology (2017), ch. 8, pp. 267-268,
 * Table 8.1, after Dorotheus, Carmen 1.1), as distinct from Ptolemy's own
 * (differently-assigned, participating-ruler-free) triplicity table in the
 * Tetrabiblos. This module implements only the Dorothean table; it does not
 * attempt to also model Ptolemy's variant.
 *
 * Lilly differs for water: he gives Mars as ruler of the watery triplicity by
 * day and by night (Christian Astrology, Book I ch. X and ch. XVIII). Astraya
 * keeps the Dorothean table (owner decision on #2101).
 *
 * Which ruler applies — day or night — depends on the sect of the chart
 * (whether the Sun is above or below the horizon), which this module does not
 * compute: that belongs with sect/combustion (#28). Callers who already know
 * the sect pass it in explicitly; this module only holds the static table.
 */

/**
 * @module Triplicity
 * @purpose Resolves the day/night/participating triplicity rulers for an element or longitude.
 * @conventions Implements only the Dorothean triplicity table (Brennan 2017, Table 8.1); Lilly's Mars-only water triplicity is not offered (#2101), nor Ptolemy's differently-assigned, participating-ruler-free variant; which ruler (day/night) applies depends on chart sect, computed elsewhere (sect.ts) and passed in by the caller.
 * @exports triplicityRulersOf, triplicityRulersAt, triplicityRoleOf
 */
import { bodyByKey } from './bodies.js';
import type { BodyId, Degrees } from '../ephemeris/types.js';
import type { Element } from './signs.js';
import { signOf } from './signs.js';

function id(key: string): BodyId {
  const body = bodyByKey(key);
  if (!body) throw new Error(`unreachable: body key "${key}" is not in the canonical body set`);
  return body.id;
}

export interface TriplicityRulers {
  readonly day: BodyId;
  readonly night: BodyId;
  readonly participating: BodyId;
}

const TRIPLICITY_RULERS: Readonly<Record<Element, TriplicityRulers>> = {
  fire: { day: id('sun'), night: id('jupiter'), participating: id('saturn') },
  earth: { day: id('venus'), night: id('moon'), participating: id('mars') },
  air: { day: id('saturn'), night: id('mercury'), participating: id('jupiter') },
  water: { day: id('venus'), night: id('mars'), participating: id('moon') },
};

/** The day/night/participating rulers of an element's triplicity. */
export function triplicityRulersOf(element: Element): TriplicityRulers {
  return TRIPLICITY_RULERS[element];
}

/** The day/night/participating rulers of the triplicity a longitude falls in. */
export function triplicityRulersAt(longitude: Degrees): TriplicityRulers {
  return triplicityRulersOf(signOf(longitude).element);
}

export type TriplicityRole = keyof TriplicityRulers;

/** Whether `body` holds any triplicity role for the sign at `longitude`. */
export function triplicityRoleOf(body: BodyId, longitude: Degrees): TriplicityRole | undefined {
  const rulers = triplicityRulersAt(longitude);
  if (rulers.day === body) return 'day';
  if (rulers.night === body) return 'night';
  if (rulers.participating === body) return 'participating';
  return undefined;
}
