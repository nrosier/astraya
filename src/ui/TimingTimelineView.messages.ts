/**
 * @module TimingTimelineView.messages
 * @purpose English/Dutch labels for the timing timeline screen.
 * @conventions Co-located `{ en, nl }` catalogue with exact locale-key parity.
 * @exports timingTimelineViewMessages
 */
const en = {
  fallback: 'Timing Timeline',
  heading: (name: string) => `${name}'s Timing Timeline`,
  hint: 'One shared date axis for zodiacal releasing, firdaria, profections, progressions, directions, transits, and forecast events. Period bars are active across their shown range; contacts mark an exact or selected date.',
  source:
    'Sources: Vettius Valens, Anthology IV (zodiacal releasing); al-Qabisi, Introduction to Traditional Astrology, VII.3 (firdaria periods).',
  asOfLabel: 'Centre date',
  nowLabel: 'Now',
  hintInfoLabel: 'About the timing timeline',
  rangeLabel: 'Range',
  rangeYears: (years: string) => `${years}Y`,
  rowLabel: (track: string, count: number) => `${track}: ${String(count)} ${count === 1 ? 'event' : 'events'}`,
  targetLine: (date: string) => `The vertical line marks the centre date, ${date}.`,
  /** When the planetary hour line is read (#2019): the timeline's centre moment, noon UT. */
  centreMoment: (date: string) => `12:00 UT on ${date}`,
  searchLabel: 'Search the events',
  noMatches: 'No event matches that search.',
  tableCaption: 'Timing events',
  columnTrack: 'Technique',
  columnEvent: 'Event',
  columnStart: 'Start',
  columnEnd: 'End',
  filterLegend: 'Techniques shown',
  /** The toolbar button that opens the technique filter, with how many techniques are shown (#1442). */
  techniquesButton: (count: number) => `Techniques (${String(count)})`,
  /** Shown under the timeline while a user-defined ayanamsa keeps the rigid angle shift for progressions (#1935). */
  progressedAnglesRigidNote:
    'A user-defined ayanamsa keeps the older rigid angle shift for progressed angles until the engine supports it (#1964).',
  bodiesLabel: 'Bodies',
  bodiesNote: 'Applies to events that name a body. Zodiacal releasing, firdaria and profections stay.',
  bodyGroups: { all: 'All', major: 'Major planets', minor: 'Asteroids and Lilith' },
  calculating: 'Building timing timeline…',
  updating: 'Updating the timeline…',
  error: (message: string) => `Could not build the timeline: ${message}`,
  notComplete: (name: string) => `${name} needs complete birth details before timing techniques can be calculated.`,
  personPageLink: 'birth record',
  axis: (start: string, end: string) => `Shared date axis: ${start} to ${end}`,
  noEvents: 'No timing events fall in this window.',
  /** Under a track: the convention it follows, where there is more than one in use (#677). */
  trackNotes: {
    profections:
      'A profected year runs from one birthday to the next, at the local time of birth; its months are twelve equal parts of that year.',
    'primary-directions':
      'Primary directions are always calculated in the tropical zodiac with Placidus houses, whatever this person’s settings.',
  } as Partial<Record<string, string>>,
  range: (start: string, end: string) => `${start} to ${end}`,
  /** An orb window (#1401): enters the orb, is exact, leaves the orb. */
  bandLabel: (count: number) => `${String(count)} forecast transits in this row. The table below lists each one.`,
  orbWindow: (entry: string, exact: string, exit: string) =>
    `enters the orb ${entry}, exact ${exact}, leaves the orb ${exit}`,
  /** Which pass through the point a transit is (#1401), counting direct and retrograde passes in date order. */
  passOf: (number: number, count: number) => `pass ${String(number)} of ${String(count)}`,
  passShort: (number: number, count: number) => `${String(number)}/${String(count)}`,
  releasing: (lot: string, sign: string, ruler: string) => `From ${lot}: ${sign}, ruled by ${ruler}`,
  releasingLevel2: (lot: string, sign: string, ruler: string) => `From ${lot}, L2: ${sign}, ruled by ${ruler}`,
  /** The lots keep their English names in Dutch, like the Part of Fortune elsewhere (no vetted Dutch terms). */
  lots: { fortune: 'Fortune', spirit: 'Spirit' },
  loosingOfBond: 'loosing of the bond',
  profection: (sign: string, house: string) => `${sign}, ${house} house`,
  aspect: (from: string, aspect: string, to: string) => `${from} ${aspect} ${to}`,
  stationRetrograde: (body: string) => `${body} turns retrograde`,
  stationDirect: (body: string) => `${body} turns direct`,
  returns: {
    'solar-return': 'Solar return',
    demibirthday: 'Demibirthday',
    'progressed-lunar-return': 'Progressed lunar return',
    'lunar-return': 'Lunar return',
  },
  /** Names the shared body catalogue does not have: firdaria's nodes and the two lower angles of a primary direction. */
  extraNames: { northNode: 'North Node', southNode: 'South Node', dsc: 'Descendant', ic: 'Imum Coeli' },
  tracks: {
    'zodiacal-releasing': 'Zodiacal releasing',
    firdaria: 'Firdaria',
    profections: 'Profections',
    'primary-directions': 'Primary directions (Placidus)',
    'secondary-progression': 'Secondary progressions',
    'solar-arc': 'Solar arc directions',
    transit: 'Transits',
    'periodic-transit': 'Forecast events',
  },
};

