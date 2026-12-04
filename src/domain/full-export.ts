/**
 * Everything a user can export, in one file (#export): every person on this device with the birth
 * record exactly as stored, and for each person who has a complete birth moment the natal chart's
 * data tables, so the file is useful on its own and not only as a backup.
 *
 * Deliberately a plain JSON document rather than a database dump: it states its `format` and
 * `version`, holds nothing the app cannot show on screen, and is the same whether the person is on
 * this device only or synced. People restorable from "Deleted" are not included — they are the
 * user's own decision to remove — and nothing from another user is, since a store holds only its
 * owner's data. Charts are computed here with this device's own effective calculation settings
 * (#541) — not a fixed "application defaults" claim, which would silently go stale the moment a
 * user customizes anything — and the file states exactly which settings those were.
 *
 * Pure apart from the ephemeris calls: the caller supplies the people, the provider, the settings
 * and the moment (`now`), so the document is reproducible and testable against the real engine.
 *
 * `FULL_EXPORT_VERSION` and the compatibility policy that governs it are documented in
 * `docs/domain/EXPORT_SCHEMA.md` (#561) — the published, versioned schema an external tool can rely on,
 * alongside a hand-authored `docs/schema/astraya-export.schema.json` reference. Bumped from 1 to
 * 2 here to catch up with two shape changes earlier this session (antiscia/declinations, then
 * midpointTree/allMidpoints) that landed without a version bump — a lapse against the very
 * policy this issue adds, corrected rather than carried forward silently. Birth records can also be
 * exchanged as AAF (#591, `aaf.ts` and `aaf-people.ts`), implemented from the AAF'97 specification;
 * see `docs/domain/AAF_INTERCHANGE.md` for the field mapping and what is not claimed.
 *
 * `ExportedPerson.relocationPlaces`/`customPoints` (#587) were added so a restore
 * (`full-export-importer.ts`) is not lossy: both are read internally for chart computation
 * already, but were never carried back out, so a round trip through this file used to silently
 * drop a person's saved places and formula points. Both additive — no version bump.
 *
 * #585 collapsed `ExtendedSettings`' eleven scattered point-visibility/`aspectsTo*` fields into
 * one `objectPolicies` field — no version bump here, deliberately: `full-export-importer.ts`'s
 * `validatePreferences` only checks `preferences.settings` is a record and never reads a
 * specific field from it (restore only needs it to round-trip for display, same as the
 * `relocationPlaces`/`customPoints` note above), so a restore of an old-shaped export is
 * unaffected either way. `calculation-snapshot.ts`'s own `CURRENT_SNAPSHOT_VERSION` is the one
 * that actually deep-parses `ExtendedSettings` and is the one that bumped for this.
 *
 * #806 bumped 2 to 3: each person now carries their own `calculationSettings` (the chart settings
 * their natal chart and harmonic charts below were computed with), because chart settings moved from
 * the device onto the person. `preferences.settings` remains the device default, used for people
 * without their own. The importer reads v2 and v3; a v2 person takes the file's `preferences.settings`
 * as their settings, which is exactly what their charts in that file were computed with.
 *
 * #806 bumped 3 to 4: each person now also carries their own `rulership`, and `preferences.rulership` changes
 * meaning from "what the charts below were computed with" to "the device default" (changing the meaning of an
 * existing value is breaking under the compatibility policy). The importer reads v2, v3 and v4; a v2 or v3 person
 * takes the file's `preferences.rulership`, which is exactly what their charts in that file were computed with.
 */
