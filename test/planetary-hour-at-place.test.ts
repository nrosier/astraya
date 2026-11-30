/**
 * #2019: the planetary day and hour at a moment and place, on the real engine (no mocks). Sunrise and sunset are the
 * Sun's rise and set at the visible horizon; the weekday is the sunrise's local mean date at the place.
 */
import { describe, expect, it } from 'vitest';
import { weekdayAtPlace } from '../src/astrology/planetary-hours.js';
import { SE } from '../src/ephemeris/generated-constants.js';
import { planetaryHourAtPlace } from '../src/domain/planetary-hour.js';
import { getEngine } from './engine-harness.js';

const LONDON = { latitude: 51.5074, longitude: -0.1278, altitude: 0 };
const TOKYO = { latitude: 35.6762, longitude: 139.6503, altitude: 0 };
const TROMSO = { latitude: 69.6492, longitude: 18.9553, altitude: 0 };

describe('weekdayAtPlace (#2019)', () => {
  it('gives the weekday of the civil date at Greenwich: 1 January 2000 was a Saturday', async () => {
    const engine = await getEngine();
    expect(weekdayAtPlace(await engine.julianDayFromUtc(2000, 1, 1, 12, 0, 0), 0)).toBe(6);
  });

  it('uses the local date, not the UT date: 21:00 UT on Sunday is Monday morning in Tokyo', async () => {
    const engine = await getEngine();
    const jd = await engine.julianDayFromUtc(2024, 1, 7, 21, 0, 0); // Sunday 7 January 2024 in UT
    expect(weekdayAtPlace(jd, 0)).toBe(0);
    expect(weekdayAtPlace(jd, TOKYO.longitude)).toBe(1);
  });
});

