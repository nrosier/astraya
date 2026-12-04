/**
 * Message catalogue for `PreferencesView.tsx` (#506/#510).
 */
/**
 * @module ui/PreferencesView.messages
 * @purpose English/Dutch i18n strings for the Preferences workspace.
 * @conventions Co-located i18n file exporting `{ en, nl }`, consumed via `useMessages()`. `restoreAafProblem` words an `AafProblem` from `domain/aaf.js` per locale (#2114). `restoreInvalid` formats an `ImportError` from `domain/full-export-importer.js` per locale, rather than exposing its internal `kind`/`path` strings directly to a reader. `checkResult` does the same for a `CalculationCheckOutcome` from `domain/full-export-check.js` (#582), via a per-locale word lookup declared once and reused rather than duplicated inline.
 * @exports preferencesViewMessages
 */
import type { AafProblem } from '../domain/aaf.js';
import type { ImportError } from '../domain/full-export-importer.js';
import type { ResearchPreview } from '../domain/research-export.js';
import type {
  CalculationCheckOutcome,
  ExportCheckOutcome,
  ExportedTableName,
  TechniqueKind,
} from '../domain/full-export-check.js';
import type { ProvenanceDifference } from '../domain/calculation-artifact.js';
import type { HoraryRestorePreview } from '../domain/horary-export.js';

type CheckOutcomeWords = Record<CalculationCheckOutcome['kind'], string>;
type ProvenanceFieldWords = Record<ProvenanceDifference['field'], string>;

function formatCheckOutcome(
  outcome: CalculationCheckOutcome,
  words: CheckOutcomeWords,
  fieldWords: ProvenanceFieldWords,
): string {
  switch (outcome.kind) {
    case 'changed':
      return outcome.differences.length === 0
        ? words.changed
        : `${words.changed}: ${outcome.differences.map((difference) => fieldWords[difference.field]).join(', ')}`;
    case 'error':
      return `${words.error}: ${outcome.message}`;
    default:
      return words[outcome.kind];
  }
}

const enCheckOutcomeWord: CheckOutcomeWords = {
  'no-artifact': 'no calculation to check',
  error: 'could not check',
  verified: 'verified',
  inconsistent: 'inconsistent',
  changed: 'changed',
};

const nlCheckOutcomeWord: CheckOutcomeWords = {
  'no-artifact': 'geen berekening om te controleren',
  error: 'kon niet worden gecontroleerd',
  verified: 'geverifieerd',
  inconsistent: 'inconsistent',
  changed: 'gewijzigd',
};

/** What a check row says it covered (#2098); tables are compared only in #2132. */
interface CheckScopeWords {
  /** Replaces the outcome word on a `verified` row: the natal calculation was recomputed and matched. */
  readonly natalVerified: string;
  /** Appended to every row: exported chart tables are never compared by this check. */
  readonly tablesNotCompared: string;
  /** Replaces the outcome word on a verified technique row (#2132): the artifact was recomputed from its recorded inputs and matched. */
  readonly techniqueVerified: string;
  /** The staged summary's closing sentence when the file also holds technique artifacts (#2132). */
  readonly summaryWithTechniques: string;
  /** Names a technique row: the person (or the horary judgment) and the technique. */
  readonly techniques: Record<TechniqueKind, string>;
  readonly horaryJudgment: string;
}

function formatCheckResult(
  outcome: CalculationCheckOutcome,
  words: CheckOutcomeWords,
  fieldWords: ProvenanceFieldWords,
  scope: CheckScopeWords,
): string {
  if (outcome.kind === 'verified') return `${scope.natalVerified} ${scope.tablesNotCompared}`;
  const base = formatCheckOutcome(outcome, words, fieldWords);
  const sentence = /[.!?]$/.test(base) ? base : `${base}.`;
  return `${sentence} ${scope.tablesNotCompared}`;
}

const enCheckScopeWord: CheckScopeWords = {
  natalVerified: 'Natal calculation verified.',
  tablesNotCompared: 'Exported chart tables not compared.',
  techniqueVerified: 'Technique calculation verified.',
  summaryWithTechniques:
    'Natal and technique calculations (returns, progression, solar arc, horary) were checked; the exported chart tables were not compared.',
  techniques: {
    transit: 'transits',
    synastry: 'synastry',
    'primary-directions': 'primary directions',
    'solar-return': 'solar return',
    'lunar-return': 'lunar return',
    'secondary-progression': 'secondary progression',
    'solar-arc': 'solar arc',
    horary: 'horary',
  },
  horaryJudgment: 'Horary judgment',
};

