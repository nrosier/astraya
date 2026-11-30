/** Slow transits to the natal Ascendant and Midheaven (#678), against the real ephemeris. */
import { describe, expect, it } from 'vitest';
import { bodyByKey } from '../src/astrology/bodies.js';
import { findExactTransitAspects } from '../src/astrology/transit-events.js';
import { angleTransits } from '../src/domain/angle-transits.js';
import { computeChartData, computeChartDataAtJd } from '../src/domain/chart-compute.js';
import { julianDayFor } from '../src/time/julian.js';
import { resolveMoment } from '../src/time/resolve.js';
import type { BodyPosition, Degrees } from '../src/ephemeris/types.js';
import type { BirthMomentInput } from '../src/time/types.js';
import { getEngine } from './engine-harness.js';

const NATAL: BirthMomentInput = {
  civil: { year: 1990, month: 6, day: 15, hour: 14, minute: 30, second: 0 },
  coordinates: { latitude: 38.7478, longitude: -85.0672 },
  offsetOverrideMinutes: -300,
};
const PLACE = { latitude: NATAL.coordinates.latitude, longitude: NATAL.coordinates.longitude, altitude: 0 };

describe('angleTransits (#678)', () => {
  it('lists Saturn on the natal Ascendant around its exact date, with orb, motion and every exact pass', async () => {
    const engine = await getEngine();
    const natal = await computeChartData(NATAL, engine);
    const natalJd = await julianDayFor(engine, resolveMoment(NATAL));
    const saturn = bodyByKey('saturn');
    if (saturn === undefined) throw new Error('fixture bug: no Saturn');
    // The first time Saturn conjoins this Ascendant after birth, found independently of angleTransits.
    const hits = await findExactTransitAspects(
      engine,
      [saturn.id],
      new Map([['asc', natal.houses.ascendant]]),
      natalJd,
      natalJd + 40 * 365.2425,
      { sampleStepDays: 5 },
    );
    const exact = hits.find((hit) => hit.aspect.key === 'conjunction');
    if (exact === undefined) throw new Error('fixture bug: Saturn never conjoins this Ascendant in 40 years');

    const nowJd = exact.jd + 10;
    const sky = await computeChartDataAtJd(nowJd, PLACE, engine);
    const contacts = await angleTransits(sky.positions, natal.houses, nowJd, engine);
    const onAscendant = contacts.find(
      (contact) => contact.transitingKey === 'saturn' && contact.aspectKey === 'conjunction' && contact.angle === 'asc',
    );
    if (onAscendant === undefined) throw new Error('expected Saturn conjunct the Ascendant');

    const saturnNow = sky.positions.find((position) => position.body === saturn.id);
    if (saturnNow === undefined) throw new Error('fixture bug: no Saturn position');
    const gap = Math.abs(((saturnNow.longitude - natal.houses.ascendant + 540) % 360) - 180);
    expect(onAscendant.orb).toBeCloseTo(gap, 6);
    expect(onAscendant.orb).toBeLessThan(3.5);
    // Ten days past exact, moving direct it separates, moving retrograde it applies again.
    expect(onAscendant.applying).toBe(saturnNow.longitudeSpeed < 0);
    expect(onAscendant.exactJds.some((jd) => Math.abs(jd - exact.jd) < 1e-3)).toBe(true);
    expect([...onAscendant.exactJds].sort((a, b) => a - b)).toEqual(onAscendant.exactJds);
  });

  it('lists only the yearly rule set’s bodies and aspects, within its 3.5° orb', async () => {
    const engine = await getEngine();
    const natal = await computeChartData(NATAL, engine);
    const natalJd = await julianDayFor(engine, resolveMoment(NATAL));
    const nowJd = natalJd + 30 * 365.2425;
    const sky = await computeChartDataAtJd(nowJd, PLACE, engine);
    const contacts = await angleTransits(sky.positions, natal.houses, nowJd, engine);
    for (const contact of contacts) {
      expect(['jupiter', 'saturn', 'uranus', 'neptune', 'pluto', 'chiron']).toContain(contact.transitingKey);
      expect(['conjunction', 'sextile', 'square', 'trine', 'opposition']).toContain(contact.aspectKey);
      expect(contact.orb).toBeLessThanOrEqual(3.5);
    }
  });
});

