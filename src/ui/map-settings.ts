/**
 * The Astrocartography map's settings (#512): what the map is drawn from, as one value that is edited as a draft and
 * applied as a whole. Pure, so the validation and the one-line summary are tested without a DOM.
 */
/**
 * @module ui/map-settings
 * @purpose Defines the map's settings value (chart, line types, bodies, Local Space, Fixed Stars, relocation and the #2063 extra line kinds), its defaults, equality, validation and applied-state summary.
 * @conventions Relocation coordinates are kept as typed text so a half-typed "-" is a work in progress, not a coordinate of zero; both empty means no relocation, one filled is an error; a valid draft is the only thing that can be applied.
 * @exports LineType, ALL_LINE_TYPES, ChartChoice, MapSettings, DEFAULT_MAP_SETTINGS, sameMapSettings, parseCoordinate, relocationErrors, relocationOf, summaryCounts, extraLineCount, chartChoiceErrors, momentOfChoice. Every #2063 extra line kind is a field that is off by default, so a map with the defaults is the natal map as before.
 */
import { DEFAULT_ACG_ASPECT_KEYS } from '../astrology/acg-extras.js';
import { TRADITIONAL_ACG_BODY_IDS } from '../domain/astrocartography.js';
import type { BodyId, GeoPosition } from '../ephemeris/types.js';
import { parseLatitude, parseLongitude } from './place-fields.js';
import type { BirthMomentInput } from '../time/types.js';

export type LineType = 'MC' | 'IC' | 'AC' | 'DC';
export const ALL_LINE_TYPES: readonly LineType[] = ['MC', 'IC', 'AC', 'DC'];

/**
 * Which chart the map is drawn from (#2063). The person's own natal chart by default; one of their dated life events
 * (cast at the birthplace, noon when the event has no time); or any other moment and place typed in (a horary or
 * electional chart, an event moment). Every chart Astraya casts rests on one `BirthMomentInput`, which is all the map needs.
 */
export type ChartChoice =
  | { readonly kind: 'natal' }
  | { readonly kind: 'life-event'; readonly eventId: string }
  | {
      readonly kind: 'moment';
      /** `YYYY-MM-DD`, typed text. */
      readonly date: string;
      /** `HH:MM`, typed text. */
      readonly time: string;
      readonly latitude: string;
      readonly longitude: string;
    };

export interface MapSettings {
  /** The chart the map is drawn from. Default the natal chart. */
  readonly chart: ChartChoice;
  readonly lineTypes: readonly LineType[];
  readonly bodies: readonly BodyId[];
  readonly localSpace: boolean;
  /** Draw the paran star list's lines (#2018). Default off, so the planetary map is unchanged. */
  readonly fixedStars: boolean;
  /** Typed text; '' for none. */
  readonly relocationLat: string;
  readonly relocationLon: string;
  /** Cyclocartography (#2063): transit lines for `cycleDate`, drawn over the natal lines. Default off. */
  readonly transitLines: boolean;
  /** Cyclocartography: progressed lines (the Progressions screen's secondary progression) for `cycleDate`. Default off. */
  readonly progressedLines: boolean;
  /** `YYYY-MM-DD` the cyclocartography lines are for; '' means today. */
  readonly cycleDate: string;
  /** Aspect-to-angle lines (#2063). Default off. */
  readonly aspectLines: boolean;
  /** Which aspects they use: conjunction and opposition by default; the others only when the user turns them on. */
  readonly aspectKeys: readonly string[];
  /** Midpoint lines (#2063): the shorter-arc midpoint of two bodies, where it is on an angle. Default off. */
  readonly midpointLines: boolean;
  /** Paran latitude lines (#2063), from the Placements table's paran points. Default off. */
  readonly paranLines: boolean;
  /** Zenith and nadir points for each body (#2063). Default off. */
  readonly zeniths: boolean;
  /** Orb zones around the lines (#2063), as wide as the body's own aspect orb. Default off. */
  readonly orbZones: boolean;
}

export const DEFAULT_MAP_SETTINGS: MapSettings = {
  chart: { kind: 'natal' },
  lineTypes: ALL_LINE_TYPES,
  bodies: TRADITIONAL_ACG_BODY_IDS,
  localSpace: false,
  fixedStars: false,
  relocationLat: '',
  relocationLon: '',
  transitLines: false,
  progressedLines: false,
  cycleDate: '',
  aspectLines: false,
  aspectKeys: DEFAULT_ACG_ASPECT_KEYS,
  midpointLines: false,
  paranLines: false,
  zeniths: false,
  orbZones: false,
};

const sameSet = <T>(a: readonly T[], b: readonly T[]): boolean =>
  a.length === b.length && a.every((item) => b.includes(item));

function sameChart(a: ChartChoice, b: ChartChoice): boolean {
  if (a.kind === 'moment' && b.kind === 'moment') {
    return a.date === b.date && a.time === b.time && a.latitude === b.latitude && a.longitude === b.longitude;
  }
  if (a.kind === 'life-event' && b.kind === 'life-event') return a.eventId === b.eventId;
  return a.kind === b.kind;
}