const nl = {
  fallback: 'Tijdlijn',
  heading: (name) => `Tijdlijn van ${name}`,
  hint: 'Eén gedeelde datumas voor zodiacale releasing, firdaria, profecties, progressies, directies, transits en voorspellingsevenementen. Periodebalken zijn actief binnen hun bereik; contacten markeren een exacte of gekozen datum.',
  source:
    'Bronnen: Vettius Valens, Anthology IV (zodiacale releasing); al-Qabisi, Introduction to Traditional Astrology, VII.3 (firdaria-perioden).',
  asOfLabel: 'Middendatum',
  nowLabel: 'Nu',
  hintInfoLabel: 'Over de tijdlijn',
  rangeLabel: 'Bereik',
  rangeYears: (years) => `${years}J`,
  rowLabel: (track, count) => `${track}: ${String(count)} ${count === 1 ? 'gebeurtenis' : 'gebeurtenissen'}`,
  targetLine: (date) => `De verticale lijn markeert de middendatum, ${date}.`,
  centreMoment: (date) => `12:00 UT op ${date}`,
  searchLabel: 'Zoek in de gebeurtenissen',
  noMatches: 'Geen gebeurtenis past bij die zoekopdracht.',
  tableCaption: 'Tijdgebeurtenissen',
  columnTrack: 'Techniek',
  columnEvent: 'Gebeurtenis',
  columnStart: 'Begin',
  columnEnd: 'Einde',
  filterLegend: 'Getoonde technieken',
  techniquesButton: (count) => `Technieken (${String(count)})`,
  progressedAnglesRigidNote:
    'Bij een zelfgedefinieerde ayanamsa blijft voor geprogresseerde hoeken de oudere vaste verschuiving gelden tot de engine dit ondersteunt (#1964).',
  bodiesLabel: 'Lichamen',
  bodiesNote: 'Geldt voor gebeurtenissen met een lichaam. Zodiacal releasing, firdaria en profecties blijven.',
  bodyGroups: { all: 'Alle', major: 'Hoofdplaneten', minor: 'Asteroïden en Lilith' },
  calculating: 'Tijdlijn wordt opgebouwd…',
  updating: 'Tijdlijn wordt bijgewerkt…',
  error: (message) => `De tijdlijn kon niet worden opgebouwd: ${message}`,
  notComplete: (name) =>
    `${name} heeft volledige geboortegegevens nodig voordat tijdtechnieken kunnen worden berekend.`,
  personPageLink: 'geboortegegevens',
  axis: (start, end) => `Gedeelde datumas: ${start} tot ${end}`,
  noEvents: 'Er vallen geen tijdgebeurtenissen binnen dit venster.',
  trackNotes: {
    profections:
      'Een geprofecteerd jaar loopt van verjaardag tot verjaardag, op de lokale geboortetijd; de maanden zijn twaalf gelijke delen van dat jaar.',
    'primary-directions':
      'Primaire directies worden altijd berekend in de tropische dierenriem met Placidus-huizen, ongeacht de instellingen van deze persoon.',
  },
  range: (start, end) => `${start} tot ${end}`,
  bandLabel: (count) => `${String(count)} voorspelde transiten in deze rij. De tabel hieronder toont elk ervan.`,
  orbWindow: (entry, exact, exit) => `komt in de orb ${entry}, exact ${exact}, verlaat de orb ${exit}`,
  passOf: (number, count) => `passage ${String(number)} van ${String(count)}`,
  passShort: (number, count) => `${String(number)}/${String(count)}`,
  releasing: (lot, sign, ruler) => `Vanaf ${lot}: ${sign}, met als heerser ${ruler}`,
  releasingLevel2: (lot, sign, ruler) => `Vanaf ${lot}, L2: ${sign}, met als heerser ${ruler}`,
  lots: { fortune: 'Fortune', spirit: 'Spirit' },
  loosingOfBond: 'loosing of the bond',
  profection: (sign, house) => `${sign}, ${house} huis`,
  aspect: (from, aspect, to) => `${from} ${aspect} ${to}`,
  stationRetrograde: (body) => `${body} wordt retrograde`,
  stationDirect: (body) => `${body} wordt direct`,
  returns: {
    'solar-return': 'Solar return',
    demibirthday: 'Demibirthday',
    'progressed-lunar-return': 'Progressed lunar return',
    'lunar-return': 'Lunar return',
  },
  extraNames: {
    northNode: 'Noordelijke Maansknoop',
    southNode: 'Zuidelijke Maansknoop',
    dsc: 'Descendant',
    ic: 'Imum Coeli',
  },
  tracks: {
    'zodiacal-releasing': 'Zodiacale releasing',
    firdaria: 'Firdaria',
    profections: 'Profecties',
    'primary-directions': 'Primaire directies (Placidus)',
    'secondary-progression': 'Secundaire progressies',
    'solar-arc': 'Solar arc-directies',
    transit: 'Transits',
    'periodic-transit': 'Voorspellingsevenementen',
  },
} satisfies typeof en;

export const timingTimelineViewMessages = { en, nl };
