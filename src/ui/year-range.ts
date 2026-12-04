/**
 * The year range the shipped ephemeris data covers, and the clamp for a year typed into a
 * range field (shared by the planetary-cycles and eclipse screens).
 */
/**
 * @module ui/year-range
 * @purpose Defines the year range the shipped ephemeris data covers and clamps a typed year into it, shared by the planetary-cycles and eclipse screens.
 * @conventions Pure constants/helper over `ephemeris/assets` (the single record of the supported range) — no DOM or React — so it can be imported by any screen that needs the ephemeris's valid year range.
 * @exports MIN_EPHEMERIS_YEAR, MAX_EPHEMERIS_YEAR, clampEphemerisYear
 */
import { EPHEMERIS_FIRST_INSTANT, EPHEMERIS_YEAR_RANGE } from '../ephemeris/assets.js';

/** The first and last whole year fully inside the shipped ephemeris data (`sepl_18` and friends); see `EPHEMERIS_FIRST_INSTANT`. */
export const MIN_EPHEMERIS_YEAR: number = EPHEMERIS_FIRST_INSTANT.year + 1;
export const MAX_EPHEMERIS_YEAR: number = EPHEMERIS_YEAR_RANGE.last;

/** Clamps a typed year into the range the ephemeris covers; `undefined` for anything that is not a whole number. */
export function clampEphemerisYear(value: string): number | undefined {
  if (!/^-?\d+$/.test(value.trim())) return undefined;
  return Math.min(MAX_EPHEMERIS_YEAR, Math.max(MIN_EPHEMERIS_YEAR, Number(value)));
}
