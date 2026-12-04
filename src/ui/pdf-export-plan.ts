/**
 * The PDF export builder's plan (#441): turns a `PdfSelection` (what the user ticked, with each
 * section's own options) into a `PdfPlan` — the ordered content of the document, built from the same
 * domain compute functions and the same table-column definitions the on-screen chart uses.
 *
 * Deliberately free of jsPDF/svg2pdf.js/jspdf-autotable — not just as a style preference, but because
 * svg2pdf.js's own build fails to load under Vitest/Node at all (its UMD entry point reaches for a
 * global `jsPDF` that only exists in a real browser's module graph), so importing it at this file's
 * top level would make every test importing anything from here fail before a single assertion runs.
 * `pdf-export-render.ts` holds that half and is covered by Playwright instead, which runs a real
 * browser. A table's cells are already plain strings by the time `buildPdfPlan` returns, converted
 * from each screen's own `TableColumn` definitions the same way a CSV download already does
 * (`TableColumn.render`, falling back to `String(valueOf(row))`), so no generic row type, and nothing
 * jsPDF-shaped, ever has to cross from this file into that one.
 */
/**
 * @module ui/pdf-export-plan
 * @purpose Builds the PDF export feature's (#441) ordered, declarative `PdfPlan` content tree from a user's `PdfSelection`, reusing the same domain compute functions and table-column definitions the on-screen chart/synastry/composite views use.
 * @conventions Deliberately free of jsPDF/svg2pdf.js/jspdf-autotable — svg2pdf.js's UMD entry fails to load under Vitest/Node, so any top-level import of it here would break every test importing this module; the rendering half using those libraries lives in pdf-export-render.ts instead, covered by Playwright. Table cells are reduced to plain strings with `cellText` (`render`, else `valueOf`), the same text Copy and the CSV download use (#664).
 * @exports PdfTablePlan, PdfChartSectionPlan, PdfTextSectionPlan, PdfFieldsSectionPlan, PdfSectionPlan, PdfPlan, PdfPlanContext, almutenNameList, almutenLeadText, sectionCalculationOptions, buildPdfPlan
 */
import { bodyById, bodyByKey } from '../astrology/bodies.js';
import { signIndex } from '../astrology/signs.js';
import { julianDayFor } from '../time/julian.js';
import { resolveMoment } from '../time/resolve.js';
import { splitSabianText } from '../interpretation/sabian-split.js';
import { groupParagraphsByBody } from '../interpretation/report-groups.js';
import { reportParagraphLabel } from './placement-label.js';
import { chartOverview } from '../domain/chart-overview.js';
import { chartOverviewRows } from './chart-overview-rows.js';
import { chartOverviewMessages } from './chart-overview.messages.js';
import { DEFAULT_RULERSHIP_CHOICE, type RulershipChoice } from '../astrology/rulership.js';
import {
  DEFAULT_EXTENDED_SETTINGS,
  toChartCalculationOptions,
  orbsOf,
  settingsForContext,
  toPointVisibilityOptions,
  toSignWedgeStyle,
  withOrbsOf,
  type ExtendedSettings,
} from '../chart/extended-settings.js';
import { interpretationExclusions } from '../chart/object-policy.js';
import type { BoundsScheme } from '../astrology/bounds.js';
import type { OrbContextSource, OrbLibrary } from '../astrology/orb-library.js';
import { PRIMARY_DIRECTIONS_EFFECTIVE_SNAPSHOT, calculationArtifactIdentity } from '../domain/calculation-artifact.js';
import {
  buildCalculationSnapshot,
  snapshotCalculationOptions,
  type CalculationSnapshot,
} from '../domain/calculation-snapshot.js';
import { buildChartArtifact } from './chart-artifact.js';
import {
  housesAreDefined,
  computeChartData,
  starLookups,
  type ChartCalculationOptions,
  type ChartData,
} from '../domain/chart-compute.js';
import { computeDraconic } from '../domain/draconic.js';
import { computeHeliocentric } from '../domain/heliocentric.js';
import { computeRelocatedChart } from '../domain/relocated-chart.js';
import { computeHarmonic } from '../domain/harmonic.js';
import { computeSolarReturnChart, computeLunarReturnChart } from '../domain/return-chart.js';
import { computeLunarPhaseReturnChart } from '../domain/lunar-phase-return.js';
import { computeRiseSetChart } from '../domain/rise-set-chart.js';
import { computeTrutineConception } from '../domain/trutine.js';
import {
  allMidpointsRows,
  almutenOfAscendant,
  angleRows,
  antisciaRows,
  chartWheelRing,
  crossAspectRows,
  declinationContactRows,
  derivedPointRows,
  dignityRows,
  dispositorRows,
  fixedStarRows,
  houseCuspRows,
  midpointTreeRows,
  positionRows,
  aspectRows,
  chartSheetInput,
  chartShapeOf,
  emphasisRows,
  type AspectRow,
  type PointVisibilityOptions,
} from '../domain/chart-tables.js';
import { emphasisColumns } from './ChartViewElements.js';
import { formatElongation } from './ChartViewPatterns.js';
import { formatSignedOrb } from '../chart/aspect-matrix.js';
import { lunarPhaseOf } from '../astrology/lunar-phase.js';
import { computeComposite } from '../domain/composite.js';
import { computeTransit } from '../domain/transit.js';
import { transitWheelInput } from '../domain/transit-wheel.js';
import { computePeriodicTransitForecast, type PeriodicTransitPeriods } from '../domain/periodic-transit.js';
import { computeSecondaryProgression } from '../domain/secondary-progression.js';
import { computeMinorProgression } from '../domain/minor-progression.js';
import { computeSolarArcDirections } from '../domain/solar-arc-directions.js';
import { computeProfections } from '../domain/profections.js';
import { computeAstrocartography } from '../domain/astrocartography.js';
import { findEclipses, eclipseContacts, type NatalPoint } from '../astrology/eclipses.js';
import {
  matchPdfPreset,
  type PdfAstrocartographySectionOptions,
  type PdfChartSectionOptions,
  type PdfChartTable,
  type PdfCompositeSectionOptions,
  type PdfEclipsesSectionOptions,
  type PdfForecastSectionOptions,
  type PdfProfectionsSectionOptions,
  type PdfProgressionsSectionOptions,
  type PdfSelection,
  type PdfPrimaryDirectionsSectionOptions,
  type PdfSolarArcSectionOptions,
  type PdfSynastrySectionOptions,
  type PdfTransitsSectionOptions,
} from '../domain/pdf-export-sections.js';
import { sortLifeEvents } from '../domain/life-events.js';
import type { Person } from '../domain/person.js';
import { computeSynastry, rankedSynastryAspects } from '../domain/synastry.js';
import { renderChartSheetSvg } from '../chart/chart-sheet.js';
import { renderAcgMapSvg, type AcgMapInput } from '../chart/acg-map.js';
import { acgMapLabels } from './acg-map-labels.js';
import { renderMultiWheelSvg, type CrossRingAspects, type WheelRingInput } from '../chart/multi-wheel.js';
import { standaloneSvg } from '../chart/standalone-svg.js';
import { resolveWheelDisplayOptions } from '../chart/wheel-options.js';
import type { EphemerisProvider } from '../ephemeris/types.js';
import type { CorpusEntry, Locale } from '../interpretation/schema.js';
import type { BirthMomentInput } from '../time/types.js';
import { assembleReport, type ReportParagraph } from '../interpretation/report.js';
import { resolvePlacementText } from '../interpretation/compose.js';
import { loadRuntimeCorpus, type UserCorpusLayer } from '../interpretation/corpus-client.js';
import { getSavedInterpretation, type SavedInterpretationDetail } from '../interpretation/tier2-client.js';
import { kindLabel } from './result-basis-label.js';
import { formatSavedTime } from './saved-time.js';
import {
  chartRulerKeysOf,
  filterTransits,
  rankTransits,
  transitPreset,
  type TransitRuleContext,
} from '../astrology/transit-importance.js';
import {
  allMidpointsColumns,
  angleColumns,
  antisciaColumns,
  aspectColumns,
  declinationColumns,
  derivedPointColumns,
  dignityColumns,
  dispositorColumns,
  houseCuspColumns,
  midpointTreeColumns,
  positionColumns,
} from './ChartView.js';
import {
  checkedStarsOf,
  fixedStarColumns,
  fixedStarsScopeNoteOf,
  hasStarSources,
  hermeticLotColumns,
  type HermeticLotTableRow,
} from './ChartViewPlacements.js';
import { hermeticLots } from '../domain/hermetic-lots.js';
import { degreeParts } from '../domain/degree-parts.js';
import { DEFAULT_FORTUNE_FORMULA, lotFormulaByKey, type FortuneFormula } from '../astrology/arabic-parts.js';
import type { chartViewMessages } from './ChartView.messages.js';
import type { pdfExportMessages } from './pdf-export.messages.js';
import { aspectDisplayName, bodyDisplayName, bodyShortName, signDisplayName } from './astro-names.messages.js';
import { formatCoordinate, formatOrb, utcDay } from './format.js';
import { relationshipSummaryParagraphs } from './relationship-summary-pdf-text.js';
import { aspectColumns as synastryAspectColumns } from './SynastryView.js';
import { synastryViewMessages } from './SynastryView.messages.js';
import { synastryText } from './synastry-text.js';
import { contactColumns as transitContactColumns } from './TransitView.js';
import { transitViewMessages } from './TransitView.messages.js';
import { EVERY_BODY_KEY } from './TransitFilterPanel.js';
import {
  contactColumns as forecastContactColumns,
  contactRows as forecastContactRows,
  exactEventColumns as forecastExactEventColumns,
  exactEventRows as forecastExactEventRows,
  formatUtc as forecastFormatUtc,
  localizedSignName as forecastLocalizedSignName,
  signHouseLabel as forecastSignHouseLabel,
  stationColumns as forecastStationColumns,
  stationRows as forecastStationRows,
} from './PeriodicTransitView.js';
import { periodicTransitViewMessages } from './PeriodicTransitView.messages.js';
import {
  positionRows as progressionsPositionRows,
  positionColumns as progressionsPositionColumns,
  contactColumns as progressionsContactColumns,
} from './ProgressionsView.js';
import { progressionsViewMessages } from './ProgressionsView.messages.js';
import {
  positionRows as solarArcPositionRows,
  positionColumns as solarArcPositionColumns,
  contactColumns as solarArcContactColumns,
  toContactRow as solarArcToContactRow,
} from './SolarArcView.js';
import { solarArcViewMessages } from './SolarArcView.messages.js';
import { buildCalculationBasisLine, withBasisItems, type BasisWords } from './calculation-basis.js';
import { calculationBasisMessages } from './calculation-basis.messages.js';
import { rulershipSettingMessages } from './RulershipSetting.messages.js';
import { extendedSettingsPanelMessages } from './ExtendedSettingsPanel.messages.js';
import { primaryDirectionsViewMessages } from './PrimaryDirectionsView.messages.js';
import { hitColumns, toHitRow } from './PrimaryDirectionsView.js';
import { primaryDirectionsBasisItems } from './timing-basis.js';
import { timingBasisMessages } from './timing-basis.messages.js';
import { timingTimelineViewMessages } from './TimingTimelineView.messages.js';
import {
  DEFAULT_MAX_AGE_YEARS,
  DEFAULT_PRIMARY_DIRECTION_ORB,
  PRIMARY_DIRECTION_PROMISSORS,
  PRIMARY_DIRECTION_SIGNIFICATORS,
  activeDirections,
  directedChartAt,
  generatePrimaryDirections,
} from '../domain/primary-directions.js';
import { ageInYears, progressedAnglesKeepRigidShift } from '../astrology/progressions.js';
import { toRow as profectionToRow, columns as profectionColumns } from './ProfectionsView.js';
import { profectionsViewMessages } from './ProfectionsView.messages.js';
import { eclipseRows, type EclipseRow } from './eclipses.js';
import { eclipsesViewMessages } from './EclipsesView.messages.js';
import { harmonicViewMessages } from './HarmonicView.messages.js';
import { cellText, columnAlign, type ColumnAlign, type TableColumn } from './table-sort.js';

