/**
 * @module domain/sky-times
 * @purpose Sky Times (#2064): for every body of the chart body set, the rise, upper culmination, set and lower culmination on one local calendar day at one place, with each time in the place's local time and in UT, and an explicit status for a body that is circumpolar or never rises that day.
 * @conventions Every time comes from `EphemerisProvider.riseTransit` with the `visual` horizon, the path the planetary hour uses (owner decision on #2064): the upper limb with refraction, and the Moon topocentric, as `swe_rise_trans` computes by default (Swiss Ephemeris doc/swephprg.md, `swe_rise_trans`, lines 1909-2004, cited on #2064); this module does no rise arithmetic. The day is the place's civil day: tzdb's zone for the coordinates, or Local Mean Time before standard time (`useLocalMeanTime`, as `time/resolve` does). An event is listed when it falls in that day (the first one after local midnight); otherwise it is `none`. Where neither a rise nor a set falls in the day, the body stays on one side of the horizon all day, and its apparent centre altitude at the upper culmination tells which: above is `circumpolar`, below is `never-rises`. Times are rounded to the minute; UTC and UT differ by under a second, which that rounding absorbs. `provider` must already be initialized; dates outside the shipped ephemeris are refused by the engine.
 * @exports SKY_TIME_EVENTS, SkyTimeEvent, SkyClock, SkyEventTime, SkyBodyStatus, SkyTimesRow, SkyTimes, SkyTimesInput, computeSkyTimes
 */
import { bodiesFor } from '../astrology/bodies.js';
import type { BodyId, EphemerisProvider, GeoPosition, JulianDayUT, RiseTransitEvent } from '../ephemeris/types.js';
import { luxonModule } from '../time/zone-data.js';
import { localMeanTimeOffsetMinutes, lookupZone, useLocalMeanTime, zoneOffsetMinutes } from '../time/zones.js';

/** The four events in table order: rise, upper culmination, set, lower culmination. */
export const SKY_TIME_EVENTS = [
  'rise',
  'culminate',
  'set',
  'anticulminate',
] as const satisfies readonly RiseTransitEvent[];
export type SkyTimeEvent = (typeof SKY_TIME_EVENTS)[number];

/** A wall-clock reading: `YYYY-MM-DD` and `HH:MM`. */
export interface SkyClock {
  readonly date: string;
  readonly time: string;
}

/** One event of one body: its moment, read on the place's clock and in UT, or `none` when it does not fall that day. */
export type SkyEventTime =
  | {
      readonly kind: 'time';
      readonly jd: JulianDayUT;
      readonly local: SkyClock;
      readonly ut: SkyClock;
      /** The place's offset from UT at the event, in minutes east. */
      readonly offsetMinutes: number;
    }
  | { readonly kind: 'none' };

/** Whether the body crosses the horizon that day, or stays above it (circumpolar) or below it (never rises). */
export type SkyBodyStatus = 'rises-and-sets' | 'circumpolar' | 'never-rises';

export interface SkyTimesRow {
  readonly bodyKey: string;
  readonly status: SkyBodyStatus;
  readonly events: Readonly<Record<SkyTimeEvent, SkyEventTime>>;
}

export interface SkyTimes {
  /** The chosen local date, `YYYY-MM-DD`. */
  readonly date: string;
  readonly place: GeoPosition;
  /** The IANA zone the local times are on, or `null` when they are Local Mean Time. */
  readonly zone: string | null;
  /** The place's offset from UT at the start of the day, in minutes east. */
  readonly dayStartOffsetMinutes: number;
  /** The first instant of the local day, and the first instant of the next one. */
  readonly dayStartJd: JulianDayUT;
  readonly dayEndJd: JulianDayUT;
  readonly rows: readonly SkyTimesRow[];
}

export interface SkyTimesInput {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly place: GeoPosition;
}

const UNIX_EPOCH_JD = 2_440_587.5;
const MS_PER_DAY = 86_400_000;
const MS_PER_MINUTE = 60_000;

function jdFromMs(ms: number): JulianDayUT {
  return ms / MS_PER_DAY + UNIX_EPOCH_JD;
}

function msFromJd(jd: JulianDayUT): number {
  return (jd - UNIX_EPOCH_JD) * MS_PER_DAY;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function isoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
}