/**
 * @module full-export
 * @purpose Builds the whole-device export: every person's birth record plus (where possible) their computed natal and named Varga chart tables, as one JSON document or a people CSV.
 * @conventions Plain JSON with its own `format`/`version` fields rather than a database dump; charts are computed with the caller-supplied `ExtendedSettings`/`rulership` (#541), carried verbatim into `preferences` so the document states exactly what was in force; each named Varga chart includes its radix-to-result longitude provenance; one person's chart failure is caught and reported per-person rather than failing the whole export; deleted people are excluded; `FULL_EXPORT_VERSION`'s own compatibility policy lives in docs/domain/EXPORT_SCHEMA.md, not in this file; `full-export-importer.ts` is this file's restore counterpart.
 * @exports buildFullExport, recomputeExportedTables, peopleToCsv, fullExportFilename, peopleCsvFilename, peopleAafFilename, FullExport, ExportedPerson, ExportedChart, ExportedHarmonicChart, ExportedNoteRevision, ExportedConsultationNote, FULL_EXPORT_FORMAT, FULL_EXPORT_VERSION, SUPPORTED_IMPORT_VERSIONS
 */
import { VARGA_PRESETS } from '../astrology/harmonics.js';
import type { RulershipChoice } from '../astrology/rulership.js';
import {
  DEFAULT_EXTENDED_SETTINGS,
  toChartCalculationOptions,
  toPointVisibilityOptions,
  type ExtendedSettings,
} from '../chart/extended-settings.js';
import { housesAreDefined, computeChartData, type ChartData } from './chart-compute.js';
import { buildCalculationArtifact, type CalculationArtifact } from './calculation-artifact.js';
import {
  buildCalculationSnapshot,
  snapshotCalculationOptions,
  type CalculationSnapshot,
} from './calculation-snapshot.js';
import { computeHarmonic, harmonicPositionProvenance } from './harmonic.js';
import {
  allMidpointsRows,
  antisciaRows,
  aspectRows,
  angleRows,
  declinationContactRows,
  derivedPointRows,
  dignityRows,
  dispositorRows,
  houseCuspRows,
  midpointTreeRows,
  positionRows,
  type PointVisibilityOptions,
} from './chart-tables.js';
import { sortLifeEvents, type LifeEvent } from './life-events.js';
import type { BirthSourceKind, ChosenFixedStar, CustomPointDefinition, Person, RelocationPlace } from './person.js';
import type { FoldedNotes, NoteRevisionView } from '../store/notes.js';
import type { ExportedResearch } from './research-export.js';
import { buildHoraryExport, type ExportedHorary } from './horary-export.js';
import type { SavedHoraryJudgment } from '../store/horary-judgments.js';
import { buildTechniqueExport, type ExportedTechniques, type TechniqueSubject } from './technique-export.js';
import type { EphemerisProvider } from '../ephemeris/types.js';

export const FULL_EXPORT_FORMAT = 'astraya-export';
export const FULL_EXPORT_VERSION = 5;
/** Versions the importer still reads: v2 files have no per-person settings and v2/v3 files no per-person rulership, so those people take the file's preferences (#806). */
export const SUPPORTED_IMPORT_VERSIONS: readonly number[] = [2, 3, 4, 5];

export interface ExportedChart {
  readonly sect: ChartData['sect'];
  readonly positions: ReturnType<typeof positionRows>;
  /** Absent when the birth time is unknown or the house system has no solution at this latitude. */
  readonly houses?: {
    readonly cusps: ReturnType<typeof houseCuspRows>;
    readonly angles: ReturnType<typeof angleRows>;
    readonly derivedPoints: ReturnType<typeof derivedPointRows>;
  };
  readonly aspects: ReturnType<typeof aspectRows>;
  readonly dignities: ReturnType<typeof dignityRows>;
  readonly dispositors: ReturnType<typeof dispositorRows>;
  /** Antiscion/contra-antiscion contacts (#556) — empty when none fall within the default orb. */
  readonly antiscia: ReturnType<typeof antisciaRows>;
  /** Parallel/contraparallel declination contacts (#556) — empty when `ChartData.declinations` is unavailable or none fall within the default orb. */
  readonly declinations: ReturnType<typeof declinationContactRows>;
  /** 90°-dial midpoint-tree hits (#556) — only computed when `dial90Visible` is set, otherwise empty, matching the on-screen table's own gate. */
  readonly midpointTree: ReturnType<typeof midpointTreeRows>;
  /** Every body-pair midpoint, direct and indirect (#555) — only computed when `midpointsVisible` is set, otherwise empty, matching the on-screen table's own gate. */
  readonly allMidpoints: ReturnType<typeof allMidpointsRows>;
}

