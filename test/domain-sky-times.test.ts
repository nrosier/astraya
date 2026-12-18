/**
 * Sky Times (#2064), on the real engine (no mocks): rise, upper culmination, set and lower culmination at the visual
 * horizon (upper limb with refraction; the Moon topocentric), on the place's local day.
 *
 * Reference: U.S. Naval Observatory, Astronomical Applications Department, "Sun and Moon Data for One Day"
 * (https://aa.usno.navy.mil/data/RS_OneDay; the same data from its API, https://aa.usno.navy.mil/api/rstt/oneday,
 * apiversion 4.0.1, read 2026-12-18). USNO times rise and set by the upper limb on the horizon with refraction, the
 * definition the owner chose on #2064, and publishes them to the minute, so the check allows one minute.
 *
 * - Royal Observatory Greenwich (51.4769° N, 0.0005° W), 2024-06-21, times in UT (tz=0): Sun rise 03:43, upper transit
 *   12:02, set 20:21; Moon set 02:24, rise 20:43.
 * - The same place, 2024-12-21, UT: Sun rise 08:03, upper transit 11:58, set 15:53.
 * - Longyearbyen, Svalbard (78.22° N, 15.65° E): on 2024-06-21 the Sun is "continuously above the horizon"; on 2024-12-21
 *   it is "continuously below the horizon".
 */
import { describe, expect, it } from 'vitest';
import { computeSkyTimes, type SkyEventTime, type SkyTimesRow } from '../src/domain/sky-times.js';
import { BODIES } from '../src/astrology/bodies.js';
import { getEngine } from './engine-harness.js';

const GREENWICH = { latitude: 51.4769, longitude: -0.0005, altitude: 0 };
const AMSTERDAM = { latitude: 52.3676, longitude: 4.9041, altitude: 0 };
const LONGYEARBYEN = { latitude: 78.22, longitude: 15.65, altitude: 0 };

function row(rows: readonly SkyTimesRow[], key: string): SkyTimesRow {
  const found = rows.find((candidate) => candidate.bodyKey === key);
  if (found === undefined) throw new Error(`no row for ${key}`);
  return found;
}

/** Minutes of the day of an event's UT reading. */
function utMinutes(event: SkyEventTime): number {
  if (event.kind !== 'time') throw new Error('expected a time');
  const [hours, minutes] = event.ut.time.split(':').map(Number);
  return (hours ?? Number.NaN) * 60 + (minutes ?? Number.NaN);
}

function minutesOf(text: string): number {
  const [hours, minutes] = text.split(':').map(Number);
  return (hours ?? Number.NaN) * 60 + (minutes ?? Number.NaN);
}