/** A table reduced to plain strings — the same conversion a CSV download already does for every cell. */
export interface PdfTablePlan {
  readonly caption: string;
  readonly head: readonly string[];
  readonly body: readonly (readonly string[])[];
  /** Each column's alignment, as the screen decides it (`columnAlign`): numbers line up at the end (#655). */
  readonly align: readonly ColumnAlign[];
  /** The aspect column, if any, and each row's aspect key, so the PDF can tint the aspect's name by family (#655). */
  readonly aspects?: { readonly column: number; readonly keys: readonly (string | undefined)[] };
  /** A limit of what the table covers (#725), printed under it as the screen prints it under the same table. */
  readonly note?: string;
}

export interface PdfChartSectionPlan {
  readonly kind: 'chart';
  readonly heading: string;
  readonly svg?: { readonly markup: string; readonly width: number; readonly height: number };
  /** A line printed in bold above `hint` (#1646): the Almuten of the Ascendant name line. */
  readonly hintLead?: string;
  readonly hint?: string;
  /** The calculation's fingerprint line (#582) — the same one the chart screen prints — when one could be built. */
  readonly provenance?: string;
  readonly tables: readonly PdfTablePlan[];
}

/**
 * One paragraph of a text section. A plain string is ordinary text. A report paragraph about a placement is its
 * `label` (which placement it is, #654) and its `text`. A Sabian (degree-symbol) paragraph is an `image` and an
 * optional `insight` (#653), so the renderer can set the image apart from its reading.
 */
export type PdfParagraphPlan =
  | string
  | { readonly label: string; readonly text: string }
  | { readonly image: string; readonly insight: string | undefined; readonly insightLabel: string };

/**
 * A run of paragraphs about one body (#654): a sub-heading with the body's name, then its paragraphs, each with the
 * label that says which placement it is. A paragraph with no body stands alone with no sub-heading.
 */
export interface PdfParagraphGroupPlan {
  /** The body's name, already in the document's language; `undefined` for paragraphs with no sub-heading. */
  readonly body: string | undefined;
  readonly paragraphs: readonly PdfParagraphPlan[];
}

/** A text section's paragraphs with no body to group them under: one group, no sub-heading. */
function ungrouped(paragraphs: readonly PdfParagraphPlan[]): readonly PdfParagraphGroupPlan[] {
  return [{ body: undefined, paragraphs }];
}

/**
 * One report paragraph as the PDF draws it (#653, #654): a Sabian symbol as its image and reading, and any other
 * paragraph as text under the label that says which placement it is, when it has one.
 */
function paragraphPlanOf(
  p: ReportParagraph,
  locale: Locale,
  pt: typeof pdfExportMessages.en,
  underBodyHeading: boolean,
): PdfParagraphPlan {
  if (p.placement?.category === 'degree-symbol')
    return { ...splitSabianText(p.text), insightLabel: pt.keyInsightLabel };
  const label =
    p.placement === undefined ? undefined : reportParagraphLabel(p.placement, locale, p.longitude, underBodyHeading);
  return label === undefined ? p.text : { label, text: p.text };
}

export interface PdfTextSectionPlan {
  readonly kind: 'text';
  readonly heading: string;
  readonly groups: readonly PdfParagraphGroupPlan[];
}

export interface PdfFieldsSectionPlan {
  readonly kind: 'fields';
  readonly heading: string;
  readonly fields: readonly { readonly label: string; readonly value: string }[];
  /** The birth record's regional map (#711), drawn locally; the same width as the fields panel. */
  readonly map?: { readonly markup: string; readonly width: number; readonly height: number; readonly note: string };
  /** The person's life events (#1399), after the fields and the map; absent when the person has none. */
  readonly lifeEvents?: PdfTablePlan;
}

export type PdfSectionPlan = PdfChartSectionPlan | PdfTextSectionPlan | PdfFieldsSectionPlan;

export interface PdfPlan {
  readonly title: string;
  /** The cover page (#711): the name, the report's kind, and the Sun's sign index for the watermark when known. */
  readonly cover: { readonly name: string; readonly kind: string; readonly sunSign?: number };
  /** "Generated on …" for the cover's footer, and the contents page's heading, in the reader's language. */
  readonly coverGenerated: string;
  readonly contentsHeading: string;
  readonly personName: string;
  readonly generatedAt: Date;
  readonly sections: readonly PdfSectionPlan[];
  /** A section the user ticked that could not be built, named, so one failure does not take down the rest. */
  readonly errors: readonly string[];
}

export interface PdfPlanContext {
  readonly person: Person;
  readonly provider: EphemerisProvider;
  /**
   * The chart's confirmed Extended settings — what the Charts page is drawing with right now
   * (#582). A chart section uses them exactly where that page's own view does, so the PDF shows
   * the chart on screen rather than a default-settings chart under the same heading.
   */
  readonly settings: ExtendedSettings;
  readonly rulership: RulershipChoice;
  readonly locale: Locale;
  /** Reopens one stored interpretation by id (#759); defaults to `getSavedInterpretation`. Injectable for tests. */
  readonly savedInterpretation?: (id: string) => Promise<SavedInterpretationDetail>;
  /** Injectable for the same reason `corpus-client.ts`'s own `fetchImpl` is — testability without a real network. */
  readonly corpusFetch?: typeof fetch;
  /** The reader's own interpretation corrections for `locale` (#1338), laid over the corpus; absent means none. */
  readonly userCorpus?: UserCorpusLayer;
  /** Every stored person, so a synastry/composite section's own `partnerId` can be resolved; absent (or missing the id) if neither section is in the selection. */
  readonly people?: ReadonlyMap<string, Person>;
  /** The device's named orb profiles and each context's source (#590); absent means the card's orbs everywhere. */
  readonly orbLibrary?: OrbLibrary;
  readonly orbSources?: OrbContextSource;
}

function aspectKeyOf(row: unknown): string | undefined {
  if (typeof row !== 'object' || row === null || !('aspectKey' in row)) return undefined;
  return typeof row.aspectKey === 'string' ? row.aspectKey : undefined;
}

function tablePlanOf<T>(
  caption: string,
  columns: readonly TableColumn<T>[],
  rows: readonly T[],
  note?: string,
): PdfTablePlan {
  const aspectColumn = columns.findIndex((column) => column.key === 'aspect');
  return {
    caption,
    head: columns.map((column) => column.label),
    // The text the screen's Copy and CSV give (#664): `render` holds the formatted date or orb, `valueOf` only the sort key.
    body: rows.map((row) => columns.map((column) => cellText(column, row))),
    align: columns.map((column) => columnAlign(column, rows)),
    ...(aspectColumn === -1 ? {} : { aspects: { column: aspectColumn, keys: rows.map(aspectKeyOf) } }),
    ...(note === undefined ? {} : { note }),
  };
}

/** The Sun's sign index at birth, for the cover's watermark (#711); nothing without a birth record. */
async function sunSignOf(person: Person, provider: EphemerisProvider): Promise<{ readonly sunSign?: number }> {
  if (person.moment === undefined) return {};
  const sun = bodyByKey('sun');
  if (sun === undefined) return {};
  const jd = await julianDayFor(provider, resolveMoment(person.moment));
  const [position] = await provider.positions(jd, [sun.id]);
  return position === undefined ? {} : { sunSign: signIndex(position.longitude) };
}

function birthFieldsPlan(person: Person, locale: Locale, t: typeof pdfExportMessages.en): PdfFieldsSectionPlan {
  const moment = person.moment;
  const civil = moment?.civil;
  const pad = (n: number): string => String(n).padStart(2, '0');
  const fields: { readonly label: string; readonly value: string }[] = [];
  if (civil !== undefined) {
    fields.push({
      label: t.dateLabel,
      value: `${String(civil.year)}-${pad(civil.month)}-${pad(civil.day)} ${pad(civil.hour)}:${pad(civil.minute)}`,
    });
  }
  if (person.placeLabel !== '') fields.push({ label: t.placeLabel, value: person.placeLabel });
  if (moment !== undefined) {
    fields.push({
      label: t.coordinatesLabel,
      value: `${formatCoordinate(moment.coordinates.latitude, 'lat', locale)}, ${formatCoordinate(moment.coordinates.longitude, 'lon', locale)}`,
    });
  }
  fields.push({ label: t.timeAccuracyLabel, value: t.timeAccuracyValues[person.timeAccuracy] });
  return { kind: 'fields', heading: t.birthRecordLabel, fields };
}