/** A named, reproducible harmonic/Varga derivation from this person’s radix chart (#557). */
export interface ExportedHarmonicChart {
  readonly key: string;
  readonly label: string;
  readonly harmonic: number;
  /** The preset's own convention note (#725), English like `label`: for D10 it says the odd/even sign restart is not applied. */
  readonly convention: string;
  readonly source: {
    readonly kind: 'radix';
    readonly transform: 'longitude-times-n-mod-360';
    readonly houses: 'whole-sign-from-harmonic-ascendant';
  };
  /** Per-body source and result longitudes, so a reader can verify the derivation. */
  readonly radixPositions: ReturnType<typeof harmonicPositionProvenance>;
  readonly chart: ExportedChart;
}

/**
 * One revision of a note (#919): its text, the revisions it was written on top of, and the HLC
 * it was written with. Every revision is exported, not only the head, so a restore can tell
 * which ones a store already holds and never writes a duplicate.
 */
export interface ExportedNoteRevision {
  readonly id: string;
  readonly text: string;
  readonly parents: readonly string[];
  readonly hlc: string;
}

/** A Consultation note (#919): its id, which is its first revision's id, and every revision of it. */
export interface ExportedConsultationNote {
  readonly id: string;
  readonly revisions: readonly ExportedNoteRevision[];
}

export interface ExportedPerson {
  readonly id: string;
  readonly displayName: string;
  readonly placeLabel: string;
  readonly timeAccuracy: Person['timeAccuracy'];
  /** Where the birth data came from (#1262, additive); absent when none was recorded. */
  readonly sourceKind?: BirthSourceKind;
  /** The note on that source (#1262, additive); absent when empty. */
  readonly sourceNote?: string;
  readonly notes: string;
  /** The birth record as stored: what a restore needs, and what a chart is computed from. */
  readonly birth?: NonNullable<Person['moment']>;
  /** Required fields the stored record lacks. */
  readonly missing: readonly string[];
  /** Named alternate places for a relocated chart (#559); absent if none are saved. Needed for a restore to be complete — see #587. */
  readonly relocationPlaces?: readonly RelocationPlace[];
  /** Dated life events (#1399, additive: the version stays 4), in date-then-time order; absent if the person has none. */
  readonly lifeEvents?: readonly LifeEvent[];
  /** Custom formula points (#566); absent if none are saved. Needed for a restore to be complete — see #587. */
  readonly customPoints?: readonly CustomPointDefinition[];
  /** The fixed stars this person chose from the catalogue (#860); absent if none are saved (the seven-star preset). */
  readonly fixedStars?: readonly ChosenFixedStar[];
  /** The chart settings this person's charts were computed with (#806, v3); absent in v2 files and for a person whose saved settings were unreadable. */
  readonly calculationSettings?: ExtendedSettings;
  /** The planetary rulers this person's charts were computed with (#806, v4); absent in v2 and v3 files and for a person whose saved settings were unreadable. */
  readonly rulership?: RulershipChoice;
  /**
   * The Birth Record note's revisions (#919, additive); absent when the person has none. `notes` is the head's
   * text, so an older reader still sees what was written.
   */
  readonly birthNote?: { readonly revisions: readonly ExportedNoteRevision[] };
  /** The person's Consultation notes, oldest first (#919, additive); absent when there are none. */
  readonly consultationNotes?: readonly ExportedConsultationNote[];
  readonly natalChart?: ExportedChart;
  /** Named Varga charts derived from the radix, absent when no usable houses are available. */
  readonly harmonicCharts?: readonly ExportedHarmonicChart[];
  /** Why no chart is included for a person who has a birth moment, if its calculation failed. */
  readonly chartError?: string;
  /**
   * The natal calculation's artifact (#582): its complete inputs, execution provenance and
   * SHA-256 fingerprints — what a later reader recomputes against to verify `natalChart` still
   * comes out the same. Absent where Web Crypto is unavailable (a non-secure context).
   */
  readonly calculation?: CalculationArtifact;
}