const nlCheckScopeWord: CheckScopeWords = {
  natalVerified: 'Geboortehoroscoop-berekening geverifieerd.',
  tablesNotCompared: 'Geëxporteerde horoscooptabellen niet vergeleken.',
  techniqueVerified: 'Techniekberekening geverifieerd.',
  summaryWithTechniques:
    'Geboortehoroscoop- en techniekberekeningen (terugkeren, progressie, zonneboog, horarie) zijn gecontroleerd; de geëxporteerde horoscooptabellen zijn niet vergeleken.',
  techniques: {
    transit: 'transits',
    synastry: 'synastrie',
    'primary-directions': 'primaire directies',
    'solar-return': 'zonneterugkeer',
    'lunar-return': 'maanterugkeer',
    'secondary-progression': 'secundaire progressie',
    'solar-arc': 'zonneboog',
    horary: 'horarie',
  },
  horaryJudgment: 'Horarie-oordeel',
};

function formatTechniqueResult(
  outcome: CalculationCheckOutcome,
  words: CheckOutcomeWords,
  fieldWords: ProvenanceFieldWords,
  scope: CheckScopeWords,
): string {
  if (outcome.kind === 'verified') return scope.techniqueVerified;
  const base = formatCheckOutcome(outcome, words, fieldWords);
  return /[.!?]$/.test(base) ? base : `${base}.`;
}

function formatTechniqueRow(name: string, technique: TechniqueKind, scope: CheckScopeWords): string {
  const label = scope.techniques[technique];
  return name === '' ? `${scope.horaryJudgment}: ${label}` : `${name}: ${label}`;
}

const enProvenanceFieldWord: ProvenanceFieldWords = {
  astrayaVersion: 'app version',
  swephVersion: 'ephemeris engine version',
  ephemerisAssets: 'ephemeris data files',
  tzdb: 'timezone database',
  timeResolution: 'birth-time resolution',
  houseSystem: 'house system',
  orbs: 'orb tiers',
};

const nlProvenanceFieldWord: ProvenanceFieldWords = {
  astrayaVersion: 'appversie',
  swephVersion: 'versie van de ephemeris-engine',
  ephemerisAssets: 'ephemeris-gegevensbestanden',
  tzdb: 'tijdzonedatabase',
  timeResolution: 'resolutie van de geboortetijd',
  houseSystem: 'huizensysteem',
  orbs: 'orbisniveaus',
};

/** The four outcomes of the table-aware check (#2132, D4), worded once per locale. */
interface ReportWords {
  readonly natalVerified: string;
  readonly techniqueVerified: string;
  readonly changed: string;
  readonly tablesDiffer: string;
  readonly unchecked: string;
  readonly tables: Record<ExportedTableName, string>;
  readonly summary: (verified: number, changed: number, tablesDiffer: number, unchecked: number) => string;
}

function formatReportResult(
  outcome: ExportCheckOutcome,
  isTechnique: boolean,
  words: ReportWords,
  fieldWords: ProvenanceFieldWords,
): string {
  switch (outcome.kind) {
    case 'verified':
      return isTechnique ? words.techniqueVerified : words.natalVerified;
    case 'changed':
      return outcome.differences.length === 0
        ? `${words.changed}.`
        : `${words.changed}: ${outcome.differences.map((difference) => fieldWords[difference.field]).join(', ')}.`;
    case 'tables-differ':
      return `${words.tablesDiffer}: ${outcome.tables.map((table) => words.tables[table]).join(', ')}.`;
    case 'unchecked':
      return `${words.unchecked}.`;
  }
}

const enReportWord: ReportWords = {
  natalVerified: 'Natal calculation and exported tables verified.',
  techniqueVerified: 'Technique calculation verified.',
  changed: 'changed',
  tablesDiffer: 'tables differ',
  unchecked: 'unchecked: nothing recorded to compare',
  tables: { natalChart: 'natal chart', harmonicCharts: 'harmonic charts' },
  summary: (verified, changed, tablesDiffer, unchecked) =>
    `${String(verified)} verified, ${String(changed)} changed, ${String(tablesDiffer)} with tables that differ, ${String(unchecked)} unchecked. Natal calculations and the exported natal and harmonic chart tables were compared exactly; technique calculations (returns, progression, solar arc, horary) were compared by their result.`,
};

const nlReportWord: ReportWords = {
  natalVerified: 'Geboortehoroscoop-berekening en geëxporteerde tabellen geverifieerd.',
  techniqueVerified: 'Techniekberekening geverifieerd.',
  changed: 'gewijzigd',
  tablesDiffer: 'tabellen verschillen',
  unchecked: 'niet gecontroleerd: niets vastgelegd om te vergelijken',
  tables: { natalChart: 'geboortehoroscoop', harmonicCharts: 'harmonische horoscopen' },
  summary: (verified, changed, tablesDiffer, unchecked) =>
    `${String(verified)} geverifieerd, ${String(changed)} gewijzigd, ${String(tablesDiffer)} met tabellen die verschillen, ${String(unchecked)} niet gecontroleerd. Geboortehoroscoop-berekeningen en de geëxporteerde tabellen van de geboortehoroscoop en de harmonische horoscopen zijn exact vergeleken; techniekberekeningen (terugkeren, progressie, zonneboog, horarie) zijn op hun resultaat vergeleken.`,
};

