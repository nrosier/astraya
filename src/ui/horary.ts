/**
 * Pure logic for the horary screen (#406): turning the form's four text fields into the moment a
 * chart is cast for, and the defaults the form opens on. Kept apart from `HoraryView.tsx` so the
 * parsing — which decides what a typo does — is testable without a DOM.
 */
/**
 * @module ui/horary
 * @purpose Pure logic backing the horary screen (#406): parsing the question-form's text fields into the moment a chart is cast for, plus the form's opening defaults.
 * @conventions Kept apart from HoraryView.tsx so parsing edge cases (what a typo does) are testable without a DOM.
 * @exports HoraryFields, HoraryFieldError, ParsedHoraryFields, parseHoraryFields, nowFields, HORARY_HOUSE_SYSTEMS, horarySummaryFrom, buildHoraryRecord, saturnHouseOf, isHoraryQuestionSavable
 */
import { bodyById, bodyByKey } from '../astrology/bodies.js';
import { houseOf } from '../astrology/emphasis.js';
import type { ChartData } from '../domain/chart-compute.js';
import { practitionerInputFor, type HoraryJudgment } from '../domain/horary-judgment.js';
import { PERSON_TEXT_MAX_CHARACTERS } from '../domain/person.js';
import {
  HORARY_RECORD_VERSION,
  type HoraryJudgmentRecord,
  type HoraryJudgmentSummary,
} from '../store/horary-judgments.js';
import { resolveMoment } from '../time/resolve.js';
import type { BirthMomentInput } from '../time/types.js';
import { parseLatitude, parseLongitude } from './place-fields.js';

export interface HoraryFields {
  /** `YYYY-MM-DD`, as `<input type="date">` produces. */
  readonly date: string;
  /** `HH:MM`, as `<input type="time">` produces. */
  readonly time: string;
  readonly latitude: string;
  readonly longitude: string;
}

export type HoraryFieldError = 'date' | 'time' | 'latitude' | 'longitude';

export type ParsedHoraryFields =
  { readonly ok: true; readonly moment: BirthMomentInput } | { readonly ok: false; readonly field: HoraryFieldError };

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_PATTERN = /^(\d{2}):(\d{2})(?::(\d{2}))?$/;
/** True when `year-month-day` names a real calendar day (so 2024-02-30 is rejected, not rolled into March). */
function isRealDate(year: number, month: number, day: number): boolean {
  const probe = new Date(Date.UTC(year, month - 1, day));
  return probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day;
}

/**
 * The moment the question was asked, from the form's fields — as a local civil time at the place,
 * whose zone `resolveMoment` then finds from the coordinates. The first field that does not parse
 * is reported, so the form can point at it.
 */
export function parseHoraryFields(fields: HoraryFields): ParsedHoraryFields {
  const date = DATE_PATTERN.exec(fields.date.trim());
  const year = Number(date?.[1]);
  const month = Number(date?.[2]);
  const day = Number(date?.[3]);
  if (date === null || !isRealDate(year, month, day)) return { ok: false, field: 'date' };

  const time = TIME_PATTERN.exec(fields.time.trim());
  const hour = Number(time?.[1]);
  const minute = Number(time?.[2]);
  const second = Number(time?.[3] ?? 0);
  if (time === null || hour > 23 || minute > 59 || second > 59) return { ok: false, field: 'time' };

  const latitude = parseLatitude(fields.latitude);
  if (latitude === undefined) return { ok: false, field: 'latitude' };
  const longitude = parseLongitude(fields.longitude);
  if (longitude === undefined) return { ok: false, field: 'longitude' };

  return {
    ok: true,
    moment: { civil: { year, month, day, hour, minute, second }, coordinates: { latitude, longitude } },
  };
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** The form's opening date and time: now, in the browser's own local time. */
export function nowFields(now: Date = new Date()): Pick<HoraryFields, 'date' | 'time'> {
  return {
    date: `${String(now.getFullYear())}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`,
    time: `${pad2(now.getHours())}:${pad2(now.getMinutes())}`,
  };
}

/** The house systems offered, by Swiss Ephemeris code. Defined in `domain/horary` (#1960); re-exported for the screen. */
export { HORARY_HOUSE_SYSTEMS } from '../domain/horary.js';

/** A question can be saved once it holds something other than white space. */
export function isHoraryQuestionSavable(question: string): boolean {
  return question.trim() !== '';
}

/** The summary a saved judgment stores, taken from the judgment as shown: only the fields the record type declares. */
export function horarySummaryFrom(judgment: HoraryJudgment): HoraryJudgmentSummary {
  const { perfection } = judgment;
  const impedimentBodyKey =
    perfection.impedimentBody === undefined ? undefined : bodyById(perfection.impedimentBody)?.key;
  return {
    querent: { house: judgment.querent.house, rulerKey: judgment.querent.rulerKey },
    quesited: { house: judgment.quesited.house, rulerKey: judgment.quesited.rulerKey },
    perfection: {
      kind: perfection.kind,
      ...(perfection.thirdBodyKey === undefined ? {} : { thirdBodyKey: perfection.thirdBodyKey }),
      ...(impedimentBodyKey === undefined ? {} : { impedimentBodyKey }),
      ...(perfection.timeToPerfectDays === undefined ? {} : { timeToPerfectDays: perfection.timeToPerfectDays }),
      ...(perfection.fromEphemeris === true ? { fromEphemeris: true as const } : {}),
    },
    reception: { kind: judgment.reception.kind, sameDignityType: judgment.reception.sameDignityType },
    receptionAidsPerfection: judgment.receptionAidsPerfection,
    considerations: judgment.considerations.map((consideration) => ({
      key: consideration.key,
      applies: consideration.applies,
      softened: consideration.softened,
    })),
    radical: judgment.radical,
  };
}

/** The house Saturn falls in, or undefined when the chart has no Saturn position or no houses. */
export function saturnHouseOf(data: ChartData): number | undefined {
  const saturn = bodyByKey('saturn');
  const longitude = data.positions.find((position) => position.body === saturn?.id)?.longitude;
  if (longitude === undefined || data.houses.cusps.length < 2) return undefined;
  return houseOf(longitude, data.houses.cusps);
}

/**
 * The record a save writes: the moment as typed (never a resolved instant), the offset witness that
 * `resolveMoment` reports for it, the house system the chart was cast in, the judgment's summary and the
 * practitioner notes for it. A place label is kept only when it fits the person-text cap.
 */
export function buildHoraryRecord(input: {
  readonly moment: BirthMomentInput;
  readonly houseSystem: string;
  readonly judgment: HoraryJudgment;
  readonly saturnHouse: number | undefined;
  readonly placeLabel: string | undefined;
}): HoraryJudgmentRecord {
  const resolved = resolveMoment(input.moment);
  const label =
    input.placeLabel === undefined
      ? ''
      : Array.from(input.placeLabel).slice(0, PERSON_TEXT_MAX_CHARACTERS).join('').trim();
  return {
    version: HORARY_RECORD_VERSION,
    civil: input.moment.civil,
    coordinates: input.moment.coordinates,
    witness: { offsetMinutes: resolved.offsetMinutes, zone: resolved.zone, tzdbFingerprint: resolved.tzdbFingerprint },
    ...(label === '' ? {} : { placeLabel: label }),
    houseSystem: input.houseSystem,
    rulershipScheme: 'traditional',
    summary: horarySummaryFrom(input.judgment),
    practitionerInput: practitionerInputFor(input.judgment, input.saturnHouse),
  };
}