export interface FullExport {
  readonly format: typeof FULL_EXPORT_FORMAT;
  readonly version: typeof FULL_EXPORT_VERSION;
  readonly exportedAt: string;
  readonly app: { readonly version: string };
  /**
   * The device's own default calculation settings at export time (#541): what a person without their own
   * starts from. Since v4 (#806) `rulership` is likewise the device default; each person's own settings and
   * rulership, the ones their charts below were computed with, are on the person.
   */
  readonly preferences: {
    readonly settings: ExtendedSettings;
    readonly rulership: RulershipChoice;
    readonly symbolClass: string;
  };
  readonly note: string;
  readonly people: readonly ExportedPerson[];
  /**
   * Saved event-search queries, pins and their annotations (#1194, additive: the version stays 4). Absent when there
   * are none, so a file without them reads exactly as it always did.
   */
  readonly research?: ExportedResearch;
  /**
   * Saved horary judgments (#2090, additive: the version stays 5). Absent when there are none, so a file without them
   * reads exactly as it always did. Built by `buildHoraryExport`; its own record version travels with each judgment.
   */
  readonly horary?: ExportedHorary;
  /**
   * Replayable artifacts for returns, secondary progression, solar arc and saved horary judgments (#2132, additive: the
   * version stays 5). Written only when the caller asks for it and at least one artifact could be built, so a file
   * without it reads exactly as it always did. `checkExportedTechniques` recomputes each artifact and reports per technique.
   */
  readonly techniques?: ExportedTechniques;
}

/**
 * The disclosure for the station window and the motion score (#724), present only while either is on, so an export made
 * with both off reads exactly as it always did. The station window is an Astraya convention, not cited, and the mean
 * speeds and the scoring come from Avelar & Ribeiro (2010).
 */
function stationDisclosureOf(settings: ExtendedSettings): string {
  const parts: string[] = [];
  if (settings.stationWindow !== undefined) {
    parts.push(
      `the station window is an Astraya convention, not a cited rule: a planet is stationary when its speed, ignoring sign, is at most k × its mean daily speed, with k = ${String(settings.stationWindow.k)} (mean speeds: Avelar & Ribeiro, On the Heavenly Spheres (2010), pp. 59–60; a station: p. 61)`,
    );
  }
  if (settings.motionScore === true) {
    parts.push(
      'the motion score uses the direct, retrograde, fast and slow points of Avelar & Ribeiro (2010), p. 197, with the Sun and Moon scored for speed only',
    );
  }
  return parts.length === 0 ? '' : ` Also in force: ${parts.join('; ')}.`;
}

function noteFor(settings: ExtendedSettings, rulership: RulershipChoice): string {
  const customized = JSON.stringify(settings) !== JSON.stringify(DEFAULT_EXTENDED_SETTINGS);
  const basis = customized
    ? "this device's own current calculation settings, or a person's own where they have saved them (see calculationSettings on each person)"
    : 'the application defaults (Placidus houses, tropical zodiac, standard orbs)';
  return (
    `Charts are calculated with ${basis}, and the planetary rulers set to ${rulership} (the device default), or a person's own where they have saved them (see rulership on each person). ` +
    'The birth record is the source of truth; a chart can always be recalculated from it.' +
    stationDisclosureOf(settings)
  );
}