/**
 * The life events table (#1399): date, time (blank when untimed) and label, in the order `sortLifeEvents` gives.
 * Dates and times print as stored: civil time at the birth place, so the person's offset override is not applied.
 * Nothing when the person has no events (or an unreadable register), so no empty table is printed.
 */
function lifeEventsTablePlan(person: Person, t: typeof pdfExportMessages.en): PdfTablePlan | undefined {
  const events = person.lifeEvents;
  if (events === undefined || events.length === 0) return undefined;
  const sorted = sortLifeEvents(events);
  return {
    caption: t.lifeEventsLabel,
    head: [t.dateLabel, t.lifeEventTimeLabel, t.lifeEventLabelLabel],
    body: sorted.map((event) => [event.date, event.time ?? '', event.label]),
    align: ['start', 'start', 'start'],
  };
}

/** The light palette the PDF prints in (`app.css` light theme), for the birth-place map. */
const MAP_COLORS = {
  sea: '#e6e3f1',
  land: '#f8f7fd',
  coast: '#5c5878',
  border: '#9e98b8',
  pin: '#3b49df',
};

/**
 * The birth record with its regional map (#711). The map data loads only here; the pin sits on the record's own
 * coordinates and carries no label, since the record beside it already names the place.
 */
async function birthRecordPlan(
  person: Person,
  locale: Locale,
  t: typeof pdfExportMessages.en,
): Promise<PdfFieldsSectionPlan> {
  const lifeEvents = lifeEventsTablePlan(person, t);
  const record = birthFieldsPlan(person, locale, t);
  const withEvents = (section: PdfFieldsSectionPlan): PdfFieldsSectionPlan =>
    lifeEvents === undefined ? section : { ...section, lifeEvents };
  const coordinates = person.moment?.coordinates;
  if (coordinates === undefined) return withEvents(record);
  const [{ birthMapSvg }, data] = await Promise.all([
    import('../chart/birth-map.js'),
    import('../chart/pdf-map-data.js'),
  ]);
  const map = birthMapSvg(
    coordinates.latitude,
    coordinates.longitude,
    { land: data.LAND_50M, borders: data.BORDERS_50M },
    { width: 680, height: 300 },
    MAP_COLORS,
  );
  return withEvents({ ...record, map: { ...map, note: t.mapSource } });
}

/** One aspect pair of the matrix view, as a table row (#915). */
interface MatrixPairRow {
  readonly a: string;
  readonly aspect: string;
  readonly b: string;
  readonly orb: number;
}

/**
 * The almuten names as the PDF prints them (#1646): joined with commas, or "no almuten". Tied almutens stay on the
 * one name line.
 */
export function almutenNameList(keys: readonly string[], t: typeof chartViewMessages.en, locale: Locale): string {
  return keys.length === 0 ? t.noAlmuten : keys.map((key) => bodyDisplayName(key, locale)).join(', ');
}

/**
 * The chart section's almuten name line (#1646): "Almuten of the Ascendant: Venus, Moon". The renderer prints it
 * in bold, above the regular hint that starts with the scope note (owner decision 2026-11-18).
 */
export function almutenLeadText(keys: readonly string[], t: typeof chartViewMessages.en, locale: Locale): string {
  return t.almutenOfAscendantSentence(almutenNameList(keys, t, locale));
}

/**
 * The Chart shape view as short text (#915): the shape and its handle, the lunar phase, the sect and the Almuten of the
 * Ascendant, in the same words the Patterns view uses. The shape diagram and the metric cards are not reproduced.
 */
function shapeSummaryOf(
  data: ChartData,
  housesRenderable: boolean,
  t: typeof chartViewMessages.en,
  locale: Locale,
  boundsScheme: BoundsScheme,
): string {
  const shape = chartShapeOf(data);
  const sun = bodyByKey('sun');
  const moon = bodyByKey('moon');
  const sunLongitude = data.positions.find((position) => position.body === sun?.id)?.longitude;
  const moonLongitude = data.positions.find((position) => position.body === moon?.id)?.longitude;
  const phase =
    sunLongitude === undefined || moonLongitude === undefined ? undefined : lunarPhaseOf(moonLongitude, sunLongitude);
  const almuten = almutenOfAscendant(data, boundsScheme);
  const parts: string[] = [
    shape === undefined
      ? t.shapeCannotBeWorkedOut
      : t.chartShapeSentence(
          t.jonesShapeLabels[shape.shape],
          shape.handle === undefined ? undefined : bodyDisplayName(bodyById(shape.handle)?.key ?? '', locale),
        ),
  ];
  if (phase !== undefined) {
    parts.push(
      `${t.lunarPhaseKeyLabel}: ${t.lunarPhaseValue(
        t.lunarPhaseLabels[phase.phase],
        formatElongation(phase.elongation),
        phase.waxing,
        Math.round(phase.illumination * 100),
      )}`,
    );
  }
  if (housesRenderable) parts.push(`${t.sectKeyLabel}: ${data.sect === 'day' ? t.dayChart : t.nightChart}`);
  if (almuten !== undefined) {
    parts.push(`${t.almutenKeyLabel}: ${almutenNameList(almuten.almutens, t, locale)}`);
  }
  return parts.join(' ');
}

/**
 * One chart's tables, drawn exactly as the Charts page draws them (#719): `visibility` is the
 * chart's object policy, so an object hidden on screen is absent from every PDF table too — the
 * PDF mirrors the screen rather than showing a fuller set under the same heading. The same
 * gates apply as on screen: the 90°-dial tree and the all-midpoints list only when switched on.
 */
function tablesOf(
  data: ChartData,
  table: PdfChartTable,
  housesRenderable: boolean,
  t: typeof chartViewMessages.en,
  locale: Locale,
  rulership: RulershipChoice,
  visibility: PointVisibilityOptions,
  boundsScheme: BoundsScheme,
  fortuneFormula: FortuneFormula,
): readonly PdfTablePlan[] {
  if ((table === 'houses' || table === 'derived') && !housesRenderable) return [];
  switch (table) {
    case 'positions':
      return [
        // The station window's own disclosure (#724) travels with the table it marks, as on screen.
        tablePlanOf(
          t.positionsCaption,
          positionColumns(t, locale, 'drawn'),
          positionRows(data, visibility, true),
          data.stationStates === undefined ? undefined : t.stationWindowNote,
        ),
      ];
    case 'houses':
      return [
        tablePlanOf(t.housesCaption, houseCuspColumns(t, locale), houseCuspRows(data)),
        tablePlanOf(t.anglesCaption, angleColumns(t, locale), angleRows(data, visibility)),
      ];
    case 'aspects': {
      const antiscion = antisciaRows(data);
      const declinations = declinationContactRows(data);
      const stars = fixedStarRows(data, visibility);
      const midpointTreeHits =
        visibility.dial90Visible === true ? midpointTreeRows(data, visibility.midpointTreeOrb) : [];
      return [
        tablePlanOf(t.aspectsCaption, aspectColumns(t, locale), aspectRows(data, visibility)),
        ...(antiscion.length === 0 ? [] : [tablePlanOf(t.antisciaCaption, antisciaColumns(t, locale), antiscion)]),
        ...(declinations.length === 0
          ? []
          : [tablePlanOf(t.declinationsCaption, declinationColumns(t, locale), declinations)]),
        // Kept under the PDF's aspects section so the PDF output stays byte-identical (#815 moved only the screen table).
        ...(stars.length === 0
          ? []
          : [
              tablePlanOf(
                t.fixedStarsCaption,
                fixedStarColumns(t, locale, hasStarSources(stars)),
                stars,
                fixedStarsScopeNoteOf(t, checkedStarsOf(data)),
              ),
            ]),
        ...(midpointTreeHits.length === 0
          ? []
          : [tablePlanOf(t.midpointTreeCaption, midpointTreeColumns(t, locale), midpointTreeHits)]),
      ];
    }
    case 'dignities':
      return [
        // Always traditional (#545) — dignityRows no longer takes a rulership/display-choice parameter.
        tablePlanOf(t.dignitiesCaption, dignityColumns(t, locale), dignityRows(data, visibility, boundsScheme)),
        tablePlanOf(t.dispositorsCaption, dispositorColumns(t, locale), dispositorRows(data, visibility, rulership)),
      ];
    case 'derived': {
      const allMidpoints = visibility.midpointsVisible === true ? allMidpointsRows(data) : [];
      // The Hermetic lots card (#1797) sits after the Derived points on screen; the same rows, columns and source line.
      const hermeticRows: readonly HermeticLotTableRow[] = hermeticLots(data).map((row) => ({
        ...row,
        label: t.hermeticLotNames[row.key],
        ...degreeParts(row.longitude),
      }));
      return [
        tablePlanOf(
          t.derivedPointsCaption,
          derivedPointColumns(t, locale, undefined, fortuneFormula),
          derivedPointRows(data, visibility),
        ),
        ...(hermeticRows.length === 0
          ? []
          : [
              tablePlanOf(
                t.hermeticLotsCaption,
                hermeticLotColumns(t, locale, data.sect),
                hermeticRows,
                lotFormulaByKey('lot-of-eros')?.authority ?? '',
              ),
            ]),
        ...(allMidpoints.length === 0
          ? []
          : [tablePlanOf(t.allMidpointsCaption, allMidpointsColumns(t, locale), allMidpoints)]),
      ];
    }
    // The Placements view's own fixed-star table (#915); the aspects key keeps the same table inside its output.
    case 'fixed-stars': {
      const stars = fixedStarRows(data, visibility);
      return stars.length === 0
        ? []
        : [
            tablePlanOf(
              t.fixedStarsCaption,
              fixedStarColumns(t, locale, hasStarSources(stars)),
              stars,
              fixedStarsScopeNoteOf(t, checkedStarsOf(data)),
            ),
          ];
    }
    // The Elements view's emphasis balance, as its table (#915). The balance grid itself is not reproduced in the PDF.
    case 'elements':
      return [tablePlanOf(t.emphasisCaption, emphasisColumns(t, locale), emphasisRows(data, visibility))];
    // The Aspect matrix view as a table of its aspect pairs (#915); the grid itself is not reproduced in the PDF.
    case 'matrix': {
      const pairs = chartSheetInput(data, [], '', visibility, (bodyKey) => bodyShortName(bodyKey, locale)).matrix
        .aspects;
      const columns: readonly TableColumn<MatrixPairRow>[] = [
        { key: 'a', label: t.matrixNameLabel, valueOf: (row) => row.a },
        { key: 'aspect', label: t.aspectsCaption, valueOf: (row) => row.aspect },
        { key: 'b', label: t.matrixNameLabel, valueOf: (row) => row.b },
        { key: 'orb', label: t.orbLabel, valueOf: (row) => row.orb, render: (row) => formatSignedOrb(row.orb) },
      ];
      const rows: readonly MatrixPairRow[] = pairs.map((pair) => ({
        a: bodyShortName(pair.aKey, locale),
        b: bodyShortName(pair.bKey, locale),
        aspect: aspectDisplayName(pair.aspectKey, locale),
        orb: pair.signedOrb,
      }));
      return [tablePlanOf(t.matrixLabel, columns, rows)];
    }
    // The chart shape is a text summary on the section (see `shapeSummaryOf`), not a table (#915).
    case 'shape':
      return [];
  }
}

