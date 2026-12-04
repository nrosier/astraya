/**
 * Computes the annual and monthly profection for a target moment (#168).
 *
 * Mirrors `solar-return.ts`/`secondary-progression.ts`'s shape: a natal Julian day, one
 * houses call for the natal Ascendant (profections rotate the Ascendant, so an unknown
 * birth time makes this meaningless the same way it does for houses generally — see
 * `chart-compute.ts`'s own doc comment), then pure arithmetic (`astrology/profections.ts`)
 * over the result. No position call at all: nothing here needs a body other than the angle.
 */
/**
 * @module profections
 * @purpose Computes the annual and monthly profection for a target moment (#168) — the whole-sign-house rotation of the natal Ascendant used in Hellenistic timing technique.
 * @conventions Mirrors `solar-return.ts`/`secondary-progression.ts`'s shape (natal Julian day, one houses call, then pure arithmetic over `astrology/profections.ts`); no position call at all, since nothing here needs a body other than the angle; `profectedHouse` counts whole-sign houses from the natal Ascendant's own sign as the 1st house.
 * @exports computeProfections, profectedHouse, ProfectionData, ProfectionOptions, ProfectedPeriod
 */
import { DEFAULT_RULERSHIP_CHOICE, rulersOf, type RulershipChoice } from '../astrology/rulership.js';
import { annualProfection, monthlyProfection } from '../astrology/profections.js';
import { ageInYears } from '../astrology/progressions.js';
import { signOf } from '../astrology/signs.js';
import { julianDayFor } from '../time/julian.js';
import { resolveMoment } from '../time/resolve.js';
import type {
  BodyId,
  Degrees,
  EphemerisProvider,
  GeoPosition,
  HouseSystem,
  JulianDayUT,
  PolarMc,
  Zodiac,
} from '../ephemeris/types.js';
import type { BirthMomentInput } from '../time/types.js';

/** Placidus, matching every other chart-computing module's default. */
const DEFAULT_HOUSE_SYSTEM: HouseSystem = 'P';

export interface ProfectionOptions {
  readonly houseSystem?: HouseSystem;
  readonly zodiac?: Zodiac;
  /** The MC convention in polar regions (#2012), as the natal chart uses it; `towardsEquator` when omitted (#2161). */
  readonly polarMc?: PolarMc;
  /**
   * Whose rulers name the lord (#426); modern by default like the rest of the app. The technique is
   * Hellenistic and predates the outer planets, so Traditional is the historically faithful choice;
   * under Both a sign has two lords.
   */
  readonly rulership?: RulershipChoice;
}

/**
 * The house a profected sign is, counted from the natal Ascendant's sign (whole-sign houses, which
 * is what a profection is): the Ascendant's own sign is the 1st house, the next sign the 2nd. A
 * profected year in the 7th house is a "7th-house year" — the key of the corpus's `profected-house`
 * entries (#427).
 */
export function profectedHouse(natalAscendant: Degrees, signIndex: number): number {
  const ascendantSign = Math.floor((((natalAscendant % 360) + 360) % 360) / 30);
  return ((((signIndex - ascendantSign) % 12) + 12) % 12) + 1;
}

export interface ProfectedPeriod {
  readonly signIndex: number;
  /** The profected house, 1–12 (see `profectedHouse`). */
  readonly house: number;
  readonly signName: string;
  readonly longitude: Degrees;
  /** The lord of the period (the traditional ruler first under Both). */
  readonly ruler: BodyId;
  /** The second lord, under Both and only in Scorpio, Aquarius and Pisces. */
  readonly coRuler?: BodyId;
}

export interface ProfectionData {
  readonly natalJd: JulianDayUT;
  readonly targetJd: JulianDayUT;
  readonly ascendant: Degrees;
  readonly age: number;
  /** The profected year's bounds: one birthday to the next, each at the local clock time of birth (#677). */
  readonly year: ProfectedPeriod & { readonly startJd: JulianDayUT; readonly endJd: JulianDayUT };
  /** The profected month: one of twelve equal parts of that year (#677). */
  readonly month: ProfectedPeriod & {
    readonly monthIndex: number;
    readonly startJd: JulianDayUT;
    readonly endJd: JulianDayUT;
  };
}