/** A synthetic Saturn placed `offset` degrees from the natal Ascendant (`offset` = target − position), moving at `speed`. */
function saturnAtOffset(ascendant: Degrees, offset: number, speed: number): BodyPosition {
  const saturn = bodyByKey('saturn');
  if (saturn === undefined) throw new Error('fixture bug: no Saturn');
  const longitude = (((ascendant - offset) % 360) + 360) % 360;
  return {
    body: saturn.id,
    longitude,
    latitude: 0,
    distance: 9,
    longitudeSpeed: speed,
    latitudeSpeed: 0,
    distanceSpeed: 0,
    retrograde: speed < 0,
  };
}

describe('angleTransits motion (#2087)', () => {
  it('reports an exact contact (delta 0) as motion exact and not applying', async () => {
    const engine = await getEngine();
    const natal = await computeChartData(NATAL, engine);
    const nowJd = (await julianDayFor(engine, resolveMoment(NATAL))) + 30 * 365.2425;
    const contacts = await angleTransits([saturnAtOffset(natal.houses.ascendant, 0, 0.5)], natal.houses, nowJd, engine);
    const onAscendant = contacts.find((contact) => contact.aspectKey === 'conjunction' && contact.angle === 'asc');
    if (onAscendant === undefined) throw new Error('expected a Saturn conjunction on the Ascendant');
    expect(onAscendant.orb).toBe(0);
    expect(onAscendant.motion).toBe('exact');
    expect(onAscendant.applying).toBe(false);
  });

  it('reports an indeterminate contact (zero speed, nonzero delta) as motion indeterminate and not applying', async () => {
    const engine = await getEngine();
    const natal = await computeChartData(NATAL, engine);
    const nowJd = (await julianDayFor(engine, resolveMoment(NATAL))) + 30 * 365.2425;
    const contacts = await angleTransits([saturnAtOffset(natal.houses.ascendant, 1, 0)], natal.houses, nowJd, engine);
    const onAscendant = contacts.find((contact) => contact.aspectKey === 'conjunction' && contact.angle === 'asc');
    if (onAscendant === undefined) throw new Error('expected a Saturn conjunction on the Ascendant');
    expect(onAscendant.motion).toBe('indeterminate');
    expect(onAscendant.applying).toBe(false);
  });

  it('keeps the applying and separating booleans and writes no motion key for ordinary contacts', async () => {
    const engine = await getEngine();
    const natal = await computeChartData(NATAL, engine);
    const nowJd = (await julianDayFor(engine, resolveMoment(NATAL))) + 30 * 365.2425;
    const applying = await angleTransits([saturnAtOffset(natal.houses.ascendant, 1, 0.1)], natal.houses, nowJd, engine);
    const separating = await angleTransits(
      [saturnAtOffset(natal.houses.ascendant, 1, -0.1)],
      natal.houses,
      nowJd,
      engine,
    );
    const applyingContact = applying.find((contact) => contact.aspectKey === 'conjunction' && contact.angle === 'asc');
    const separatingContact = separating.find(
      (contact) => contact.aspectKey === 'conjunction' && contact.angle === 'asc',
    );
    if (applyingContact === undefined || separatingContact === undefined) {
      throw new Error('expected a Saturn conjunction on the Ascendant');
    }
    expect(applyingContact.applying).toBe(true);
    expect(applyingContact).not.toHaveProperty('motion');
    expect(separatingContact.applying).toBe(false);
    expect(separatingContact).not.toHaveProperty('motion');
  });

  it('gives the same applying boolean as the old delta × speed > 0 test for every nonzero delta and speed in a grid', async () => {
    const engine = await getEngine();
    const natal = await computeChartData(NATAL, engine);
    const nowJd = (await julianDayFor(engine, resolveMoment(NATAL))) + 30 * 365.2425;
    for (const delta of [-3, -2, -1, -0.5, 0.5, 1, 2, 3]) {
      for (const speed of [-1.5, -0.5, -0.1, 0.1, 0.5, 1.5]) {
        const contacts = await angleTransits(
          [saturnAtOffset(natal.houses.ascendant, delta, speed)],
          natal.houses,
          nowJd,
          engine,
        );
        const contact = contacts.find(
          (candidate) => candidate.aspectKey === 'conjunction' && candidate.angle === 'asc',
        );
        if (contact === undefined) throw new Error(`expected a contact for delta ${delta}, speed ${speed}`);
        expect(contact.applying, `delta ${delta}, speed ${speed}`).toBe(delta * speed > 0);
        expect(contact).not.toHaveProperty('motion');
      }
    }
  });
});