function chartTypeLabel(type: PdfChartSectionOptions['type'], t: typeof pdfExportMessages.en): string {
  return t.chartTypeLabels[type];
}

/**
 * The calculation options a chart section's own type uses — mirroring each Charts-page view
 * exactly (#582), since the PDF must show the chart that page shows:
 * - natal: the Extended settings, the rulers and the person's custom points (`ChartView`)
 * - solar/lunar return: the Extended settings and the rulers (`ReturnView`)
 * - draconic/harmonic/relocated: the orbs from the Extended settings (#590) and the custom points.
 *   These views transform the natal positions, so the house system and zodiac don't come from the
 *   settings, but their aspects use the same orbs as every other chart.
 */
export function sectionCalculationOptions(
  type: PdfChartSectionOptions['type'],
  person: Person,
  settings: ExtendedSettings,
  rulership: RulershipChoice,
): ChartCalculationOptions {
  const customPoints = person.customPoints === undefined ? {} : { customPoints: person.customPoints };
  // The chosen fixed stars (#803) belong to the natal chart, as on the chart screen, so the PDF checks the same ones.
  const fixedStars = person.fixedStars === undefined ? {} : { fixedStars: person.fixedStars };
  switch (type) {
    case 'natal':
      return { ...toChartCalculationOptions(settings), rulership, ...customPoints, ...fixedStars };
    case 'solar-return':
    case 'lunar-return':
    case 'lunar-phase-return':
    case 'rise-set':
    case 'trutine':
      return { ...toChartCalculationOptions(settings), rulership };
    case 'draconic':
    case 'harmonic':
    case 'relocated':
      return { rulership, ...orbsOf(settings), ...customPoints };
    case 'heliocentric':
      return { rulership, ...orbsOf(settings) };
  }
}

/**
 * The Part of Fortune formula a chart section's table column names (#1794). Only natal and returns are calculated
 * with the chart's setting (`toChartCalculationOptions`); draconic, harmonic, relocated and heliocentric use the orbs
 * alone, so their Fortune is the default and the column must name it. The formula passed to `tablesOf` has to match
 * the one the section was calculated with, or the column names a formula the value does not use.
 */
function derivedFormulaOfSection(type: PdfChartSectionOptions['type'], settings: ExtendedSettings): FortuneFormula {
  switch (type) {
    case 'natal':
    case 'solar-return':
    case 'lunar-return':
    case 'lunar-phase-return':
    case 'rise-set':
    case 'trutine':
      return settings.fortuneFormula ?? DEFAULT_FORTUNE_FORMULA;
    case 'draconic':
    case 'harmonic':
    case 'relocated':
    case 'heliocentric':
      return DEFAULT_FORTUNE_FORMULA;
  }
}

/** Computes the one `ChartData` a chart section's own options name — the same compute functions the Charts page uses. */
async function computeSectionChartData(
  options: PdfChartSectionOptions,
  person: Person,
  provider: EphemerisProvider,
  settings: ExtendedSettings,
  rulership: RulershipChoice,
): Promise<ChartData> {
  if (person.moment === undefined) throw new Error('this person has no complete birth record');
  const calcOptions = sectionCalculationOptions(options.type, person, settings, rulership);
  const place = options.place === undefined ? undefined : { ...options.place, altitude: 0 };
  switch (options.type) {
    case 'natal':
      return computeChartData(person.moment, provider, calcOptions);
    case 'draconic':
      return (await computeDraconic(person.moment, provider, calcOptions)).draconic;
    case 'harmonic':
      return (await computeHarmonic(person.moment, options.harmonicN ?? 5, provider, calcOptions)).harmonic;
    case 'solar-return': {
      const result = await computeSolarReturnChart(
        person.moment,
        options.returnYear ?? new Date().getFullYear(),
        provider,
        { ...calcOptions, ...(place === undefined ? {} : { place }) },
      );
      return result.chart;
    }
    case 'lunar-return': {
      const fromDate = options.returnFromDate ?? utcDay();
      const [y, m, d] = fromDate.split('-').map(Number);
      const fromJd = await provider.julianDay(y ?? 2000, m ?? 1, d ?? 1, 0);
      const result = await computeLunarReturnChart(person.moment, fromJd, provider, {
        ...calcOptions,
        ...(place === undefined ? {} : { place }),
      });
      return result.chart;
    }
    case 'lunar-phase-return': {
      // Not selectable from PdfExportBuilder's own UI either (PDF_CHART_TYPES omits it, #1407); here so the switch stays
      // exhaustive over the full ChartType union. It is the return after the date, at the chosen place or the birthplace.
      const fromDate = options.returnFromDate ?? utcDay();
      const [y, m, d] = fromDate.split('-').map(Number);
      const searchJd = await provider.julianDay(y ?? 2000, m ?? 1, d ?? 1, 0);
      const result = await computeLunarPhaseReturnChart(person.moment, searchJd, provider, {
        ...calcOptions,
        ...(place === undefined ? {} : { place }),
      });
      return result.chart;
    }
    case 'rise-set': {
      // Not selectable from PdfExportBuilder's own UI either (PDF_CHART_TYPES omits it, #1407); here so the switch stays
      // exhaustive over the full ChartType union. It is the next Sun rise (True horizon) after the date, at the birthplace.
      const fromDate = options.returnFromDate ?? utcDay();
      const [y, m, d] = fromDate.split('-').map(Number);
      const searchJd = await provider.julianDay(y ?? 2000, m ?? 1, d ?? 1, 0);
      const sun = bodyByKey('sun');
      if (sun === undefined) throw new Error('the Sun is not a known body');
      const result = await computeRiseSetChart(person.moment, sun.id, 'rise', 'true', provider, {
        ...calcOptions,
        searchJd,
      });
      if (result.chart === undefined) throw new Error('the Sun does not rise at the birthplace on that date');
      return result.chart;
    }
    case 'trutine':
      // Not selectable from PdfExportBuilder's own UI either (PDF_CHART_TYPES omits it, #1407); here so the switch stays
      // exhaustive over the full ChartType union. Throws for a Gregorian birth, as the domain does.
      return (await computeTrutineConception(person.moment, provider, calcOptions)).chart;
    case 'relocated': {
      // Not currently selectable from PdfExportBuilder's own UI (PDF_CHART_TYPES omits it) — this
      // case exists only so the switch stays exhaustive over the full ChartType union (#559).
      // `place` falls back to the birthplace, matching solar/lunar return's own convention above.
      const relocationPlace = place ?? { ...person.moment.coordinates, altitude: 0 };
      const result = await computeRelocatedChart(person.moment, relocationPlace, provider, calcOptions);
      return result.relocated;
    }
    case 'heliocentric':
      // Not selectable from PdfExportBuilder's own UI either (PDF_CHART_TYPES omits it, #1407); here so the switch
      // stays exhaustive over the full ChartType union, as `relocated` is.
      return (await computeHeliocentric(person.moment, provider, calcOptions)).heliocentric;
  }
}

async function buildChartSectionPlan(
  options: PdfChartSectionOptions,
  context: PdfPlanContext,
  t: typeof chartViewMessages.en,
  pt: typeof pdfExportMessages.en,
): Promise<PdfChartSectionPlan> {
  const { person, provider, settings, rulership, locale } = context;
  const data = await computeSectionChartData(options, person, provider, settings, rulership);
  const label = chartTypeLabel(options.type, pt);
  // Only the natal chart prints a fingerprint on screen (#564, #582), so only it carries one here.
  const artifact =
    options.type === 'natal' && person.moment !== undefined
      ? await buildChartArtifact(
          buildCalculationSnapshot(settings, rulership, person.customPoints ?? [], person.fixedStars ?? []),
          person.moment,
          data,
          provider,
        )
      : undefined;
  const provenance =
    artifact === undefined ? undefined : pt.calculationFingerprint(calculationArtifactIdentity(artifact));
  const heading = `${label}${person.displayName === '' ? '' : ` — ${person.displayName}`}`;
  const housesRenderable = housesAreDefined(data.houses);

  // The chart's own object policy (#719), as the Charts page applies it to the wheel and every table.
  const visibility = toPointVisibilityOptions(settings);
  let svg: PdfChartSectionPlan['svg'];
  if (options.wheel && housesRenderable) {
    const sheet = renderChartSheetSvg(
      chartSheetInput(data, [heading], label, visibility, (bodyKey) => bodyShortName(bodyKey, locale)),
      { ...resolveWheelDisplayOptions({}), signWedgeStyle: toSignWedgeStyle(settings) },
    );
    svg = { markup: standaloneSvg(sheet.markup), width: sheet.width, height: sheet.height };
  }

  // Always traditional (#545) — almutenOfAscendant no longer takes a rulership/display-choice parameter.
  const almuten = almutenOfAscendant(data, settings.boundsScheme);
  // The name line is the section's bold lead (#1646); its scope note starts the regular hint below it.
  const hintLead = almuten === undefined ? undefined : almutenLeadText(almuten.almutens, t, locale);
  const almutenHint = almuten === undefined ? undefined : t.almutenScopeNote;
  // The D10 convention caveat (#725), in the document's language, as the Harmonic screen shows it for the same chart.
  const d10Hint =
    options.type === 'harmonic' && (options.harmonicN ?? 5) === 10 ? harmonicViewMessages[locale].d10Note : undefined;
  // The Chart shape view (#915) is a text summary: it prints with the section's own hint, where the renderer already draws it.
  const shapeHint = options.tables.includes('shape')
    ? shapeSummaryOf(data, housesRenderable, t, locale, settings.boundsScheme)
    : undefined;
  const hints = [almutenHint, d10Hint, shapeHint].filter((part): part is string => part !== undefined);
  const hint = hints.length === 0 ? undefined : hints.join(' ');

  const fortuneFormula = derivedFormulaOfSection(options.type, settings);
  const tables = options.tables.flatMap((table) =>
    tablesOf(data, table, housesRenderable, t, locale, rulership, visibility, settings.boundsScheme, fortuneFormula),
  );

  return {
    kind: 'chart',
    heading,
    ...(svg === undefined ? {} : { svg }),
    ...(hintLead === undefined ? {} : { hintLead }),
    ...(hint === undefined ? {} : { hint }),
    ...(provenance === undefined ? {} : { provenance }),
    tables,
  };
}