const en = {
  heading: 'Preferences',
  intro: 'Durable settings for this account and this device, in one place.',
  // Card titles and the two-column row labels (#966). Each setting keeps the wording its control already had.
  cardInterface: 'Interface & display',
  cardSymbols: 'Symbol rendering',
  cardMotion: 'Motion & density',
  cardRulership: 'Rulership scheme',
  cardOrbs: 'Orb profiles & chart assignment',
  cardExport: 'Data export',
  cardImport: 'Import & diagnostics',
  languageTitle: 'Language',
  themeTitle: 'Theme',
  themeOptions: { system: 'System', light: 'Light', dark: 'Dark' },
  tablistLabel: 'Preferences sections',
  tabLabels: { appearance: 'Appearance & Accessibility', astrology: 'Astrology Defaults', data: 'Data & Privacy' },
  // What each tab's settings are stored as. Every one is saved in this browser and none is synced to an account yet,
  // so "This device" is the true scope for all of them (the guidelines' account scope waits for profile sync).
  scope: {
    appearance: 'This device. Saved in this browser, and not synced to your account.',
    astrology:
      'Saved with your account and synced to your other devices when you are signed in; saved in this browser when you are not.',
    data: 'This device. Nothing here is sent anywhere; a file you export or restore stays between you and this browser.',
  },
  languageLabel: 'Interface and interpretation-report language.',
  rulersSubtitle: 'Which planets rule which signs, wherever a ruler, dignity, or dispositor is shown.',
  chartSetupSubtitle:
    'House system, zodiac, orbs, and which points show — the starting point for people who have no chart settings of their own. Each person keeps their own settings, changed from that person’s chart screens with the same control.',
  chartSetupNeedsEngine: 'Chart setup needs the calculation engine, which is still loading.',
  themeLabel: 'Light, dark, or follow the system.',
  infoLabel: (title: string) => `About ${title}`,
  motionLabel: 'Motion',
  motionHint:
    'Reduce motion switches off transitions and smooth scrolling. Your system’s own setting is always respected as well.',
  motionOptions: { system: 'Follow the system', reduced: 'Reduce motion' },
  densityLabel: 'Density',
  densityHint: 'Compact tightens the spacing of forms and tables. Touch screens keep full-size controls either way.',
  densityOptions: { standard: 'Standard', compact: 'Compact' },
  exportEverythingHint: 'Export birth records, natal charts, and people data stored on this device.',
  exportEverything: 'Export JSON (Full)',
  exportPeopleCsv: 'Export CSV',
  exportPeopleAaf: 'Export AAF',
  exportPeopleAafName: 'the people list as AAF',
  exportAafSkipped: (count: number) =>
    `${String(count)} ${count === 1 ? 'person has' : 'people have'} no complete birth record and ${count === 1 ? 'was' : 'were'} left out: AAF needs a date and a place.`,
  restoreAafErrors: (count: number, first: string) =>
    `${String(count)} ${count === 1 ? 'record' : 'records'} in the AAF file could not be read and ${count === 1 ? 'was' : 'were'} skipped. First: ${first}`,
  restoreAafLine: (line: number, text: string) => `Line ${String(line)}: ${text}`,
  restoreAafProblem: (problem: AafProblem): string => {
    switch (problem.kind) {
      case 'field-count':
        return `#A93 has ${String(problem.found)} fields; the specification requires 7.`;
      case 'sex':
        return `#A93 sex field "${problem.value}" is not one of m, f, w, e, l or o.`;
      case 'date':
        return `#A93 date "${problem.value}" is not day.month.year.`;
      case 'time':
        return `#A93 civil time "${problem.value}" is not a clock time.`;
      case 'latitude':
        return `#B93 latitude "${problem.value}" is not readable.`;
      case 'longitude':
        return `#B93 longitude "${problem.value}" is not readable.`;
      case 'offset':
        return `#B93 Greenwich offset "${problem.value}" is not readable.`;
      case 'time-type':
        return `#B93 time type "${problem.value}" is not one the specification defines.`;
      case 'no-coordinates':
        return 'The record has no usable #B93 coordinates, so no chart can be cast from it.';
      case 'note-too-long':
        return `The note for ${problem.subject} is longer than the ${String(problem.limit)}-character note limit.`;
      case 'text-too-long':
        return `The ${problem.field} of ${problem.subject} is longer than the ${String(problem.limit)}-character limit.`;
    }
  },
  exportPreparing: (what: string) => `Preparing ${what}…`,
  exportDone: (what: string) => `${what} exported.`,
  exportFailed: (message: string) => `The export failed: ${message}`,
  exportNeedsEngine: 'The calculation engine is still loading.',
  exportNeedsStore: 'The local data store is not open yet.',
  exportEverythingName: 'everything',
  exportPeopleName: 'the people list',
  restoreHint:
    'Restore people from a full export made on this or another device, or import birth records from an AAF file made by another astrology program. Nothing is written until you review and confirm it.',
  restoreFromFile: 'Restore from File...',
  restorePreparing: 'Reading the file…',
  restoreFromFileName: (name: string) => `From ${name}`,
  restoreInvalidJson: 'This file is not valid JSON.',
  restoreInvalid: (error: ImportError): string => {
    switch (error.kind) {
      case 'wrong-format':
        return 'This file is not an Astraya export.';
      case 'wrong-version':
        return error.direction === 'older'
          ? `This file was exported by an older version of Astraya (version ${String(error.got)}) and can no longer be read.`
          : error.direction === 'newer'
            ? 'This file was exported by a newer version of Astraya and cannot be read here.'
            : "This file's version could not be recognised.";
      case 'malformed':
        return `This file is malformed at ${error.path}: ${error.reason}.`;
    }
  },
  restoreReadyToReview: 'Review the list below before applying.',
  restoreStaged: (
    newCount: number,
    updatedCount: number,
    unchangedCount: number,
    deletedLocallyCount: number,
  ): string =>
    `${String(newCount)} new, ${String(updatedCount)} updated, ${String(unchangedCount)} unchanged` +
    (deletedLocallyCount > 0
      ? `, ${String(deletedLocallyCount)} already deleted on this device (their data will update, but they will stay hidden under Deleted)`
      : '') +
    '. Nothing has been written yet.',
  restorePreviewHeading: 'What this restore would change',
  restoreNameColumn: 'Name',
  restoreStatusColumn: 'Status',
  restoreNoName: '(no name)',
  restoreStatusWord: {
    new: 'new',
    updated: 'updated',
    unchanged: 'unchanged',
    deletedLocally: 'deleted on this device',
  },
  restoreApply: 'Apply restore',
  restoreConfirmHeading: 'Restore from this file?',
  restoreConfirmButton: 'Restore now',
  restoreConfirm: (newCount: number, updatedCount: number, deletedLocallyCount: number, extra = ''): string => {
    const affected = updatedCount + deletedLocallyCount;
    const note =
      deletedLocallyCount > 0
        ? ` ${String(deletedLocallyCount)} of those ${deletedLocallyCount === 1 ? 'is' : 'are'} deleted on this device and will stay hidden under Deleted.`
        : '';
    return `This will add ${String(newCount)} new ${newCount === 1 ? 'person' : 'people'} and overwrite fields on ${String(affected)} existing ${affected === 1 ? 'person' : 'people'}.${note}${extra === '' ? '' : ` ${extra}`} Continue?`;
  },
  restoreResearchStaged: (research: ResearchPreview): string =>
    `Research: ${String(research.newSavedQueries)} new saved ${research.newSavedQueries === 1 ? 'query' : 'queries'}, ${String(research.newPins)} new ${research.newPins === 1 ? 'pin' : 'pins'}, ${String(research.newAnnotationRevisions)} new note ${research.newAnnotationRevisions === 1 ? 'version' : 'versions'}; ${String(research.alreadyHere)} already here (not changed)` +
    (research.deletedHere > 0 ? `, ${String(research.deletedHere)} deleted on this device (not brought back)` : '') +
    (research.erasedVersionsSkipped > 0
      ? `, ${String(research.erasedVersionsSkipped)} note ${research.erasedVersionsSkipped === 1 ? 'version' : 'versions'} you erased here (not brought back)`
      : '') +
    '.',
  restoreResearchAlso: (research: ResearchPreview): string =>
    `It also adds ${String(research.newSavedQueries)} saved ${research.newSavedQueries === 1 ? 'query' : 'queries'}, ${String(research.newPins)} ${research.newPins === 1 ? 'pin' : 'pins'} and ${String(research.newAnnotationRevisions)} note ${research.newAnnotationRevisions === 1 ? 'version' : 'versions'}.`,
  restoreResearchConfirm: (research: ResearchPreview): string =>
    `This will add ${String(research.newSavedQueries)} saved ${research.newSavedQueries === 1 ? 'query' : 'queries'}, ${String(research.newPins)} ${research.newPins === 1 ? 'pin' : 'pins'} and ${String(research.newAnnotationRevisions)} note ${research.newAnnotationRevisions === 1 ? 'version' : 'versions'}. No saved query or pin you already have is changed; note versions are added beside yours. Continue?`,
  restoreResearchApplied: (research: ResearchPreview): string =>
    `Added ${String(research.newSavedQueries)} saved ${research.newSavedQueries === 1 ? 'query' : 'queries'}, ${String(research.newPins)} ${research.newPins === 1 ? 'pin' : 'pins'} and ${String(research.newAnnotationRevisions)} note ${research.newAnnotationRevisions === 1 ? 'version' : 'versions'}.`,
  restoreNothingToApply: 'Nothing in this file differs from what is already here.',
  restoreApplying: 'Applying the restore…',
  restoreApplied: (newCount: number, updatedCount: number, deletedLocallyCount: number): string =>
    `Restore applied: ${String(newCount)} new, ${String(updatedCount + deletedLocallyCount)} updated.`,
  restoreFailed: (message: string): string => `The restore failed: ${message}`,
  horaryQuestionsLabel: 'Include question text',
  horaryQuestionsHelp:
    'Each question is confidential. Question text is left out of the export unless this is ticked. The judgments themselves are always included.',
  horaryQuestionsExcluded: (count: number): string =>
    `The question text of ${String(count)} saved ${count === 1 ? 'judgment was' : 'judgments were'} left out, because the question text option is off.`,
  horaryUnreadableLeftOut: (count: number): string =>
    `${String(count)} saved ${count === 1 ? 'judgment' : 'judgments'} could not be read exactly by this version and ${count === 1 ? 'was' : 'were'} left out.`,
  restoreHoraryStaged: (horary: HoraryRestorePreview): string =>
    `Saved judgments: ${String(horary.newJudgments)} new, ${String(horary.alreadyHere)} already here (not changed), ${String(horary.deletedHere)} deleted here (not brought back), ${String(horary.skippedVersion1)} skipped (version 1), ${String(horary.skippedFutureVersion)} skipped (newer version), ${String(horary.skippedReasonChanged)} skipped (changed reason).`,
  restoreHoraryConfirm: (count: number): string =>
    `This will add ${String(count)} saved ${count === 1 ? 'judgment' : 'judgments'}.`,
  restoreHoraryAlso: (count: number): string =>
    `It also adds ${String(count)} saved ${count === 1 ? 'judgment' : 'judgments'}.`,
  restoreHoraryApplied: (count: number): string =>
    `Added ${String(count)} saved ${count === 1 ? 'judgment' : 'judgments'}.`,
  checkHint:
    'Check whether a full export’s recorded natal calculations still reproduce on this device’s current engine and data — useful after an app, ephemeris, or timezone-database update. Nothing is written; this only reads the file.',
  checkFromFile: 'Check Calculation File...',
  checkPreparing: 'Reading and checking the file…',
  checkResultsHeading: 'What this file’s calculations check against',
  checkResultColumn: 'Result',
  checkResult: (outcome: CalculationCheckOutcome): string =>
    formatCheckResult(outcome, enCheckOutcomeWord, enProvenanceFieldWord, enCheckScopeWord),
  checkTechniqueResult: (outcome: CalculationCheckOutcome): string =>
    formatTechniqueResult(outcome, enCheckOutcomeWord, enProvenanceFieldWord, enCheckScopeWord),
  checkTechniqueRow: (name: string, technique: TechniqueKind): string =>
    formatTechniqueRow(name, technique, enCheckScopeWord),
  checkStaged: (
    verified: number,
    changed: number,
    inconsistent: number,
    noArtifact: number,
    error: number,
    withTechniques = false,
  ): string =>
    `${String(verified)} verified, ${String(changed)} changed, ${String(inconsistent)} inconsistent, ${String(noArtifact)} with no calculation to check, ${String(error)} could not be checked. ${withTechniques ? enCheckScopeWord.summaryWithTechniques : 'Only natal calculations were checked; the exported chart tables were not compared.'}`,
  checkReportResult: (outcome: ExportCheckOutcome, isTechnique: boolean): string =>
    formatReportResult(outcome, isTechnique, enReportWord, enProvenanceFieldWord),
  checkReportStaged: (verified: number, changed: number, tablesDiffer: number, unchecked: number): string =>
    enReportWord.summary(verified, changed, tablesDiffer, unchecked),
  checkFailed: (message: string): string => `The check failed: ${message}`,
};