export function chartExport(
  data: ChartData,
  rulership: RulershipChoice,
  visibility: PointVisibilityOptions,
  withHouses: boolean,
): ExportedChart {
  return {
    sect: data.sect,
    positions: positionRows(data, visibility, withHouses),
    ...(withHouses
      ? {
          houses: {
            cusps: houseCuspRows(data),
            angles: angleRows(data, visibility),
            derivedPoints: derivedPointRows(data, visibility),
          },
        }
      : {}),
    aspects: aspectRows(data, visibility),
    // Always traditional (#545) — dignityRows no longer takes a rulership/display-choice parameter.
    dignities: dignityRows(data, visibility),
    dispositors: dispositorRows(data, visibility, rulership),
    antiscia: antisciaRows(data),
    declinations: declinationContactRows(data),
    midpointTree: visibility.dial90Visible === true ? midpointTreeRows(data, visibility.midpointTreeOrb) : [],
    allMidpoints: visibility.midpointsVisible === true ? allMidpointsRows(data) : [],
  };
}

export async function harmonicExports(
  moment: Person['moment'],
  provider: EphemerisProvider,
  options: ReturnType<typeof toChartCalculationOptions>,
  rulership: RulershipChoice,
  visibility: PointVisibilityOptions,
  customPoints: Person['customPoints'],
): Promise<readonly ExportedHarmonicChart[]> {
  if (moment === undefined) return [];
  return Promise.all(
    VARGA_PRESETS.map(async (preset) => {
      const data = await computeHarmonic(moment, preset.n, provider, {
        ...options,
        rulership,
        ...(customPoints === undefined ? {} : { customPoints }),
      });
      return {
        key: preset.key,
        label: preset.label,
        harmonic: preset.n,
        convention: preset.description,
        source: {
          kind: 'radix',
          transform: 'longitude-times-n-mod-360',
          houses: 'whole-sign-from-harmonic-ascendant',
        },
        radixPositions: harmonicPositionProvenance(data),
        chart: chartExport(data.harmonic, rulership, visibility, housesAreDefined(data.harmonic.houses)),
      };
    }),
  );
}

/**
 * The `natalChart` and `harmonicCharts` rows a person's recorded inputs produce now (#2132), built by the same
 * `chartExport` and `harmonicExports` the export itself uses, so the export check compares like with like.
 * `harmonicCharts` is absent exactly where the export omits it: no usable houses.
 */
export async function recomputeExportedTables(
  moment: NonNullable<Person['moment']>,
  snapshot: CalculationSnapshot,
  timeAccuracy: Person['timeAccuracy'],
  provider: EphemerisProvider,
): Promise<{ readonly natalChart: ExportedChart; readonly harmonicCharts?: readonly ExportedHarmonicChart[] }> {
  const options = snapshotCalculationOptions(snapshot);
  const visibility = toPointVisibilityOptions(snapshot.settings);
  const data = await computeChartData(moment, provider, options);
  const withHouses = timeAccuracy !== 'unknown' && housesAreDefined(data.houses);
  const harmonicCharts = withHouses
    ? await harmonicExports(
        moment,
        provider,
        { ...toChartCalculationOptions(snapshot.settings), rulership: snapshot.rulership },
        snapshot.rulership,
        visibility,
        snapshot.customPoints.length === 0 ? undefined : snapshot.customPoints,
      )
    : undefined;
  return {
    natalChart: chartExport(data, snapshot.rulership, visibility, withHouses),
    ...(harmonicCharts === undefined ? {} : { harmonicCharts }),
  };
}

/** The natal artifact, or `undefined` where it cannot be built (no Web Crypto) — never a reason to fail the export. */
async function natalArtifact(
  snapshot: CalculationSnapshot,
  moment: NonNullable<Person['moment']>,
  data: ChartData,
  params: { readonly provider: EphemerisProvider; readonly appVersion: string },
): Promise<CalculationArtifact | undefined> {
  try {
    return await buildCalculationArtifact(snapshot, moment, data, {
      astrayaVersion: params.appVersion,
      swephVersion: await params.provider.version(),
    });
  } catch {
    return undefined;
  }
}

const UNREADABLE_SETTINGS_ERROR =
  "This person's saved chart settings could not be read by this version of Astraya, so no chart was calculated.";

function exportedRevisions(revisions: readonly NoteRevisionView[]): ExportedNoteRevision[] {
  return revisions.map((revision) => ({
    id: revision.id,
    text: revision.content,
    parents: [...revision.parents],
    hlc: revision.hlc,
  }));
}