const bodyKeyOf = (id: number): string => bodyById(id)?.key ?? String(id);

/** The second person a synastry/composite section names, resolved against every stored person (#441). */
function resolvePartner(partnerId: string, context: PdfPlanContext): Person & { readonly moment: BirthMomentInput } {
  const partner = context.people?.get(partnerId);
  if (partner === undefined) throw new Error('the chosen partner could not be found');
  if (partner.moment === undefined || partner.timeAccuracy === 'unknown') {
    throw new Error('the chosen partner has no complete, known-time birth record');
  }
  return { ...partner, moment: partner.moment };
}

async function buildSynastrySectionPlan(
  options: PdfSynastrySectionOptions,
  context: PdfPlanContext,
  pt: typeof pdfExportMessages.en,
): Promise<readonly PdfSectionPlan[]> {
  const { person, provider, locale, corpusFetch, userCorpus } = context;
  if (person.moment === undefined) throw new Error('this person has no complete birth record');
  const partner = resolvePartner(options.partnerId, context);
  // Safe: both just checked above.
  const momentA = person.moment;
  const momentB = partner.moment;
  const st = synastryViewMessages[locale];
  const synastryOptions = snapshotCalculationOptions(engineDefaultsWithOrbs(contextSettings(context, 'synastry')));
  const data = await computeSynastry(momentA, momentB, provider, synastryOptions);
  const nameA = person.displayName || st.personALabel;
  const nameB = partner.displayName || st.personBLabel;
  const heading = `${pt.synastryLabel} — ${nameA} / ${nameB}`;

  let svg: PdfChartSectionPlan['svg'];
  if (options.wheel) {
    const ringA = chartWheelRing(data.chartA, nameA);
    const ringB = chartWheelRing(data.chartB, nameB);
    // Same reasoning SynastryView.tsx's own wheel gives: `outerRingIndex`/`innerRingIndex` name
    // which side of the aspect a ring resolves, not radius order — chartA is "outer" here even
    // though it is drawn as ring 0.
    const crossAspects: readonly CrossRingAspects[] = [{ outerRingIndex: 0, innerRingIndex: 1, aspects: data.aspects }];
    const markup = renderMultiWheelSvg([ringA, ringB], crossAspects);
    svg = { markup: standaloneSvg(markup), width: 800, height: 800 };
  }

  const tables: PdfTablePlan[] = [];
  if (options.aspectsTable) {
    const corpus = await loadRuntimeCorpus(locale, corpusFetch ?? fetch, userCorpus).catch(
      (): readonly CorpusEntry[] => [],
    );
    const ranked = rankedSynastryAspects(data);
    const importanceByRow = new Map(
      ranked.map(({ aspect, importance }) => [
        `${bodyKeyOf(aspect.bodyA)}-${aspect.aspect.key}-${bodyKeyOf(aspect.bodyB)}`,
        importance,
      ]),
    );
    const importanceOf = (row: AspectRow): number =>
      importanceByRow.get(`${row.bodyAKey}-${row.aspectKey}-${row.bodyBKey}`) ?? 0;
    const interpretationOf = (row: AspectRow): string => {
      const { text, speaksFrom } = synastryText(row, locale, corpus);
      const name = speaksFrom === 'a' ? nameA : speaksFrom === 'b' ? nameB : undefined;
      return speaksFrom === undefined || name === undefined ? text : `${st.seenFromSide(name)}${text}`;
    };
    const rows = crossAspectRows(ranked.map((r) => r.aspect));
    tables.push(
      tablePlanOf(st.aspectsCaption, synastryAspectColumns(st, locale, interpretationOf, importanceOf), rows),
    );
  }

  const sections: PdfSectionPlan[] = [
    {
      kind: 'chart',
      heading,
      ...(svg === undefined ? {} : { svg }),
      tables,
    },
  ];

  if (options.relationshipSummary) {
    sections.push({
      kind: 'text',
      heading: `${pt.relationshipSummaryLabel} — ${nameA} / ${nameB}`,
      groups: ungrouped(relationshipSummaryParagraphs(data, nameA, nameB, locale)),
    });
  }

  return sections;
}

async function buildCompositeSectionPlan(
  options: PdfCompositeSectionOptions,
  context: PdfPlanContext,
  t: typeof chartViewMessages.en,
  pt: typeof pdfExportMessages.en,
): Promise<PdfChartSectionPlan> {
  const { person, provider, settings, rulership, locale } = context;
  if (person.moment === undefined) throw new Error('this person has no complete birth record');
  const partner = resolvePartner(options.partnerId, context);
  const momentA = person.moment;
  const momentB = partner.moment;
  const nameA = person.displayName || pt.unnamedOption;
  const nameB = partner.displayName || pt.unnamedOption;
  const { composite: data } = await computeComposite(momentA, momentB, provider, { rulership });
  const heading = `${pt.compositeLabel} — ${nameA} / ${nameB}`;
  const housesRenderable = housesAreDefined(data.houses);
  // The composite screen reuses ChartDataView, which applies the chart's object policy (#719).
  const visibility = toPointVisibilityOptions(settings);

  let svg: PdfChartSectionPlan['svg'];
  if (options.wheel && housesRenderable) {
    const sheet = renderChartSheetSvg(
      chartSheetInput(data, [heading], pt.compositeLabel, visibility, (bodyKey) => bodyShortName(bodyKey, locale)),
      { ...resolveWheelDisplayOptions({}), signWedgeStyle: toSignWedgeStyle(settings) },
    );
    svg = { markup: standaloneSvg(sheet.markup), width: sheet.width, height: sheet.height };
  }

  // Composite is calculated with `{ rulership }` alone (no Extended-settings formula), so its column names the default (#1794).
  const tables = options.tables.flatMap((table) =>
    tablesOf(
      data,
      table,
      housesRenderable,
      t,
      locale,
      rulership,
      visibility,
      settings.boundsScheme,
      DEFAULT_FORTUNE_FORMULA,
    ),
  );

  return {
    kind: 'chart',
    heading,
    ...(svg === undefined ? {} : { svg }),
    tables,
  };
}

/** The two-level filter the issue decided on, turned into the full `TransitFilter` `filterTransits`/`rankTransits` take — `transitPreset` already does this for every richer preset `TransitFilterPanel.tsx` offers. */
function transitRulesFor(
  natal: ChartData,
  rulership: RulershipChoice,
  context: TransitRuleContext['context'],
): TransitRuleContext {
  return {
    everyBodyKey: EVERY_BODY_KEY,
    context,
    chartRulerKeys: housesAreDefined(natal.houses) ? chartRulerKeysOf(natal.houses.ascendant, rulership) : undefined,
  };
}

/** Resolves a section's own `asOfDate` (unset means "today, at build time" — see `pdf-export-sections.ts`) into a target Julian day at noon, the same anchor `TransitView.tsx`/`PeriodicTransitView.tsx` use for their own "as of" date picker. */
async function targetJdOf(asOfDate: string | undefined, provider: EphemerisProvider): Promise<number> {
  const [y, m, d] = (asOfDate ?? utcDay()).split('-').map(Number);
  return provider.julianDayFromUtc(y ?? 2000, m ?? 1, d ?? 1, 12, 0, 0);
}

/**
 * The engine defaults with the device's orbs (#590): what the Transit and Synastry screens calculate with,
 * so a PDF section matches the screen it came from.
 */
/** The settings a context calculates with, with the device's orb library and source for that context applied (#590). */
function contextSettings(context: PdfPlanContext, ctx: keyof OrbContextSource): ExtendedSettings {
  return settingsForContext(context.settings, ctx, context.orbLibrary ?? { profiles: [] }, context.orbSources ?? {});
}

function engineDefaultsWithOrbs(settings: ExtendedSettings): CalculationSnapshot {
  return buildCalculationSnapshot(withOrbsOf(DEFAULT_EXTENDED_SETTINGS, settings), DEFAULT_RULERSHIP_CHOICE);
}

/** The Transits section's own place in the export: `TransitView.tsx`'s bi-wheel and single contacts table, as of a chosen date (#441). */
async function buildTransitsSectionPlan(
  options: PdfTransitsSectionOptions,
  context: PdfPlanContext,
  pt: typeof pdfExportMessages.en,
): Promise<PdfChartSectionPlan> {
  const { person, provider, rulership, locale } = context;
  if (person.moment === undefined) throw new Error('this person has no complete birth record');
  const vt = transitViewMessages[locale];
  const targetJd = await targetJdOf(options.asOfDate, provider);
  const transitOptions = snapshotCalculationOptions(engineDefaultsWithOrbs(contextSettings(context, 'transit')));
  const data = await computeTransit(person.moment, targetJd, provider, transitOptions);
  const rules = transitRulesFor(data.natal, rulership, 'daily');
  const filter = transitPreset(options.filterPreset, rules);
  const shown = rankTransits(filterTransits(data.contacts, filter), filter, rules.chartRulerKeys);
  const heading = `${pt.transitsLabel}${person.displayName === '' ? '' : ` — ${person.displayName}`}`;

  let svg: PdfChartSectionPlan['svg'];
  if (options.wheel) {
    const { natalRing, transitRing } = transitWheelInput(data, filter, {
      natal: vt.natalLabel,
      transit: vt.transitRingLabel,
    });
    const crossAspects: readonly CrossRingAspects[] = [{ innerRingIndex: 0, outerRingIndex: 1, aspects: shown }];
    const markup = renderMultiWheelSvg([natalRing, transitRing], crossAspects);
    svg = { markup: standaloneSvg(markup), width: 800, height: 800 };
  }

  const tables: PdfTablePlan[] = [];
  if (options.aspectsTable) {
    tables.push(tablePlanOf(vt.contactsCaption, transitContactColumns(vt, locale), crossAspectRows(shown)));
  }

  return { kind: 'chart', heading, ...(svg === undefined ? {} : { svg }), tables };
}