describe('planetaryHourAtPlace (#2019)', () => {
  it('London, Wednesday 21 June 2000 at noon UT: a day hour of Mercury’s day, inside the sunrise-to-sunset span', async () => {
    const engine = await getEngine();
    const jd = await engine.julianDayFromUtc(2000, 6, 21, 12, 0, 0);
    const result = await planetaryHourAtPlace(engine, jd, LONDON);
    expect(result.kind).toBe('hour');
    if (result.kind !== 'hour') return;
    expect(result.hour.dayRuler).toBe('mercury');
    expect(result.hour.isDay).toBe(true);
    expect(result.sunrise).toBeLessThanOrEqual(jd);
    expect(jd).toBeLessThan(result.sunset);
    expect(result.hour.start).toBeLessThanOrEqual(jd);
    expect(jd).toBeLessThan(result.hour.end);
    // The day is about 16.6 hours long at midsummer in London, so a day hour is about 83 minutes.
    expect((result.hour.end - result.hour.start) * 24 * 60).toBeGreaterThan(80);
  });

  it('a moment just before sunrise belongs to the previous planetary day, in its last night hour', async () => {
    const engine = await getEngine();
    const noon = await engine.julianDayFromUtc(2000, 6, 21, 12, 0, 0);
    const today = await planetaryHourAtPlace(engine, noon, LONDON);
    if (today.kind !== 'hour') throw new Error('no sunrise in London in June');
    const result = await planetaryHourAtPlace(engine, today.sunrise - 1 / 1440, LONDON);
    expect(result.kind).toBe('hour');
    if (result.kind !== 'hour') return;
    expect(result.hour.dayRuler).toBe('mars'); // Tuesday 20 June 2000
    expect(result.hour.isDay).toBe(false);
    expect(result.hour.hourOfPart).toBe(12);
    // The night's twelfth hour is followed by the day's first, which belongs to Mercury on a Wednesday.
    expect(result.nextSunrise).toBeCloseTo(today.sunrise, 6);
  });

  it('Tokyo, a Monday morning: the day ruler is the Moon, though the sunrise falls on Sunday in UT', async () => {
    const engine = await getEngine();
    const jd = await engine.julianDayFromUtc(2024, 1, 8, 0, 0, 0); // 09:00 on Monday 8 January in Tokyo
    const result = await planetaryHourAtPlace(engine, jd, TOKYO);
    expect(result.kind).toBe('hour');
    if (result.kind !== 'hour') return;
    expect(weekdayAtPlace(result.sunrise, 0)).toBe(0); // the sunrise is on Sunday in UT
    expect(result.hour.dayRuler).toBe('moon');
  });

  it('Tromsø at midsummer, where the Sun does not set: no planetary hours, not a guessed one', async () => {
    const engine = await getEngine();
    const jd = await engine.julianDayFromUtc(2000, 6, 21, 12, 0, 0);
    expect(await planetaryHourAtPlace(engine, jd, TROMSO)).toEqual({ kind: 'no-sunrise' });
  });

  // #2086: the previous sunrise can be more than a day before the moment, so the search looks back two days.
  // Derivation (engine values, JD UT): the previous London sunrise is 2461305.740656 and the next is 2461306.741771.
  // The moment 2461306.7412137035 is 48 s before that next sunrise and 1.000558 d after the previous one, so the
  // previous sunrise is more than one day before the moment. The sunset after the previous sunrise is 2461306.249261.
  // The night runs from that sunset to the next sunrise (0.492510 d), so each night hour is 0.0410425 d. The moment is
  // 0.491953 d after the sunset, which is 11.986 hour lengths, so it falls in night hour index 11: the twelfth.
  // The previous sunrise is on Tuesday (weekdayAtPlace = 2), so the day ruler is Mars. Night hour number 12 + 11 = 23;
  // Chaldean index of Mars (2) + 23 = 25, mod 7 = 4, which is Venus. The expected ruler is Venus.
  it('London, a moment 48 s before sunrise after a rise-to-rise gap over 24 h: the twelfth night hour of the previous day (#2086)', async () => {
    const engine = await getEngine();
    const jd = 2461306.7412137035;
    const result = await planetaryHourAtPlace(engine, jd, LONDON);
    expect(result.kind).toBe('hour');
    if (result.kind !== 'hour') return;
    expect(jd - result.sunrise).toBeGreaterThan(1);
    expect(result.nextSunrise).toBeGreaterThan(jd);
    expect(result.hour.isDay).toBe(false);
    expect(result.hour.hourOfPart).toBe(12);
    expect(result.hour.dayRuler).toBe('mars');
    expect(result.hour.ruler).toBe('venus');
  });

  // #2086: a rise-to-rise interval under 24 h (the normal case) keeps the same result after the lookback change.
  // Derivation (engine values, JD UT, 16 to 17 June 2000, Friday): sunrise 2451711.654667977, next sunrise
  // 2451712.654662793, so the interval is 0.999994816 d = 23.9999 h. Sunset after the first is 2451712.347176062.
  // A moment one minute before the next sunrise lies in night hour index 11 (the twelfth). Friday's day ruler is Venus;
  // night hour number 23: Chaldean index of Venus (4) + 23 = 27, mod 7 = 6, which is the Moon.
  it('London, Friday 16 June 2000: a rise-to-rise interval under 24 h gives the twelfth night hour, ruled by the Moon (#2086)', async () => {
    const engine = await getEngine();
    const start = await engine.julianDayFromUtc(2000, 6, 16, 0, 0, 0);
    const sunrise = await engine.riseTransit(start, SE.SE_SUN, LONDON, 'rise', 'visual');
    expect(sunrise).toBeDefined();
    if (sunrise === undefined) return;
    const nextSunrise = await engine.riseTransit(sunrise + 0.5, SE.SE_SUN, LONDON, 'rise', 'visual');
    expect(nextSunrise).toBeDefined();
    if (nextSunrise === undefined) return;
    expect(nextSunrise - sunrise).toBeLessThan(1);
    const result = await planetaryHourAtPlace(engine, nextSunrise - 1 / 1440, LONDON);
    expect(result.kind).toBe('hour');
    if (result.kind !== 'hour') return;
    expect(result.sunrise).toBeCloseTo(sunrise, 6);
    expect(result.nextSunrise).toBeCloseTo(nextSunrise, 6);
    expect(result.hour.isDay).toBe(false);
    expect(result.hour.hourOfPart).toBe(12);
    expect(result.hour.dayRuler).toBe('venus');
    expect(result.hour.ruler).toBe('moon');
  });

  // #2086: a true polar place with no sunrise in the two-day window still returns the no-event result.
  // Derivation: Tromsø, 10 December 2000 is in polar night, and the engine returns no rise for the search from
  // jd - 2 (asserted below), so the result is no-sunrise, as in the midsummer case above.
  it('Tromsø in polar night, 10 December 2000: no sunrise in the two-day window, so no planetary hour (#2086)', async () => {
    const engine = await getEngine();
    const jd = await engine.julianDayFromUtc(2000, 12, 10, 12, 0, 0);
    expect(await engine.riseTransit(jd - 2, SE.SE_SUN, TROMSO, 'rise', 'visual')).toBeUndefined();
    expect(await planetaryHourAtPlace(engine, jd, TROMSO)).toEqual({ kind: 'no-sunrise' });
  });
});