export function sameMapSettings(a: MapSettings, b: MapSettings): boolean {
  return (
    sameChart(a.chart, b.chart) &&
    a.transitLines === b.transitLines &&
    a.progressedLines === b.progressedLines &&
    a.cycleDate === b.cycleDate &&
    a.aspectLines === b.aspectLines &&
    sameSet(a.aspectKeys, b.aspectKeys) &&
    a.midpointLines === b.midpointLines &&
    a.paranLines === b.paranLines &&
    a.zeniths === b.zeniths &&
    a.orbZones === b.orbZones &&
    sameSet(a.lineTypes, b.lineTypes) &&
    sameSet(a.bodies, b.bodies) &&
    a.localSpace === b.localSpace &&
    a.fixedStars === b.fixedStars &&
    a.relocationLat === b.relocationLat &&
    a.relocationLon === b.relocationLon
  );
}

export function parseCoordinate(value: string, min: number, max: number): number | undefined {
  if (value.trim() === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= min && parsed <= max ? parsed : undefined;
}

export interface RelocationErrors {
  readonly latitude?: 'range' | 'both';
  readonly longitude?: 'range' | 'both';
}

/** What is wrong with the relocation fields, if anything: empty pair is fine, one empty is `both`, out of range or not a number is `range`. */
export function relocationErrors(settings: MapSettings): RelocationErrors {
  const latEmpty = settings.relocationLat.trim() === '';
  const lonEmpty = settings.relocationLon.trim() === '';
  if (latEmpty && lonEmpty) return {};
  return {
    ...(latEmpty
      ? { latitude: 'both' as const }
      : parseCoordinate(settings.relocationLat, -90, 90) === undefined
        ? { latitude: 'range' as const }
        : {}),
    ...(lonEmpty
      ? { longitude: 'both' as const }
      : parseCoordinate(settings.relocationLon, -180, 180) === undefined
        ? { longitude: 'range' as const }
        : {}),
  };
}

/** The relocation place, once both fields are valid; `undefined` otherwise. */
export function relocationOf(settings: Pick<MapSettings, 'relocationLat' | 'relocationLon'>): GeoPosition | undefined {
  const latitude = parseCoordinate(settings.relocationLat, -90, 90);
  const longitude = parseCoordinate(settings.relocationLon, -180, 180);
  return latitude === undefined || longitude === undefined ? undefined : { latitude, longitude, altitude: 0 };
}

/** The numbers the applied-state summary names. */
export function summaryCounts(settings: MapSettings): {
  readonly lineTypes: number;
  readonly bodies: number;
  readonly localSpace: boolean;
  readonly relocated: boolean;
} {
  return {
    lineTypes: settings.lineTypes.length,
    bodies: settings.bodies.length,
    localSpace: settings.localSpace,
    relocated: relocationOf(settings) !== undefined,
  };
}

/** How many of the #2063 extra line kinds are on: the applied-state summary names it. */
export function extraLineCount(settings: MapSettings): number {
  return [
    settings.transitLines,
    settings.progressedLines,
    settings.aspectLines,
    settings.midpointLines,
    settings.paranLines,
    settings.zeniths,
    settings.orbZones,
  ].filter(Boolean).length;
}

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** True when `year-month-day` names a real calendar day. */
function isRealDate(year: number, month: number, day: number): boolean {
  const probe = new Date(Date.UTC(year, month - 1, day));
  return probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day;
}

export interface ChartChoiceErrors {
  readonly date?: true;
  readonly time?: true;
  readonly latitude?: true;
  readonly longitude?: true;
}

/** What is wrong with a typed moment, if anything; the natal and life-event choices have nothing to check. */
export function chartChoiceErrors(choice: ChartChoice): ChartChoiceErrors {
  if (choice.kind !== 'moment') return {};
  const date = DATE_PATTERN.exec(choice.date.trim());
  return {
    ...(date === null || !isRealDate(Number(date[1]), Number(date[2]), Number(date[3])) ? { date: true as const } : {}),
    ...(TIME_PATTERN.test(choice.time.trim()) ? {} : { time: true as const }),
    ...(parseLatitude(choice.latitude) === undefined ? { latitude: true as const } : {}),
    ...(parseLongitude(choice.longitude) === undefined ? { longitude: true as const } : {}),
  };
}

/**
 * The moment a typed chart choice names, as the horary and electional screens form theirs: local civil time at the
 * place, whose zone is found from the coordinates. `undefined` while any field is wrong.
 */
export function momentOfChoice(
  choice: Extract<ChartChoice, { readonly kind: 'moment' }>,
): BirthMomentInput | undefined {
  if (Object.keys(chartChoiceErrors(choice)).length > 0) return undefined;
  const date = DATE_PATTERN.exec(choice.date.trim());
  const time = TIME_PATTERN.exec(choice.time.trim());
  const latitude = parseLatitude(choice.latitude);
  const longitude = parseLongitude(choice.longitude);
  if (date === null || time === null || latitude === undefined || longitude === undefined) return undefined;
  return {
    civil: {
      year: Number(date[1]),
      month: Number(date[2]),
      day: Number(date[3]),
      hour: Number(time[1]),
      minute: Number(time[2]),
      second: 0,
    },
    coordinates: { latitude, longitude },
  };
}