/** The Forecast section's own place in the export: `PeriodicTransitView.tsx`'s daily/weekly/monthly/yearly
 * tiers, each independently on/off (#441). The fifth, user-picked planetary-return tier is left out of this
 * slice — it needs an extra body choice the issue does not name, see the issue comment for the follow-up. */
async function buildForecastSectionPlan(
  options: PdfForecastSectionOptions,
  context: PdfPlanContext,
): Promise<readonly PdfSectionPlan[]> {
  const { person, provider, rulership, locale } = context;
  if (person.moment === undefined) throw new Error('this person has no complete birth record');
  const ft = periodicTransitViewMessages[locale];
  const asOfDate = options.asOfDate ?? utcDay();
  const [yearPart, monthPart, dayPart] = asOfDate.split('-').map(Number);
  const year = yearPart ?? new Date().getFullYear();
  const month = monthPart ?? 1;
  const day = dayPart ?? 1;
  const dayJd = await provider.julianDayFromUtc(year, month, day, 12, 0, 0);
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextMonthYear = month === 12 ? year + 1 : year;
  const [monthFromJd, monthToJd] = await Promise.all([
    provider.julianDayFromUtc(year, month, 1, 0, 0, 0),
    provider.julianDayFromUtc(nextMonthYear, nextMonth, 1, 0, 0, 0),
  ]);
  const periods: PeriodicTransitPeriods = { dayJd, monthFromJd, monthToJd, year };
  const data = await computePeriodicTransitForecast(person.moment, periods, provider, {
    rulership,
    ...(context.settings.polarMc === undefined ? {} : { polarMc: context.settings.polarMc }),
  });
  const rules = transitRulesFor(data.natal, rulership, 'yearly');
  const filter = transitPreset(options.filterPreset, rules);
  const shownOf = (contacts: typeof data.daily.moonAspects): typeof data.daily.moonAspects =>
    rankTransits(filterTransits(contacts, filter), filter, rules.chartRulerKeys);

  const sections: PdfSectionPlan[] = [];
  const namePart = person.displayName === '' ? '' : ` — ${person.displayName}`;

  if (options.daily) {
    const tables: PdfTablePlan[] = [];
    const moonAspects = shownOf(data.daily.moonAspects);
    if (moonAspects.length > 0) {
      tables.push(
        tablePlanOf(ft.moonAspectsCaption, forecastContactColumns(ft), forecastContactRows(moonAspects, locale)),
      );
    }
    if (data.daily.exactToday.length > 0) {
      tables.push(
        tablePlanOf(
          ft.exactTodayCaption,
          forecastExactEventColumns(ft),
          forecastExactEventRows(data.daily.exactToday, ft, locale),
        ),
      );
    }
    if (data.daily.stationsToday.length > 0) {
      tables.push(
        tablePlanOf(
          ft.stationsTodayCaption,
          forecastStationColumns(ft),
          forecastStationRows(data.daily.stationsToday, ft, locale),
        ),
      );
    }
    const hint = `${ft.moonInLabel} ${forecastSignHouseLabel(data.daily.moon.sign, data.daily.moon.house, locale, ft)}`;
    sections.push({ kind: 'chart', heading: `${ft.dailyHeading}${namePart}`, hint, tables });
  }

  if (options.weekly) {
    const tables: PdfTablePlan[] = [];
    if (data.weekly.events.length > 0) {
      tables.push(
        tablePlanOf(
          ft.exactThisWeekCaption,
          forecastExactEventColumns(ft),
          forecastExactEventRows(data.weekly.events, ft, locale),
        ),
      );
    }
    data.weekly.lunarReturns.returns.forEach((lunarReturn, index) => {
      const shown = shownOf(lunarReturn.contacts);
      if (shown.length > 0) {
        tables.push(
          tablePlanOf(
            `${ft.lunarReturnContactsCaption} (${String(index + 1)})`,
            forecastContactColumns(ft),
            forecastContactRows(shown, locale),
          ),
        );
      }
    });
    sections.push({ kind: 'chart', heading: `${ft.weeklyHeading}${namePart}`, tables });
  }

  if (options.monthly) {
    const tables: PdfTablePlan[] = [];
    if (data.monthly.events.length > 0) {
      tables.push(
        tablePlanOf(
          ft.exactThisMonthCaption,
          forecastExactEventColumns(ft),
          forecastExactEventRows(data.monthly.events, ft, locale),
        ),
      );
    }
    const progressed = shownOf(data.monthly.progressedLunarReturn.contacts);
    if (progressed.length > 0) {
      tables.push(
        tablePlanOf(
          ft.progressedLunarReturnContactsCaption,
          forecastContactColumns(ft),
          forecastContactRows(progressed, locale),
        ),
      );
    }
    const hint = ft.sunInThisMonth(
      forecastSignHouseLabel(data.monthly.sun.sign, data.monthly.sun.house, locale, ft),
      forecastFormatUtc(data.monthly.fromJd),
      forecastFormatUtc(data.monthly.toJd),
    );
    sections.push({ kind: 'chart', heading: `${ft.monthlyHeading}${namePart}`, hint, tables });
  }

  if (options.yearly) {
    const tables: PdfTablePlan[] = [];
    const solar = shownOf(data.yearly.solarReturn.contacts);
    if (solar.length > 0) {
      tables.push(
        tablePlanOf(ft.solarReturnContactsCaption, forecastContactColumns(ft), forecastContactRows(solar, locale)),
      );
    }
    const demibirthday = shownOf(data.yearly.demibirthday.contacts);
    if (demibirthday.length > 0) {
      tables.push(
        tablePlanOf(
          ft.demibirthdayContactsCaption,
          forecastContactColumns(ft),
          forecastContactRows(demibirthday, locale),
        ),
      );
    }
    const returnAscendantSign = Math.floor((data.yearly.solarReturn.houses.cusps[1] ?? 0) / 30);
    const demibirthdayAscendantSign = Math.floor((data.yearly.demibirthday.houses.cusps[1] ?? 0) / 30);
    const hint = [
      ft.solarReturnSentence(
        String(data.yearly.solarReturn.year),
        forecastFormatUtc(data.yearly.solarReturn.returnJd),
        forecastLocalizedSignName(returnAscendantSign, locale, ft),
      ),
      ft.demibirthdaySentence(
        String(data.yearly.demibirthday.year),
        forecastFormatUtc(data.yearly.demibirthday.demibirthdayJd),
        forecastLocalizedSignName(demibirthdayAscendantSign, locale, ft),
      ),
    ].join(' ');
    sections.push({ kind: 'chart', heading: `${ft.yearlyHeading}${namePart}`, hint, tables });
  }

  return sections;
}

/** The Progressions section's own place in the export: `ProgressionsView.tsx`'s positions and
 * progressed-to-natal contacts tables for whichever technique was chosen, as of a chosen date (#441). */
async function buildProgressionsSectionPlan(
  options: PdfProgressionsSectionOptions,
  context: PdfPlanContext,
  pt: typeof pdfExportMessages.en,
): Promise<PdfChartSectionPlan> {
  const { person, provider, locale } = context;
  if (person.moment === undefined) throw new Error('this person has no complete birth record');
  const pgt = progressionsViewMessages[locale];
  const targetJd = await targetJdOf(options.asOfDate, provider);
  const data =
    options.technique === 'secondary'
      ? await computeSecondaryProgression(person.moment, targetJd, provider, {
          mcMethod: options.mcMethod,
          zodiac: context.settings.zodiac,
        })
      : await computeMinorProgression(options.technique, person.moment, targetJd, provider, {
          zodiac: context.settings.zodiac,
        });
  const namePart = person.displayName === '' ? '' : ` — ${person.displayName}`;
  const heading = `${pt.progressionsLabel} — ${pt.progressionTechniqueOptions[options.technique]}${namePart}`;

  const tables: PdfTablePlan[] = [];
  if (options.positionsTable) {
    tables.push(
      tablePlanOf(
        pgt.positionsCaption,
        progressionsPositionColumns(pgt, locale),
        progressionsPositionRows(data.positions, data.houses),
      ),
    );
  }
  if (options.contactsTable) {
    tables.push(
      tablePlanOf(pgt.contactsCaption, progressionsContactColumns(pgt, locale), crossAspectRows(data.contacts)),
    );
  }

  // Only secondary progressions carry an `mcMethod` — tertiary/minor have no MC-method choice to show.
  const usedMcMethod = 'mcMethod' in data ? data.mcMethod : undefined;
  const methodHint =
    usedMcMethod === undefined ? undefined : `${pt.mcMethodLabel}: ${pt.mcMethodOptions[usedMcMethod]}`;
  // The same note the Progressions view shows while a user-defined ayanamsa keeps the rigid angle shift (#1935).
  const hint =
    methodHint !== undefined &&
    usedMcMethod !== undefined &&
    progressedAnglesKeepRigidShift(context.settings.zodiac, usedMcMethod)
      ? `${methodHint}. ${timingTimelineViewMessages[locale].progressedAnglesRigidNote}`
      : methodHint;

  return { kind: 'chart', heading, ...(hint === undefined ? {} : { hint }), tables };
}

/** The Solar Arc section's own place in the export: `SolarArcView.tsx`'s directed-positions and
 * directed-to-natal contacts tables, as of a chosen date (#441). */