export async function buildFullExport(params: {
  readonly people: readonly Person[];
  readonly provider: EphemerisProvider;
  readonly appVersion: string;
  readonly settings: ExtendedSettings;
  readonly rulership: RulershipChoice;
  readonly symbolClass: string;
  readonly now: Date;
  /** The store's folded notes (#919). Omitted, the export carries no notes; every app caller passes `store.state`. */
  readonly notes?: FoldedNotes;
  /** The store's research block (#1194), from `buildResearchExport(store.state)`. Omitted, the export carries none. */
  readonly research?: ExportedResearch | undefined;
  /** The store's live horary judgments (#2090, `store.state.horaryJudgments`). Omitted, the export carries none. */
  readonly horaryJudgments?: ReadonlyMap<string, SavedHoraryJudgment> | undefined;
  /** Whether question text travels with the judgments (#2090 Q1/Q2): included by default; false holds it back and counts it. */
  readonly includeHoraryQuestions?: boolean | undefined;
  /** Store the calculation artifacts of returns, progression, solar arc and horary (#2132). Off when omitted, so the export is unchanged. */
  readonly includeTechniques?: boolean | undefined;
}): Promise<FullExport> {
  const people: ExportedPerson[] = [];
  const techniqueSubjects: TechniqueSubject[] = [];
  for (const person of params.people) {
    const birthNote = params.notes?.birthNotes.get(person.id);
    const consultationNotes = params.notes?.consultationNotes.get(person.id) ?? [];
    const base = {
      id: person.id,
      displayName: person.displayName,
      placeLabel: person.placeLabel,
      timeAccuracy: person.timeAccuracy,
      ...(person.sourceKind === undefined ? {} : { sourceKind: person.sourceKind }),
      ...(person.sourceNote ? { sourceNote: person.sourceNote } : {}),
      notes: person.notes,
      ...(birthNote === undefined ? {} : { birthNote: { revisions: exportedRevisions(birthNote.revisions) } }),
      ...(consultationNotes.length === 0
        ? {}
        : {
            consultationNotes: consultationNotes.map((note) => ({
              id: note.noteId,
              revisions: exportedRevisions(note.revisions),
            })),
          }),
      ...(person.moment === undefined ? {} : { birth: person.moment }),
      ...(person.relocationPlaces === undefined ? {} : { relocationPlaces: person.relocationPlaces }),
      ...(person.lifeEvents === undefined || person.lifeEvents.length === 0
        ? {}
        : { lifeEvents: sortLifeEvents(person.lifeEvents) }),
      ...(person.customPoints === undefined ? {} : { customPoints: person.customPoints }),
      ...(person.fixedStars === undefined ? {} : { fixedStars: person.fixedStars }),
      // A person with no register of their own is charted from the device default; writing the resolved
      // settings makes the export self-contained, so a restore elsewhere cannot change their chart (#806).
      ...(person.calculationSettingsUnreadable === true
        ? {}
        : {
            calculationSettings: person.calculationSettings ?? params.settings,
            rulership: person.rulership ?? params.rulership,
          }),
      missing: person.missing,
    };
    if (person.moment === undefined) {
      people.push(base);
      continue;
    }
    if (person.calculationSettingsUnreadable === true) {
      // Never chart a person from settings nobody chose: say so instead of falling back to the device's.
      people.push({ ...base, chartError: UNREADABLE_SETTINGS_ERROR });
      continue;
    }
    const settings = person.calculationSettings ?? params.settings;
    const rulership = person.rulership ?? params.rulership;
    const calcOptions = { ...toChartCalculationOptions(settings), rulership };
    const visibility = toPointVisibilityOptions(settings);
    try {
      const data = await computeChartData(person.moment, params.provider, {
        ...calcOptions,
        ...(person.customPoints === undefined ? {} : { customPoints: person.customPoints }),
        ...(person.fixedStars === undefined ? {} : { fixedStars: person.fixedStars }),
      });
      const withHouses = person.timeAccuracy !== 'unknown' && housesAreDefined(data.houses);
      const harmonicCharts = withHouses
        ? await harmonicExports(person.moment, params.provider, calcOptions, rulership, visibility, person.customPoints)
        : undefined;
      const calculation = await natalArtifact(
        buildCalculationSnapshot(settings, rulership, person.customPoints ?? [], person.fixedStars ?? []),
        person.moment,
        data,
        params,
      );
      techniqueSubjects.push({
        id: person.id,
        moment: person.moment,
        settings,
        rulership,
        customPoints: person.customPoints,
        fixedStars: person.fixedStars,
      });
      people.push({
        ...base,
        natalChart: chartExport(data, rulership, visibility, withHouses),
        ...(harmonicCharts === undefined ? {} : { harmonicCharts }),
        ...(calculation === undefined ? {} : { calculation }),
      });
    } catch (error) {
      // One person's chart failing must not cost the user everyone else's data.
      people.push({ ...base, chartError: error instanceof Error ? error.message : String(error) });
    }
  }
  const horary =
    params.horaryJudgments === undefined
      ? undefined
      : buildHoraryExport(params.horaryJudgments, { includeQuestions: params.includeHoraryQuestions ?? true });
  const techniques =
    params.includeTechniques === true
      ? await buildTechniqueExport({
          subjects: techniqueSubjects,
          horary,
          provider: params.provider,
          appVersion: params.appVersion,
          now: params.now,
        })
      : undefined;
  return {
    format: FULL_EXPORT_FORMAT,
    version: FULL_EXPORT_VERSION,
    exportedAt: params.now.toISOString(),
    app: { version: params.appVersion },
    preferences: { settings: params.settings, rulership: params.rulership, symbolClass: params.symbolClass },
    note: noteFor(params.settings, params.rulership),
    people,
    ...(params.research === undefined ? {} : { research: params.research }),
    ...(horary === undefined ? {} : { horary }),
    ...(techniques === undefined ? {} : { techniques }),
  };
}