const nl: typeof en = {
  heading: 'Voorkeuren',
  intro: 'Blijvende instellingen voor dit account en dit apparaat, op één plek.',
  cardInterface: 'Interface & weergave',
  cardSymbols: 'Weergave van symbolen',
  cardMotion: 'Beweging & dichtheid',
  cardRulership: 'Heerserschema',
  cardOrbs: 'Orbprofielen & koppeling per horoscoop',
  cardExport: 'Gegevens exporteren',
  cardImport: 'Importeren & diagnose',
  languageTitle: 'Taal',
  themeTitle: 'Thema',
  themeOptions: { system: 'Systeem', light: 'Licht', dark: 'Donker' },
  tablistLabel: 'Onderdelen van de voorkeuren',
  tabLabels: {
    appearance: 'Weergave & toegankelijkheid',
    astrology: 'Astrologische standaardinstellingen',
    data: 'Gegevens & privacy',
  },
  scope: {
    appearance: 'Dit apparaat. Opgeslagen in deze browser en niet gesynchroniseerd met je account.',
    astrology:
      'Bewaard bij je account en gesynchroniseerd naar je andere apparaten als je bent ingelogd; bewaard in deze browser als je dat niet bent.',
    data: 'Dit apparaat. Niets hier wordt ergens naartoe gestuurd; een bestand dat je exporteert of terugzet blijft tussen jou en deze browser.',
  },
  languageLabel: 'Taal van de interface en het interpretatierapport.',
  rulersSubtitle:
    'Welke planeten welke tekens heersen, overal waar een heerser, waardigheid of dispositor wordt getoond.',
  chartSetupSubtitle:
    'Huizensysteem, dierenriem, orbs en welke punten worden getoond — het startpunt voor personen die nog geen eigen horoscoopinstellingen hebben. Elke persoon houdt eigen instellingen, die je wijzigt op de horoscoopschermen van die persoon met dezelfde bediening.',
  chartSetupNeedsEngine: 'Horoscoopinstellingen hebben de rekenmachine nodig, die nog wordt geladen.',
  themeLabel: 'Licht, donker, of het systeem volgen.',
  infoLabel: (title: string) => `Over ${title}`,
  motionLabel: 'Beweging',
  motionHint:
    'Minder beweging zet overgangen en vloeiend scrollen uit. De instelling van je systeem wordt altijd ook gerespecteerd.',
  motionOptions: { system: 'Het systeem volgen', reduced: 'Minder beweging' },
  densityLabel: 'Dichtheid',
  densityHint:
    'Compact maakt formulieren en tabellen krapper. Aanraakschermen houden in beide gevallen volledige bedieningselementen.',
  densityOptions: { standard: 'Standaard', compact: 'Compact' },
  exportEverythingHint:
    'Exporteer geboortegegevens, geboortehoroscopen en gegevens van personen die op dit apparaat zijn opgeslagen.',
  exportEverything: 'JSON exporteren (volledig)',
  exportPeopleCsv: 'CSV exporteren',
  exportPeopleAaf: 'AAF exporteren',
  exportPeopleAafName: 'de personenlijst als AAF',
  exportAafSkipped: (count: number) =>
    `${String(count)} ${count === 1 ? 'persoon heeft' : 'personen hebben'} geen volledige geboortegegevens en ${count === 1 ? 'is' : 'zijn'} weggelaten: AAF heeft een datum en een plaats nodig.`,
  restoreAafErrors: (count: number, first: string) =>
    `${String(count)} ${count === 1 ? 'record' : 'records'} in het AAF-bestand ${count === 1 ? 'kon' : 'konden'} niet worden gelezen en ${count === 1 ? 'is' : 'zijn'} overgeslagen. Eerste: ${first}`,
  restoreAafLine: (line: number, text: string) => `Regel ${String(line)}: ${text}`,
  restoreAafProblem: (problem: AafProblem): string => {
    switch (problem.kind) {
      case 'field-count':
        return `#A93 heeft ${String(problem.found)} velden; de specificatie vereist er 7.`;
      case 'sex':
        return `Het geslachtsveld "${problem.value}" in #A93 is niet een van m, f, w, e, l of o.`;
      case 'date':
        return `De datum "${problem.value}" in #A93 is niet dag.maand.jaar.`;
      case 'time':
        return `De burgerlijke tijd "${problem.value}" in #A93 is geen kloktijd.`;
      case 'latitude':
        return `De breedtegraad "${problem.value}" in #B93 is niet leesbaar.`;
      case 'longitude':
        return `De lengtegraad "${problem.value}" in #B93 is niet leesbaar.`;
      case 'offset':
        return `Het verschil met Greenwich "${problem.value}" in #B93 is niet leesbaar.`;
      case 'time-type':
        return `Het tijdtype "${problem.value}" in #B93 komt niet voor in de specificatie.`;
      case 'no-coordinates':
        return 'Het record heeft geen bruikbare #B93-coördinaten, dus er kan geen horoscoop van worden getrokken.';
      case 'note-too-long':
        return `De notitie bij ${problem.subject} is langer dan de notitielimiet van ${String(problem.limit)} tekens.`;
      case 'text-too-long':
        return `De ${problem.field === 'name' ? 'naam' : 'plaats'} van ${problem.subject} is langer dan de limiet van ${String(problem.limit)} tekens.`;
    }
  },
  exportPreparing: (what: string) => `${what} voorbereiden…`,
  exportDone: (what: string) => `${what} geëxporteerd.`,
  exportFailed: (message: string) => `De export is mislukt: ${message}`,
  exportNeedsEngine: 'De rekenmotor wordt nog geladen.',
  exportNeedsStore: 'De lokale gegevensopslag is nog niet geopend.',
  exportEverythingName: 'alles',
  exportPeopleName: 'de personenlijst',
  restoreHint:
    'Herstel personen uit een volledige export, gemaakt op dit of een ander apparaat, of importeer geboortegegevens uit een AAF-bestand van een ander astrologieprogramma. Er wordt niets geschreven voordat je het hebt bekeken en bevestigd.',
  restoreFromFile: 'Herstellen uit bestand...',
  restorePreparing: 'Bestand wordt gelezen…',
  restoreFromFileName: (name: string) => `Uit ${name}`,
  restoreInvalidJson: 'Dit bestand is geen geldige JSON.',
  restoreInvalid: (error: ImportError): string => {
    switch (error.kind) {
      case 'wrong-format':
        return 'Dit bestand is geen Astraya-export.';
      case 'wrong-version':
        return error.direction === 'older'
          ? `Dit bestand is geëxporteerd door een oudere versie van Astraya (versie ${String(error.got)}) en kan niet meer worden gelezen.`
          : error.direction === 'newer'
            ? 'Dit bestand is geëxporteerd door een nieuwere versie van Astraya en kan hier niet worden gelezen.'
            : 'De versie van dit bestand kon niet worden herkend.';
      case 'malformed':
        return `Dit bestand is onjuist bij ${error.path}: ${error.reason}.`;
    }
  },
  restoreReadyToReview: 'Bekijk de lijst hieronder voordat je het toepast.',
  restoreStaged: (
    newCount: number,
    updatedCount: number,
    unchangedCount: number,
    deletedLocallyCount: number,
  ): string =>
    `${String(newCount)} nieuw, ${String(updatedCount)} bijgewerkt, ${String(unchangedCount)} ongewijzigd` +
    (deletedLocallyCount > 0
      ? `, ${String(deletedLocallyCount)} al verwijderd op dit apparaat (hun gegevens worden bijgewerkt, maar ze blijven verborgen onder Verwijderd)`
      : '') +
    '. Er is nog niets geschreven.',
  restorePreviewHeading: 'Wat dit herstel zou wijzigen',
  restoreNameColumn: 'Naam',
  restoreStatusColumn: 'Status',
  restoreNoName: '(geen naam)',
  restoreStatusWord: {
    new: 'nieuw',
    updated: 'bijgewerkt',
    unchanged: 'ongewijzigd',
    deletedLocally: 'verwijderd op dit apparaat',
  },
  restoreApply: 'Herstel toepassen',
  restoreConfirmHeading: 'Herstellen uit dit bestand?',
  restoreConfirmButton: 'Nu herstellen',
  restoreConfirm: (newCount: number, updatedCount: number, deletedLocallyCount: number, extra?: string): string => {
    const affected = updatedCount + deletedLocallyCount;
    const note =
      deletedLocallyCount > 0
        ? ` Daarvan ${deletedLocallyCount === 1 ? 'is er 1' : `zijn er ${String(deletedLocallyCount)}`} verwijderd op dit apparaat en blijven verborgen onder Verwijderd.`
        : '';
    return `Dit voegt ${String(newCount)} nieuwe ${newCount === 1 ? 'persoon' : 'personen'} toe en overschrijft velden van ${String(affected)} bestaande ${affected === 1 ? 'persoon' : 'personen'}.${note}${extra === undefined || extra === '' ? '' : ` ${extra}`} Doorgaan?`;
  },
  restoreResearchStaged: (research: ResearchPreview): string =>
    `Onderzoek: ${String(research.newSavedQueries)} ${research.newSavedQueries === 1 ? 'nieuwe opgeslagen zoekopdracht' : 'nieuwe opgeslagen zoekopdrachten'}, ${String(research.newPins)} ${research.newPins === 1 ? 'nieuwe pin' : 'nieuwe pins'}, ${String(research.newAnnotationRevisions)} ${research.newAnnotationRevisions === 1 ? 'nieuwe notitieversie' : 'nieuwe notitieversies'}; ${String(research.alreadyHere)} al aanwezig (niet gewijzigd)` +
    (research.deletedHere > 0
      ? `, ${String(research.deletedHere)} verwijderd op dit apparaat (niet teruggebracht)`
      : '') +
    (research.erasedVersionsSkipped > 0
      ? `, ${String(research.erasedVersionsSkipped)} ${research.erasedVersionsSkipped === 1 ? 'notitieversie' : 'notitieversies'} die je hier hebt gewist (niet teruggebracht)`
      : '') +
    '.',
  restoreResearchAlso: (research: ResearchPreview): string =>
    `Het voegt ook ${String(research.newSavedQueries)} ${research.newSavedQueries === 1 ? 'opgeslagen zoekopdracht' : 'opgeslagen zoekopdrachten'}, ${String(research.newPins)} ${research.newPins === 1 ? 'pin' : 'pins'} en ${String(research.newAnnotationRevisions)} ${research.newAnnotationRevisions === 1 ? 'notitieversie' : 'notitieversies'} toe.`,
  restoreResearchConfirm: (research: ResearchPreview): string =>
    `Dit voegt ${String(research.newSavedQueries)} ${research.newSavedQueries === 1 ? 'opgeslagen zoekopdracht' : 'opgeslagen zoekopdrachten'}, ${String(research.newPins)} ${research.newPins === 1 ? 'pin' : 'pins'} en ${String(research.newAnnotationRevisions)} ${research.newAnnotationRevisions === 1 ? 'notitieversie' : 'notitieversies'} toe. Geen opgeslagen zoekopdracht of pin die je al hebt wordt gewijzigd; notitieversies komen naast de jouwe. Doorgaan?`,
  restoreResearchApplied: (research: ResearchPreview): string =>
    `Toegevoegd: ${String(research.newSavedQueries)} ${research.newSavedQueries === 1 ? 'opgeslagen zoekopdracht' : 'opgeslagen zoekopdrachten'}, ${String(research.newPins)} ${research.newPins === 1 ? 'pin' : 'pins'} en ${String(research.newAnnotationRevisions)} ${research.newAnnotationRevisions === 1 ? 'notitieversie' : 'notitieversies'}.`,
  restoreNothingToApply: 'Niets in dit bestand verschilt van wat hier al staat.',
  restoreApplying: 'Herstel wordt toegepast…',
  restoreApplied: (newCount: number, updatedCount: number, deletedLocallyCount: number): string =>
    `Herstel toegepast: ${String(newCount)} nieuw, ${String(updatedCount + deletedLocallyCount)} bijgewerkt.`,
  restoreFailed: (message: string): string => `Het herstellen is mislukt: ${message}`,
  horaryQuestionsLabel: 'Vraagtekst meenemen',
  horaryQuestionsHelp:
    'Elke vraag is vertrouwelijk. De vraagtekst wordt niet in de export opgenomen tenzij dit is aangevinkt. De oordelen zelf worden altijd meegenomen.',
  horaryQuestionsExcluded: (count: number): string =>
    `De vraagtekst van ${String(count)} ${count === 1 ? 'opgeslagen oordeel is' : 'opgeslagen oordelen zijn'} weggelaten, omdat de optie vraagtekst uit staat.`,
  horaryUnreadableLeftOut: (count: number): string =>
    `${String(count)} ${count === 1 ? 'opgeslagen oordeel' : 'opgeslagen oordelen'} kon${count === 1 ? '' : 'den'} door deze versie niet exact worden gelezen en ${count === 1 ? 'is' : 'zijn'} weggelaten.`,
  restoreHoraryStaged: (horary: HoraryRestorePreview): string =>
    `Opgeslagen oordelen: ${String(horary.newJudgments)} nieuw, ${String(horary.alreadyHere)} al hier (niet gewijzigd), ${String(horary.deletedHere)} verwijderd op dit apparaat (niet teruggehaald), ${String(horary.skippedVersion1)} overgeslagen (versie 1), ${String(horary.skippedFutureVersion)} overgeslagen (nieuwere versie), ${String(horary.skippedReasonChanged)} overgeslagen (gewijzigde reden).`,
  restoreHoraryConfirm: (count: number): string =>
    `Dit voegt ${String(count)} ${count === 1 ? 'opgeslagen oordeel' : 'opgeslagen oordelen'} toe.`,
  restoreHoraryAlso: (count: number): string =>
    `Het voegt ook ${String(count)} ${count === 1 ? 'opgeslagen oordeel' : 'opgeslagen oordelen'} toe.`,
  restoreHoraryApplied: (count: number): string =>
    `${String(count)} ${count === 1 ? 'opgeslagen oordeel' : 'opgeslagen oordelen'} toegevoegd.`,
  checkHint:
    'Controleer of de geboortehoroscoop-berekeningen uit een volledige export nog hetzelfde resultaat geven met de huidige rekenmachine en gegevens van dit apparaat — nuttig na een update van de app, de ephemeris of de tijdzonedatabase. Er wordt niets geschreven; dit leest alleen het bestand.',
  checkFromFile: 'Berekeningsbestand controleren...',
  checkPreparing: 'Bestand wordt gelezen en gecontroleerd…',
  checkResultsHeading: 'Waartegen de berekeningen uit dit bestand zijn gecontroleerd',
  checkResultColumn: 'Resultaat',
  checkResult: (outcome: CalculationCheckOutcome): string =>
    formatCheckResult(outcome, nlCheckOutcomeWord, nlProvenanceFieldWord, nlCheckScopeWord),
  checkTechniqueResult: (outcome: CalculationCheckOutcome): string =>
    formatTechniqueResult(outcome, nlCheckOutcomeWord, nlProvenanceFieldWord, nlCheckScopeWord),
  checkTechniqueRow: (name: string, technique: TechniqueKind): string =>
    formatTechniqueRow(name, technique, nlCheckScopeWord),
  checkStaged: (
    verified: number,
    changed: number,
    inconsistent: number,
    noArtifact: number,
    error: number,
    withTechniques?: boolean,
  ): string =>
    `${String(verified)} geverifieerd, ${String(changed)} gewijzigd, ${String(inconsistent)} inconsistent, ${String(noArtifact)} zonder berekening om te controleren, ${String(error)} konden niet worden gecontroleerd. ${withTechniques === true ? nlCheckScopeWord.summaryWithTechniques : 'Alleen geboortehoroscoop-berekeningen zijn gecontroleerd; de geëxporteerde horoscooptabellen zijn niet vergeleken.'}`,
  checkReportResult: (outcome: ExportCheckOutcome, isTechnique: boolean): string =>
    formatReportResult(outcome, isTechnique, nlReportWord, nlProvenanceFieldWord),
  checkReportStaged: (verified: number, changed: number, tablesDiffer: number, unchecked: number): string =>
    nlReportWord.summary(verified, changed, tablesDiffer, unchecked),
  checkFailed: (message: string): string => `De controle is mislukt: ${message}`,
};

export const preferencesViewMessages = { en, nl };