async function buildSolarArcSectionPlan(
  options: PdfSolarArcSectionOptions,
  context: PdfPlanContext,
  pt: typeof pdfExportMessages.en,
): Promise<PdfChartSectionPlan> {
  const { person, provider, locale } = context;
  if (person.moment === undefined) throw new Error('this person has no complete birth record');
  const st = solarArcViewMessages[locale];
  const targetJd = await targetJdOf(options.asOfDate, provider);
  const data = await computeSolarArcDirections(person.moment, targetJd, provider, {
    zodiac: context.settings.zodiac,
    ...(context.settings.polarMc === undefined ? {} : { polarMc: context.settings.polarMc }),
  });
  const heading = `${pt.solarArcLabel}${person.displayName === '' ? '' : ` — ${person.displayName}`}`;

  const tables: PdfTablePlan[] = [];
  if (options.positionsTable) {
    tables.push(
      tablePlanOf(
        st.positionsCaption,
        solarArcPositionColumns(st, locale),
        solarArcPositionRows(data.directedPositions, data.houses),
      ),
    );
  }
  if (options.contactsTable) {
    tables.push(
      tablePlanOf(st.contactsCaption, solarArcContactColumns(st, locale), data.contacts.map(solarArcToContactRow)),
    );
  }

  return { kind: 'chart', heading, tables };
}

/** The Primary directions section's own place in the export: `PrimaryDirectionsView.tsx`'s bi-wheel at the export
 * date, the directions active at that age and the all-directions list, with the key, mode and method on the basis
 * line (#1845). Converse mode has no bi-wheel, and an export date before birth has no age to direct to: each gets the
 * page's own note in the place of the part it cannot show. */
async function buildPrimaryDirectionsSectionPlan(
  options: PdfPrimaryDirectionsSectionOptions,
  context: PdfPlanContext,
  pt: typeof pdfExportMessages.en,
): Promise<PdfChartSectionPlan> {
  const { person, provider, locale } = context;
  if (person.moment === undefined) throw new Error('this person has no complete birth record');
  const pdt = primaryDirectionsViewMessages[locale];
  const timingT = timingBasisMessages[locale];
  const words: BasisWords = {
    t: calculationBasisMessages[locale],
    rulerTitles: rulershipSettingMessages[locale].titles,
    orbProfileTitles: extendedSettingsPanelMessages[locale].orbProfileOptions,
  };
  // The page's basis: the locked Placidus/tropical base with rulers and orbs left out, then the time key, semi-arc
  // method and the ±1° window, as `PrimaryDirectionsView.tsx` states them.
  const baseBasis = buildCalculationBasisLine(
    PRIMARY_DIRECTIONS_EFFECTIVE_SNAPSHOT.settings,
    PRIMARY_DIRECTIONS_EFFECTIVE_SNAPSHOT.rulership,
    words,
    undefined,
    { rulers: false, orbs: false },
  );
  const basisLine = withBasisItems(baseBasis, ...primaryDirectionsBasisItems(options.key, 'zodiacal', timingT));
  const data = await generatePrimaryDirections(person.moment, provider, options.key, DEFAULT_PRIMARY_DIRECTION_ORB, {
    mode: options.mode,
    method: 'zodiacal',
    significators: PRIMARY_DIRECTION_SIGNIFICATORS,
    promissors: PRIMARY_DIRECTION_PROMISSORS,
    maxAgeYears: DEFAULT_MAX_AGE_YEARS,
  });
  const targetJd = await targetJdOf(undefined, provider);
  const columns = hitColumns(pdt, locale);
  const heading = `${pt.primaryDirectionsLabel}${person.displayName === '' ? '' : ` — ${person.displayName}`}`;

  const notes: string[] = [basisLine];
  let svg: PdfChartSectionPlan['svg'];
  const tables: PdfTablePlan[] = [];

  if (!data.defined) {
    notes.push(pdt.undefinedAtLatitude);
    return { kind: 'chart', heading, hint: notes.join('\n'), tables };
  }

  const age = ageInYears(data.natalJd, targetJd);
  const beforeBirth = age < 0;
  if (beforeBirth) notes.push(pdt.beforeBirth);

  if (options.wheel) {
    if (data.mode === 'converse') {
      notes.push(pdt.converseWheelUnavailable);
    } else if (!beforeBirth) {
      const directed = await directedChartAt(data, age, provider);
      const natalRing = chartWheelRing(data.natal, pdt.natalRingLabel);
      const directedRing: WheelRingInput = {
        label: pdt.directedRingLabel,
        houses: directed.houses,
        bodies: directed.positions,
      };
      const markup = renderMultiWheelSvg([natalRing, directedRing], [], {
        emphasizedBodies: PRIMARY_DIRECTION_SIGNIFICATORS,
      });
      svg = { markup: standaloneSvg(markup), width: 800, height: 800 };
    }
  }

  if (options.activeTable && !beforeBirth) {
    // Converse mode has no directed chart, but the active table needs only the age, so it is read from the age here.
    const active = activeDirections(data.hits, age).map(toHitRow);
    tables.push(
      tablePlanOf(pdt.activeCaption(String(data.orb)), columns, active, active.length === 0 ? pdt.noActive : undefined),
    );
  }
  if (options.allTable) {
    const all = data.hits.map(toHitRow);
    tables.push(tablePlanOf(pdt.allCaption, columns, all, all.length === 0 ? pdt.noDirections : undefined));
  }

  return { kind: 'chart', heading, hint: notes.join('\n'), ...(svg === undefined ? {} : { svg }), tables };
}

/** The Profections section's own place in the export: `ProfectionsView.tsx`'s year/month table and
 * the profected-house meanings beneath it, as of a chosen date (#441). */
async function buildProfectionsSectionPlan(
  options: PdfProfectionsSectionOptions,
  context: PdfPlanContext,
  pt: typeof pdfExportMessages.en,
): Promise<readonly PdfSectionPlan[]> {
  const { person, provider, rulership, locale, corpusFetch, userCorpus } = context;
  if (person.moment === undefined) throw new Error('this person has no complete birth record');
  const pft = profectionsViewMessages[locale];
  const targetJd = await targetJdOf(options.asOfDate, provider);
  const data = await computeProfections(person.moment, targetJd, provider, {
    rulership,
    ...(context.settings.polarMc === undefined ? {} : { polarMc: context.settings.polarMc }),
  });
  const heading = `${pt.profectionsLabel}${person.displayName === '' ? '' : ` — ${person.displayName}`}`;

  const tables: PdfTablePlan[] = [];
  if (options.table) {
    const rows = [profectionToRow(pft.yearPeriod, data.year), profectionToRow(pft.monthPeriod, data.month)];
    tables.push(tablePlanOf(pft.profectionsCaption, profectionColumns(pft, locale), rows));
  }

  const sections: PdfSectionPlan[] = [{ kind: 'chart', heading, tables }];

  if (options.meanings) {
    const corpus = await loadRuntimeCorpus(locale, corpusFetch ?? fetch, userCorpus).catch(
      (): readonly CorpusEntry[] => [],
    );
    const fields = [
      { period: pft.yearPeriod, house: data.year.house },
      { period: pft.monthPeriod, house: data.month.house },
    ].map(({ period, house }) => ({
      label: period,
      value: resolvePlacementText({ category: 'profected-house', house }, locale, corpus),
    }));
    sections.push({ kind: 'fields', heading: pt.meaningsLabel, fields });
  }

  return sections;
}

/** The fixed-star refs the Fixed Stars toggle draws (#2018), derived as `AstrocartographyView.tsx` derives them. */
function pdfFixedStarRefs(chosen: Person['fixedStars']): readonly { readonly key: string; readonly id: string }[] {
  return starLookups(chosen).map((star) => ({ key: star.key, id: star.id }));
}

/** The Astrocartography section's own place in the export: `AstrocartographyView.tsx`'s world map
 * and its per-body/line meanings. No "as of" date — a natal ACG map is time-invariant (#441). */
async function buildAstrocartographySectionPlan(
  options: PdfAstrocartographySectionOptions,
  context: PdfPlanContext,
  pt: typeof pdfExportMessages.en,
): Promise<readonly PdfSectionPlan[]> {
  const { person, provider, locale, corpusFetch, userCorpus } = context;
  if (person.moment === undefined) throw new Error('this person has no complete birth record');
  const data = await computeAstrocartography(person.moment, provider, {
    bodies: options.bodies,
    lineTypes: options.lineTypes,
    localSpace: options.localSpace,
    ...(options.fixedStars === true ? { fixedStars: pdfFixedStarRefs(person.fixedStars) } : {}),
  });
  const heading = `${pt.astrocartographyLabel}${person.displayName === '' ? '' : ` — ${person.displayName}`}`;

  let svg: PdfChartSectionPlan['svg'];
  if (options.map) {
    // The coastlines (#667), as their own chunk, loaded only when a map goes into the PDF.
    const { COASTLINE_110M_PATH } = await import('../chart/coastline-110m.js');
    const input: AcgMapInput = {
      lines: data.lines,
      localSpaceLines: data.localSpaceLines,
      ...(data.fixedStarLines === undefined ? {} : { fixedStarLines: data.fixedStarLines }),
      natalPlace: data.natalPlace,
      coastline: COASTLINE_110M_PATH,
    };
    const map = renderAcgMapSvg(input, { labels: acgMapLabels(locale) });
    svg = { markup: standaloneSvg(map.markup), width: map.width, height: map.height };
  }

  const sections: PdfSectionPlan[] = [{ kind: 'chart', heading, ...(svg === undefined ? {} : { svg }), tables: [] }];

  if (options.meanings && options.bodies.length > 0 && options.lineTypes.length > 0) {
    const corpus = await loadRuntimeCorpus(locale, corpusFetch ?? fetch, userCorpus).catch(
      (): readonly CorpusEntry[] => [],
    );
    const fields = options.bodies.flatMap((body) => {
      const key = bodyKeyOf(body);
      return options.lineTypes.map((lineType) => ({
        label: `${bodyDisplayName(key, locale)} — ${pt.lineTypeOptions[lineType]}`,
        value: resolvePlacementText({ category: 'astro-line', body: key, angle: lineType }, locale, corpus),
      }));
    });
    sections.push({ kind: 'fields', heading: pt.meaningsLabel, fields });
  }

  return sections;
}

/** `EclipsesView.tsx`'s own type-and-kind label, e.g. "Solar eclipse — total". */
function eclipseTypeLabel(row: EclipseRow, et: typeof eclipsesViewMessages.en): string {
  const family = et.families[row.family];
  const kind =
    row.family === 'solar'
      ? et.solarKinds[row.kind as keyof typeof et.solarKinds]
      : et.lunarKinds[row.kind as keyof typeof et.lunarKinds];
  return `${family} — ${kind.toLowerCase()}`;
}

/** Plain-text columns for the PDF table, giving the same text as `EclipsesView.tsx`'s `render`; that
 * screen builds its own columns inside the component, so they cannot be imported here. */