const isGregorianLeapYear = (year: number): boolean => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

/**
 * The birthday in `year` at the local clock time of birth, resolved through the same time-zone rules as the birth
 * itself, so a summer-time birthday lands on the right UT (#677). A 29 February birthday falls on 28 February in a
 * common year.
 */
async function birthdayJd(natal: BirthMomentInput, year: number, provider: EphemerisProvider): Promise<JulianDayUT> {
  const { civil } = natal;
  const day = civil.month === 2 && civil.day === 29 && !isGregorianLeapYear(year) ? 28 : civil.day;
  return julianDayFor(provider, resolveMoment({ ...natal, civil: { ...civil, year, day } }));
}

/** `provider` must already be initialized. `targetJd` may be before birth (`age` comes back negative, not an error). */
export async function computeProfections(
  natalMoment: BirthMomentInput,
  targetJd: JulianDayUT,
  provider: EphemerisProvider,
  options: ProfectionOptions = {},
): Promise<ProfectionData> {
  const resolved = resolveMoment(natalMoment);
  const natalJd = await julianDayFor(provider, resolved);
  const place: GeoPosition = { ...natalMoment.coordinates, altitude: 0 };
  const houseSystem = options.houseSystem ?? DEFAULT_HOUSE_SYSTEM;
  const rulership = options.rulership ?? DEFAULT_RULERSHIP_CHOICE;
  const lords = (sign: number): Pick<ProfectedPeriod, 'ruler' | 'coRuler'> => {
    const [ruler, coRuler] = rulersOf(sign, rulership);
    if (ruler === undefined) throw new RangeError(`sign index ${String(sign)} has no ruler`);
    return coRuler === undefined ? { ruler } : { ruler, coRuler };
  };

  const natalHouses = await provider.houses(natalJd, place, houseSystem, options.zodiac, options.polarMc);
  const age = ageInYears(natalJd, targetJd);
  // A profected year runs from one birthday to the next (#677), not in steps of a tropical year from birth.
  const birthYear = natalMoment.civil.year;
  let years = Math.floor(age);
  let yearStartJd = await birthdayJd(natalMoment, birthYear + years, provider);
  if (yearStartJd > targetJd) {
    years -= 1;
    yearStartJd = await birthdayJd(natalMoment, birthYear + years, provider);
  }
  let yearEndJd = await birthdayJd(natalMoment, birthYear + years + 1, provider);
  if (yearEndJd <= targetJd) {
    years += 1;
    yearStartJd = yearEndJd;
    yearEndJd = await birthdayJd(natalMoment, birthYear + years + 1, provider);
  }
  const monthLengthJd = (yearEndJd - yearStartJd) / 12;
  const monthIndex = Math.min(11, Math.max(0, Math.floor((targetJd - yearStartJd) / monthLengthJd)));
  const year = annualProfection(natalHouses.ascendant, years);
  const month = monthlyProfection(natalHouses.ascendant, years + (monthIndex + 0.5) / 12);

  return {
    natalJd,
    targetJd,
    ascendant: natalHouses.ascendant,
    age,
    year: {
      signIndex: year.signIndex,
      house: profectedHouse(natalHouses.ascendant, year.signIndex),
      signName: signOf(year.longitude).name,
      longitude: year.longitude,
      ...lords(year.signIndex),
      startJd: yearStartJd,
      endJd: yearEndJd,
    },
    month: {
      signIndex: month.signIndex,
      house: profectedHouse(natalHouses.ascendant, month.signIndex),
      signName: signOf(month.longitude).name,
      longitude: month.longitude,
      ...lords(month.signIndex),
      monthIndex: month.monthIndex,
      startJd: yearStartJd + monthIndex * monthLengthJd,
      endJd: yearStartJd + (monthIndex + 1) * monthLengthJd,
    },
  };
}