function csvField(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** The people on this device as a spreadsheet: one row each, the birth record in plain columns. */
export function peopleToCsv(people: readonly Person[]): string {
  const header = [
    'name',
    'date',
    'time',
    'time accuracy',
    'place',
    'latitude',
    'longitude',
    'utc offset override (minutes)',
    'timezone override',
    'calendar',
    'notes',
  ];
  const pad = (n: number): string => String(n).padStart(2, '0');
  const rows = people.map((person) => {
    const moment = person.moment;
    const civil = moment?.civil;
    return [
      person.displayName,
      civil === undefined ? '' : `${String(civil.year).padStart(4, '0')}-${pad(civil.month)}-${pad(civil.day)}`,
      civil === undefined || person.timeAccuracy === 'unknown'
        ? ''
        : `${pad(civil.hour)}:${pad(civil.minute)}:${pad(civil.second)}`,
      person.timeAccuracy,
      person.placeLabel,
      moment === undefined ? '' : String(moment.coordinates.latitude),
      moment === undefined ? '' : String(moment.coordinates.longitude),
      moment?.offsetOverrideMinutes === undefined ? '' : String(moment.offsetOverrideMinutes),
      moment?.zoneOverride ?? '',
      moment?.calendar ?? '',
      person.notes,
    ].map(csvField);
  });
  return [header.map(csvField), ...rows].map((row) => row.join(',')).join('\n') + '\n';
}

const dateStamp = (now: Date): string => now.toISOString().slice(0, 10);

export function fullExportFilename(now: Date): string {
  return `astraya-export-${dateStamp(now)}.json`;
}

export function peopleCsvFilename(now: Date): string {
  return `astraya-people-${dateStamp(now)}.csv`;
}

/** The people list as AAF'97 birth records (#591). */
export function peopleAafFilename(now: Date): string {
  return `astraya-people-${dateStamp(now)}.aaf`;
}