function eclipsesPdfColumns(et: typeof eclipsesViewMessages.en, locale: Locale): readonly TableColumn<EclipseRow>[] {
  return [
    { key: 'date', label: et.dateColumn, valueOf: (row) => row.date },
    { key: 'type', label: et.typeColumn, valueOf: (row) => eclipseTypeLabel(row, et) },
    {
      key: 'position',
      label: et.positionColumn,
      valueOf: (row) => `${signDisplayName(row.signName, locale)} ${row.position}`,
    },
    {
      key: 'contacts',
      label: et.contactsColumn,
      valueOf: (row) =>
        row.contacts.length === 0
          ? et.none
          : row.contacts
              .map((contact) =>
                et.contact(
                  bodyDisplayName(contact.pointKey, locale),
                  aspectDisplayName(contact.kind, locale),
                  formatOrb(contact.orb),
                ),
              )
              .join('; '),
    },
  ];
}

/** The Eclipses section's own place in the export: `EclipsesView.tsx`'s list over a year span,
 * with natal contacts when the person has a complete, known-time birth record (#441). Unlike
 * most other sections, a missing/unknown-time birth record is not an error here — eclipses
 * themselves need no person at all; the table just shows no contacts, same as the live screen
 * with no person chosen. */
async function buildEclipsesSectionPlan(
  options: PdfEclipsesSectionOptions,
  context: PdfPlanContext,
  pt: typeof pdfExportMessages.en,
): Promise<PdfChartSectionPlan> {
  const { person, provider, locale } = context;
  const et = eclipsesViewMessages[locale];
  const thisYear = new Date().getUTCFullYear();
  const fromYear = options.fromYear ?? thisYear - 1;
  const toYear = options.toYear ?? thisYear + 3;
  const fromJd = await provider.julianDayFromUtc(fromYear, 1, 1, 0, 0, 0);
  const toJd = await provider.julianDayFromUtc(toYear + 1, 1, 1, 0, 0, 0);
  const eclipses = await findEclipses(provider, fromJd, toJd);

  let points: readonly NatalPoint[] = [];
  if (person.moment !== undefined) {
    const chart = await computeChartData(person.moment, provider);
    const bodies = chart.positions.flatMap((position) => {
      const key = bodyById(position.body)?.key;
      return key === undefined ? [] : [{ key, longitude: position.longitude }];
    });
    // Same reasoning as EclipsesView.tsx's own: an unknown birth time makes the Ascendant and
    // Midheaven meaningless, not approximate, so they're left out rather than guessed at.
    points =
      person.timeAccuracy === 'unknown'
        ? bodies
        : [
            ...bodies,
            { key: 'asc', longitude: chart.houses.ascendant },
            { key: 'mc', longitude: chart.houses.midheaven },
          ];
  }

  const rows = eclipseRows(eclipses, (eclipse) => eclipseContacts(eclipse, points));
  const heading = `${pt.eclipsesLabel}${person.displayName === '' ? '' : ` — ${person.displayName}`}`;
  const tables: PdfTablePlan[] = options.table
    ? [tablePlanOf(et.tableCaption, eclipsesPdfColumns(et, locale), rows)]
    : [];
  return { kind: 'chart', heading, tables };
}

async function buildInterpretationSections(
  selection: PdfSelection['interpretation'],
  context: PdfPlanContext,
  pt: typeof pdfExportMessages.en,
  errors: string[],
): Promise<readonly (PdfTextSectionPlan | PdfFieldsSectionPlan)[]> {
  const { person, provider, settings, rulership, locale, corpusFetch, userCorpus } = context;
  const ids = selection.aiInterpretationIds;
  if (!selection.base && ids.length === 0) return [];
  const sections: (PdfTextSectionPlan | PdfFieldsSectionPlan)[] = [];
  if (selection.base && person.moment !== undefined) {
    // The same natal chart the Charts page and the Report view read (#718): the confirmed settings,
    // rulers and custom points — never a default-settings recompute under the same heading.
    const chart = await computeChartData(
      person.moment,
      provider,
      sectionCalculationOptions('natal', person, settings, rulership),
    );
    // Objects the practitioner left out of the written reading (#721): the PDF reads what the Report page reads.
    const exclude = interpretationExclusions(settings.objectPolicies);
    // The chart's headline facts ahead of the reading, the same rows the Report shows (#691).
    sections.push({
      kind: 'fields',
      heading: chartOverviewMessages[locale].heading,
      fields: chartOverviewRows(chartOverview(chart, rulership), locale).map((row) => ({
        label: row.term,
        value: row.value,
      })),
    });
    try {
      const corpus = await loadRuntimeCorpus(locale, corpusFetch ?? fetch, userCorpus);
      const report = assembleReport(chart, locale, corpus, rulership, 'natal', exclude);
      for (const section of report.sections) {
        sections.push({
          kind: 'text',
          heading: section.title,
          groups: groupParagraphsByBody(
            selection.sabianSymbols === false
              ? section.paragraphs.filter((p) => p.placement?.category !== 'degree-symbol')
              : section.paragraphs,
          ).map((group) => ({
            body: group.bodyKey === undefined ? undefined : bodyDisplayName(group.bodyKey, locale),
            paragraphs: group.paragraphs.map((p) => paragraphPlanOf(p, locale, pt, group.bodyKey !== undefined)),
          })),
        });
      }
    } catch (error) {
      errors.push(`Interpretation (base): ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const fetchSaved = context.savedInterpretation ?? getSavedInterpretation;
  for (const id of ids) {
    try {
      const saved = await fetchSaved(id);
      const kind = saved.kind === null ? saved.mode : kindLabel(saved.kind, locale);
      sections.push({
        kind: 'text',
        heading: `${pt.aiNarrativeHeading} — ${kind}, ${formatSavedTime(saved.createdAt, locale)}`,
        groups: ungrouped(saved.sections.map((section) => `${section.heading}: ${section.body}`)),
      });
    } catch (error) {
      errors.push(`Interpretation (saved ${id}): ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  return sections;
}

/** Builds the ordered plan from a selection — no DOM, no jsPDF; safe to call under Node or a browser alike. */
export async function buildPdfPlan(
  selection: PdfSelection,
  context: PdfPlanContext,
  t: typeof chartViewMessages.en,
  pt: typeof pdfExportMessages.en,
): Promise<PdfPlan> {
  const { person } = context;
  const sections: PdfSectionPlan[] = [];
  const errors: string[] = [];

  if (selection.birthRecord) sections.push(await birthRecordPlan(person, context.locale, pt));

  sections.push(...(await buildInterpretationSections(selection.interpretation, context, pt, errors)));

  for (const chartOptions of selection.charts) {
    if (!chartOptions.wheel && chartOptions.tables.length === 0) continue;
    try {
      sections.push(await buildChartSectionPlan(chartOptions, context, t, pt));
    } catch (error) {
      errors.push(
        `${chartTypeLabel(chartOptions.type, pt)}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  if (
    selection.synastry !== undefined &&
    (selection.synastry.wheel || selection.synastry.aspectsTable || selection.synastry.relationshipSummary)
  ) {
    try {
      sections.push(...(await buildSynastrySectionPlan(selection.synastry, context, pt)));
    } catch (error) {
      errors.push(`${pt.synastryLabel}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (selection.composite !== undefined && (selection.composite.wheel || selection.composite.tables.length > 0)) {
    try {
      sections.push(await buildCompositeSectionPlan(selection.composite, context, t, pt));
    } catch (error) {
      errors.push(`${pt.compositeLabel}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (selection.transits !== undefined && (selection.transits.wheel || selection.transits.aspectsTable)) {
    try {
      sections.push(await buildTransitsSectionPlan(selection.transits, context, pt));
    } catch (error) {
      errors.push(`${pt.transitsLabel}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (
    selection.forecast !== undefined &&
    (selection.forecast.daily || selection.forecast.weekly || selection.forecast.monthly || selection.forecast.yearly)
  ) {
    try {
      sections.push(...(await buildForecastSectionPlan(selection.forecast, context)));
    } catch (error) {
      errors.push(`${pt.forecastLabel}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (
    selection.progressions !== undefined &&
    (selection.progressions.positionsTable || selection.progressions.contactsTable)
  ) {
    try {
      sections.push(await buildProgressionsSectionPlan(selection.progressions, context, pt));
    } catch (error) {
      errors.push(`${pt.progressionsLabel}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (selection.solarArc !== undefined && (selection.solarArc.positionsTable || selection.solarArc.contactsTable)) {
    try {
      sections.push(await buildSolarArcSectionPlan(selection.solarArc, context, pt));
    } catch (error) {
      errors.push(`${pt.solarArcLabel}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (
    selection.primaryDirections !== undefined &&
    (selection.primaryDirections.activeTable ||
      selection.primaryDirections.allTable ||
      selection.primaryDirections.wheel)
  ) {
    try {
      sections.push(await buildPrimaryDirectionsSectionPlan(selection.primaryDirections, context, pt));
    } catch (error) {
      errors.push(`${pt.primaryDirectionsLabel}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (selection.profections !== undefined && (selection.profections.table || selection.profections.meanings)) {
    try {
      sections.push(...(await buildProfectionsSectionPlan(selection.profections, context, pt)));
    } catch (error) {
      errors.push(`${pt.profectionsLabel}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (
    selection.astrocartography !== undefined &&
    (selection.astrocartography.map || selection.astrocartography.meanings)
  ) {
    try {
      sections.push(...(await buildAstrocartographySectionPlan(selection.astrocartography, context, pt)));
    } catch (error) {
      errors.push(`${pt.astrocartographyLabel}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (selection.eclipses?.table === true) {
    try {
      sections.push(await buildEclipsesSectionPlan(selection.eclipses, context, pt));
    } catch (error) {
      errors.push(`${pt.eclipsesLabel}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  return {
    title: `${person.displayName || t.personFallback} — Astraya`,
    cover: {
      name: person.displayName || t.personFallback,
      kind: pt.coverKinds[matchPdfPreset(selection) ?? 'custom'],
      ...(await sunSignOf(person, context.provider)),
    },
    coverGenerated: pt.coverGenerated(utcDay()),
    contentsHeading: pt.contentsHeading,
    personName: person.displayName,
    generatedAt: new Date(),
    sections,
    errors,
  };
}