describe('computeSkyTimes (#2064)', () => {
  it('matches the USNO almanac for the Sun at Greenwich on 21 June 2024: rise 03:43, transit 12:02, set 20:21 UT', async () => {
    const engine = await getEngine();
    const times = await computeSkyTimes(engine, { year: 2024, month: 6, day: 21, place: GREENWICH });
    const sun = row(times.rows, 'sun');
    expect(sun.status).toBe('rises-and-sets');
    expect(Math.abs(utMinutes(sun.events.rise) - minutesOf('03:43'))).toBeLessThanOrEqual(1);
    expect(Math.abs(utMinutes(sun.events.culminate) - minutesOf('12:02'))).toBeLessThanOrEqual(1);
    expect(Math.abs(utMinutes(sun.events.set) - minutesOf('20:21'))).toBeLessThanOrEqual(1);
  });

  it('matches the USNO almanac for the Sun at Greenwich on 21 December 2024: rise 08:03, transit 11:58, set 15:53 UT', async () => {
    const engine = await getEngine();
    const times = await computeSkyTimes(engine, { year: 2024, month: 12, day: 21, place: GREENWICH });
    const sun = row(times.rows, 'sun');
    expect(Math.abs(utMinutes(sun.events.rise) - minutesOf('08:03'))).toBeLessThanOrEqual(1);
    expect(Math.abs(utMinutes(sun.events.culminate) - minutesOf('11:58'))).toBeLessThanOrEqual(1);
    expect(Math.abs(utMinutes(sun.events.set) - minutesOf('15:53'))).toBeLessThanOrEqual(1);
  });

  it('matches the USNO almanac for the topocentric Moon at Greenwich on 21 June 2024: set 02:24, rise 20:43 UT', async () => {
    const engine = await getEngine();
    const times = await computeSkyTimes(engine, { year: 2024, month: 6, day: 21, place: GREENWICH });
    const moon = row(times.rows, 'moon');
    expect(Math.abs(utMinutes(moon.events.set) - minutesOf('02:24'))).toBeLessThanOrEqual(1);
    expect(Math.abs(utMinutes(moon.events.rise) - minutesOf('20:43'))).toBeLessThanOrEqual(1);
  });

  it('reads local time on the place’s zone: Greenwich in June is on BST, one hour ahead of UT', async () => {
    const engine = await getEngine();
    const times = await computeSkyTimes(engine, { year: 2024, month: 6, day: 21, place: GREENWICH });
    expect(times.zone).toBe('Europe/London');
    const rise = row(times.rows, 'sun').events.rise;
    expect(rise.kind).toBe('time');
    if (rise.kind !== 'time') return;
    expect(rise.offsetMinutes).toBe(60);
    expect(minutesOf(rise.local.time) - minutesOf(rise.ut.time)).toBe(60);
    expect(rise.local.date).toBe('2024-06-21');
  });

  it('lists every event inside the place’s local day, which in Amsterdam in summer starts at 22:00 UT the day before', async () => {
    const engine = await getEngine();
    const times = await computeSkyTimes(engine, { year: 2024, month: 6, day: 21, place: AMSTERDAM });
    expect((times.dayEndJd - times.dayStartJd) * 24).toBeCloseTo(24, 6);
    for (const body of times.rows) {
      for (const event of Object.values(body.events)) {
        if (event.kind !== 'time') continue;
        expect(event.jd).toBeGreaterThanOrEqual(times.dayStartJd);
        expect(event.jd).toBeLessThan(times.dayEndJd);
        expect(event.local.date).toBe('2024-06-21');
      }
    }
  });

  it('gives one row per body of the chart body set, in chart-listing order', async () => {
    const engine = await getEngine();
    const times = await computeSkyTimes(engine, { year: 2024, month: 6, day: 21, place: GREENWICH });
    expect(times.rows.map((body) => body.bodyKey)).toEqual(BODIES.map((body) => body.key));
  });

  it('shows the midnight Sun at Longyearbyen on 21 June 2024 as circumpolar, as USNO has it, with both meridian transits', async () => {
    const engine = await getEngine();
    const times = await computeSkyTimes(engine, { year: 2024, month: 6, day: 21, place: LONGYEARBYEN });
    const sun = row(times.rows, 'sun');
    expect(sun.status).toBe('circumpolar');
    expect(sun.events.rise.kind).toBe('none');
    expect(sun.events.set.kind).toBe('none');
    expect(sun.events.culminate.kind).toBe('time');
    expect(sun.events.anticulminate.kind).toBe('time');
  });

  it('shows the polar-night Sun at Longyearbyen on 21 December 2024 as never rising, as USNO has it', async () => {
    const engine = await getEngine();
    const times = await computeSkyTimes(engine, { year: 2024, month: 12, day: 21, place: LONGYEARBYEN });
    const sun = row(times.rows, 'sun');
    expect(sun.status).toBe('never-rises');
    expect(sun.events.rise.kind).toBe('none');
    expect(sun.events.set.kind).toBe('none');
  });

  it('refuses a date outside the shipped ephemeris with the engine’s own message', async () => {
    const engine = await getEngine();
    await expect(computeSkyTimes(engine, { year: 2450, month: 1, day: 1, place: GREENWICH })).rejects.toThrow(
      /outside the shipped ephemeris range/,
    );
  });
});