/** The place's clock: its zone's offset at an instant, or a fixed Local Mean Time offset. */
interface PlaceClock {
  readonly zone: string | null;
  readonly offsetAt: (ms: number) => number;
  /** The instant of local midnight at the start of `year-month-day`. */
  readonly midnight: (year: number, month: number, day: number) => number;
}

function placeClock(place: GeoPosition, year: number, month: number, day: number): PlaceClock {
  const zone = lookupZone(place);
  if (useLocalMeanTime(zone, year, Date.UTC(year, month - 1, day))) {
    const offset = localMeanTimeOffsetMinutes(place.longitude);
    return {
      zone: null,
      offsetAt: () => offset,
      midnight: (y, m, d) => Date.UTC(y, m - 1, d) - offset * MS_PER_MINUTE,
    };
  }
  const { DateTime } = luxonModule();
  return {
    zone,
    offsetAt: (ms) => zoneOffsetMinutes(zone, ms),
    // luxon resolves a midnight that a DST change skips to the first instant of that day.
    midnight: (y, m, d) => DateTime.fromObject({ year: y, month: m, day: d }, { zone }).toMillis(),
  };
}

function clockAt(ms: number, offsetMinutes: number): SkyClock {
  const shifted = new Date(ms + offsetMinutes * MS_PER_MINUTE);
  return {
    date: isoDate(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate()),
    time: `${pad2(shifted.getUTCHours())}:${pad2(shifted.getUTCMinutes())}`,
  };
}

function eventTime(jd: JulianDayUT | undefined, start: JulianDayUT, end: JulianDayUT, clock: PlaceClock): SkyEventTime {
  if (jd === undefined || jd < start || jd >= end) return { kind: 'none' };
  const ms = Math.round(msFromJd(jd) / MS_PER_MINUTE) * MS_PER_MINUTE;
  const offsetMinutes = clock.offsetAt(ms);
  return { kind: 'time', jd, local: clockAt(ms, offsetMinutes), ut: clockAt(ms, 0), offsetMinutes };
}

/**
 * Apparent altitude of the body's centre, with refraction (the engine's `azimuthAltitude`, as `rise-set-chart` reads
 * it), so a body that grazes the horizon is classed by what is seen, as the visual horizon is.
 */
async function apparentAltitude(
  provider: EphemerisProvider,
  jd: JulianDayUT,
  body: BodyId,
  place: GeoPosition,
): Promise<number> {
  const position = await provider.position(jd, body);
  const horizontal = await provider.azimuthAltitude(
    jd,
    { longitude: position.longitude, latitude: position.latitude },
    place,
  );
  return horizontal.apparentAltitude;
}

/** The Sky Times table for the local day `year-month-day` at `place`. */
export async function computeSkyTimes(provider: EphemerisProvider, input: SkyTimesInput): Promise<SkyTimes> {
  const { year, month, day, place } = input;
  const clock = placeClock(place, year, month, day);
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  const dayStartJd = jdFromMs(clock.midnight(year, month, day));
  const dayEndJd = jdFromMs(clock.midnight(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate()));

  const rows: SkyTimesRow[] = [];
  for (const body of bodiesFor()) {
    const at = async (event: SkyTimeEvent): Promise<SkyEventTime> =>
      eventTime(await provider.riseTransit(dayStartJd, body.id, place, event, 'visual'), dayStartJd, dayEndJd, clock);
    const events: Record<SkyTimeEvent, SkyEventTime> = {
      rise: await at('rise'),
      culminate: await at('culminate'),
      set: await at('set'),
      anticulminate: await at('anticulminate'),
    };
    let status: SkyBodyStatus = 'rises-and-sets';
    if (events.rise.kind === 'none' && events.set.kind === 'none') {
      // No horizon crossing in the day, so the body stays on one side of it all day; one sample says which. The upper
      // culmination is its highest point, so a body below the horizon even there never rises.
      const sampleJd = events.culminate.kind === 'time' ? events.culminate.jd : (dayStartJd + dayEndJd) / 2;
      status = (await apparentAltitude(provider, sampleJd, body.id, place)) > 0 ? 'circumpolar' : 'never-rises';
    }
    rows.push({ bodyKey: body.key, status, events });
  }
  return {
    date: isoDate(year, month, day),
    place,
    zone: clock.zone,
    dayStartOffsetMinutes: clock.offsetAt(msFromJd(dayStartJd)),
    dayStartJd,
    dayEndJd,
    rows,
  };
}
