/**
 * Message catalogue for `ChartView.tsx` (#158).
 */
/**
 * @module ChartView.messages
 * @purpose English/Dutch i18n strings for the natal chart screen: table column labels, chart-shape/lunar-phase/sect wording, export labels, and share-link text.
 * @conventions Co-located i18n file exporting `{ en, nl }`, consumed by ChartView.tsx via `useMessages(chartViewMessages)`; `nl` is typed as `typeof en`.
 * @exports chartViewMessages
 */
import type { HermeticLotKey } from '../domain/hermetic-lots.js';

const en = {
  signLabel: 'Sign',
  degLabel: 'Deg',
  minLabel: 'Min',
  secLabel: 'Sec',
  houseLabel: 'House',
  speedLabel: 'Speed',
  rxLabel: 'Rx',
  symbolLabel: 'Symbol',
  bodyLabel: 'Body',
  angleLabel: 'Angle',
  bodyALabel: 'Body A',
  aspectLabel: 'Aspect',
  bodyBLabel: 'Body B',
  orbLabel: 'Orb',
  applyingLabel: 'State',
  applying: 'Applying',
  separating: 'Separating',
  exact: 'Exact',
  indeterminate: 'Indeterminate',
  rulerLabel: 'Ruler',
  exaltedLabel: 'Exalted',
  detrimentLabel: 'Detriment',
  fallLabel: 'Fall',
  pointLabel: 'Point',
  anareticLabel: 'Anaretic',
  outOfBoundsLabel: 'OOB',
  triplicityLabel: 'Triplicity',
  boundLabel: 'Bound',
  faceLabel: 'Face',
  dignityPointsLabel: 'Points',
  peregrineLabel: 'Peregrine',
  chainLabel: 'Chain',
  finalDispositorLabel: 'Final dispositor',
  mutualReceptionLabel: 'Mutual reception',
  cycleLabel: 'Cycle',
  contactLabel: 'Contact',
  kindLabel: 'Kind',
  starLabel: 'Star',
  columnDesignation: 'Designation',
  columnSourceVersion: 'Source version',
  sourceVersionCell: (hash: string) => `SHA-256 ${hash}`,
  parallel: 'Parallel',
  contraparallel: 'Contraparallel',
  antiscion: 'Antiscion',
  contraAntiscion: 'Contra-antiscion',

  // Tooltips for table column headers
  declinationKindTooltip:
    'Parallel: bodies with the same declination; Contraparallel: bodies with equal but opposite declinations',
  antisciaKindTooltip:
    'Antiscion: reflected across Cancer-Leo axis; Contraantiscion: reflected across Aries-Libra axis',
  applyingTooltip:
    'Applying: bodies moving toward exact aspect; Separating: bodies moving away from exact aspect; Exact: the aspect is exactly made; Indeterminate: both bodies move at the same speed, so the aspect neither applies nor separates',
  speedTooltip:
    'How many degrees this body moves per day — faster near perigee/perihelion, slower (or negative) near a retrograde turn',
  retrogradeTooltip:
    'Retrograde (℞): the body appears to move backward through the zodiac from Earth, a visual effect of relative orbital speed, not an actual reversal',
  aspectTooltip:
    'The angular relationship between two bodies — this table includes minor aspects alongside the major ones (conjunction, sextile, square, trine, opposition)',
  starTooltip:
    'A fixed star conjunct a planet or angle, within a tight orb — traditionally read as lending that star’s own character to the point it touches',
  derivedPointTooltip:
    'A point calculated from other positions rather than observed directly — e.g. the Part of Fortune, combining the Sun, Moon and Ascendant',
  lotFormulaLabel: 'Formula',
  lotFormulaTooltip:
    'The lot’s own formula (#550): day-chart operand order, then night-chart (the two always reverse here) — blank for the midpoints, which have no lot formula of their own.',
  rulerTooltip: 'Ruler (domicile): the planet is in the sign it rules — its own sign, where it is strongest',
  exaltedTooltip:
    'Exalted: the planet is in a sign where it is especially strengthened, second only to its own rulership',
  detrimentTooltip: 'Detriment: the planet is in the sign opposite the one it rules, where it is weakened',
  fallTooltip: 'Fall: the planet is in the sign opposite its exaltation, where it is most weakened',
  triplicityTooltip:
    'Triplicity: an essential dignity assigned by element (fire, earth, air, water) and by day/night sect, from the Dorothean table. For water signs Lilly gives Mars by day and by night; Astraya uses the Dorothean rulers (Venus by day, Mars by night).',
  boundTooltip:
    'Bound (term): a classical subdivision of the sign into unequal segments, each ruled by a different planet',
  faceTooltip: 'Face (decan): a 10° third of the sign, ruled by a planet in a fixed rotating order',
  peregrineTooltip:
    'Peregrine: the planet holds none of the essential dignities in this sign — no rulership, exaltation, triplicity, bound or face',

  positionsCaption: 'Positions',
  housesCaption: 'Houses',
  anglesCaption: 'Angles',
  aspectsCaption: 'Aspects',
  dignitiesCaption: 'Dignities',
  derivedPointsCaption: 'Derived points',
  hermeticLotsCaption: 'Hermetic lots',
  hermeticLotNames: {
    'lot-of-eros': 'Lot of Eros',
    'lot-of-necessity': 'Lot of Necessity',
    'lot-of-courage': 'Lot of Courage',
    'lot-of-victory': 'Lot of Victory',
    'lot-of-nemesis': 'Lot of Nemesis',
  } satisfies Readonly<Record<HermeticLotKey, string>>,
  dispositorsCaption: 'Dispositors',
  dispositorsTooltip:
    "A dispositor is the ruler of a planet's sign. The planetary chain traces each ruler forward until it circles back on itself or reaches a final dispositor. Use this to find rulership cycles and understand what each planet depends on.",
  dispositorsTooltipLabel: 'About dispositors',
  conditionCaption: 'Condition',
  conditionTooltip:
    "A traditional planet's condition, the standard first read of a traditional chart alongside dignity above: sect alignment (of/contrary to the chart's own day or night sect), angularity (angular/succedent/cadent house), hayz (of sect, on its own side of the horizon, in a sign of its own gender), motion, besiegement (hemmed in by Mars and Saturn), and solar phase/proximity (oriental or occidental, cazimi, combust, or under the beams).",
  conditionTooltipLabel: 'About condition',
  sectAlignmentLabel: 'Sect',
  sectAlignmentTooltip:
    "Whether this planet is of the chart's own day/night sect, contrary to it, or (Mercury) neutral to either.",
  ofSect: 'Of sect',
  contraSect: 'Contrary',
  sectNeutral: 'Neutral',
  angularityLabel: 'Angularity',
  angularityTooltip: 'Angular (1st/4th/7th/10th house), succedent (2nd/5th/8th/11th), or cadent (3rd/6th/9th/12th).',
  angular: 'Angular',
  succedent: 'Succedent',
  cadent: 'Cadent',
  motionLabel: 'Motion',
  directLabel: 'Direct',
  retrogradeLabel: 'Retrograde',
  stationaryLabel: 'Stationary',
  stationaryFirstLabel: 'Stationary (1st station)',
  stationarySecondLabel: 'Stationary (2nd station)',
  stationFirstMarker: 'St.1',
  stationSecondMarker: 'St.2',
  stationMarker: 'St.',
  stationWindowNote:
    'Stationary planets are marked St.1 (first station), St.2 (second station), or St. when the type cannot be told. The station window is an Astraya convention, not a rule from Avelar & Ribeiro; see Extended settings.',
  motionScoreLabel: 'Motion score',
  motionScoreTooltip:
    'Direct +4 or retrograde −5 (a first station scores as retrograde, a second as direct), plus fast +2 or slow −2 against mean speed. Avelar & Ribeiro, p. 197. The Sun and Moon get the speed points only. Blank when a stationary planet’s station type is unknown.',
  hayzLabel: 'Hayz',
  hayzTooltip:
    "In hayz: of the chart's sect, on its own side of the horizon for that sect, and in a sign of its own gender (masculine for a diurnal planet, feminine for a nocturnal one). The side of the horizon is judged by the planet's zodiac degree alone, ignoring its latitude, so a planet near the horizon (most often the Moon) can be counted on the other side of its true altitude.",
  besiegedLabel: 'Besieged',
  besiegedTooltip: 'Within conjunction orb of both Mars and Saturn at once, one on each side.',
  besiegedEased: (rescuers: string) => `eased by ${rescuers}`,
  solarPhaseLabel: 'Solar phase',
  solarPhaseTooltip: 'Oriental (rising before the Sun) or occidental (rising after it).',
  oriental: 'Oriental',
  occidental: 'Occidental',
  solarConditionLabel: 'Solar proximity',
  solarConditionTooltip:
    'How close to the Sun: cazimi (within its disk), combust, under the beams, or free of all three.',
  cazimi: 'Cazimi',
  combust: 'Combust',
  underTheBeams: 'Under the beams',
  solarConditionFree: 'Free',
  receptionCaption: 'Reception',
  receptionTooltip:
    'Reception: a planet standing in another’s essential dignity. This table shows which pairs of traditional planets receive each other, by which dignity (ruler, exalted, triplicity, bound, face), whether it is the same dignity on both sides, and whether the pair is also in aspect. Mutual reception is each planet in the other’s dignity of the same kind (e.g. both by domicile); mixed reception is each in the other’s dignity of a different kind; one-way is only one side. Aspect-linked reception — the pair also in aspect — is traditionally the stronger, more immediately active case.',
  receptionTooltipLabel: 'About reception',
  receptionKindLabel: 'Kind',
  mutualReceptionKind: 'Mutual',
  oneWayReceptionKind: 'One-way',
  receptionAFromBLabel: 'A receives from B by',
  receptionBFromALabel: 'B receives from A by',
  receptionSameTypeLabel: 'Same dignity',
  receptionSameTypeTooltip:
    'Mutual reception of the same dignity type on both sides (e.g. both by domicile), rather than mixed reception by different types.',
  aspectLinkedLabel: 'Aspect-linked',
  aspectLinkedTooltip:
    'The two planets are also in aspect to each other — traditionally the stronger, more immediately active case of reception.',
  declinationsCaption: 'Declinations',
  antisciaCaption: 'Antiscia',
  midpointTreeCaption: 'Midpoint tree (90° dial)',
  allMidpointsCaption: 'All midpoints',
  pairLabel: 'Pair',
  midpointKindTooltip: 'Direct: half the shorter arc between the pair; Indirect: that point’s antipode',
  directMidpoint: 'Direct',
  indirectMidpoint: 'Indirect',
  harmonicFamilyLabel: 'Family',
  harmonicFamilyTooltip:
    'Addey’s harmonic grouping: the smallest division of the circle this aspect is a multiple of (conjunction H1, opposition H2, trine H3, square H4, quintile/biquintile H5, sextile H6, semisquare/sesquiquadrate H8, semisextile/quincunx H12)',
  harmonicFamilyFilterLabel: 'Aspect family',
  allHarmonicFamilies: 'All harmonic families',
  harmonicFamilyOption: (family: string) => `H${family}`,
  fixedStarsCaption: 'Fixed stars',
  fixedStarParansCaption: 'Fixed-star parans',
  paranStarEventLabel: 'Star on',
  paranBodyEventLabel: 'Body on',
  paranEvents: {
    rising: 'Rising',
    culminating: 'Culminating',
    setting: 'Setting',
    anticulminating: 'Anti-culminating',
  },
  fixedStarParansNone: 'No paran within the orb for the chosen angles.',
  fixedStarParansNote:
    'A paran is two points on the angles at the same sidereal time, at the latitude the chart is cast for: a star (the same stars as the table above) with a body, or two bodies, where the first column is the first point and the Body column the second. Each pair of bodies is listed once. The orb is in degrees of sidereal time (1° is 4 minutes of time).',
  // The list is deliberately short (#398, #725): said next to the table and in the PDF so an empty table is not read as "no star is near".
  fixedStarsScopeNote: (count: number, names: string) =>
    `This table checks only ${count === 1 ? '1 star' : `${String(count)} stars`}: ${names}. No other fixed star is looked for, so an empty or short list does not mean no star is near a planet.`,
  // Shown near the selection inspector when the chart is not a natal chart (#725).
  derivedChartInterpretationNote: (chartKind: string) =>
    `This reading applies natal-chart interpretations to a derived chart (${chartKind}); treat it as indicative.`,

  almutenOfAscendantSentence: (names: string) => `Almuten of the Ascendant: ${names}`,
  almutenTooltip:
    'The almuten is the planet with the most essential-dignity points at a chart point — found by scoring every dignity (rulership, exaltation, triplicity, bound/term, face) a planet holds there, subtracting detriment and fall, and taking the highest total. Mutual reception is shown, not scored.',
  almutenTooltipLabel: 'About the almuten',
  almutenScopeNote:
    'This is the Almuten of the Ascendant, scored by essential dignity and debility only (5/4/3/2/1 for rulership, exaltation, triplicity, bound and face, minus 5 for detriment and 4 for fall, as in Lilly\u2019s fortitudes table). It does not include the planetary hour or the prenatal syzygy that some authors add to an Almuten Figuris.',
  almutenBreakdownCaption: 'Almuten candidates',
  noAlmuten: 'No almuten (no planet scores above 0)',
  hylegHeading: 'Hyleg and alcocoden',
  hylegPointLabels: {
    sun: 'the Sun',
    moon: 'the Moon',
    fortune: 'the Part of Fortune',
    ascendant: 'the Ascendant',
    syzygy: 'the degree of the prenatal syzygy',
  },
  hylegLine: (point: string, position: string) => `Hyleg (giver of life): ${point}, ${position}`,
  hylegRuleLabels: {
    'sun-houses-1-10-11': 'The Sun is in the 1st, 10th or 11th house, and a lord of its degree aspects it.',
    'sun-houses-7-8-9-masculine':
      'The Sun is in the 7th, 8th or 9th house in a masculine sign, and a lord of its degree aspects it.',
    'moon-angular-succeedent-feminine':
      'The Moon is in an angle or a succeedent house in a feminine sign, and a lord of her degree aspects her.',
    'fortune-angular-succeedent':
      'The Part of Fortune is in an angle or a succeedent house, and a lord of its degree aspects it.',
    ascendant: 'The Ascendant, because a lord of its degree aspects it.',
    'syzygy-degree':
      'The degree of the prenatal syzygy, in an angle or a succeedent house, because a lord of that degree aspects it.',
  },
  alcocodenLine: (planet: string) => `Alcocoden (giver of years): ${planet}`,
  alcocodenRuleLabels: {
    'only-aspecting':
      'The only lord of the hyleg\u2019s degree (domicile, exaltation, bound or triplicity) that aspects it.',
    'closest-aspect': 'Equal in dignities, but closest to an exact aspect with the hyleg\u2019s degree.',
    'more-dignities': 'Holds the most dignities in the hyleg\u2019s degree among the lords that aspect it.',
    'angular-or-succeedent': 'Equal so far, but is in an angle or a succeedent house.',
    'closer-to-cusp': 'Equal so far, but is closer to the cusp of its house.',
    'own-dignity': 'Equal so far, but is in a dignity of its own rather than peregrine.',
    oriental: 'Equal so far, but is oriental.',
    'closer-to-sun': 'Equal so far, but is closer to the Sun and not combust.',
    'lord-order':
      'Equal in everything else, so the first in the order of lords: bound, domicile, exaltation, triplicity.',
  },
  noHyleg: 'No hyleg found by this procedure',
  hylegSourceNote:
    'After Bonatti, Liber astronomiae, Tr. 9, part 2, chs. 1\u20132 (following \u2018Umar), with whole-sign houses and whole-sign aspects, no orbs. Shows which point and planet, not the length of life.',
  yesLabel: 'Yes',
  noLabel: 'No',
  // Jones' own seven pattern names (#35, #398) have no established Dutch astrological
  // vocabulary, the same out-of-scope treatment house-system names and "Harmonic"/"Solar
  // return" already get (#158's glossary) — kept untranslated in both locales.
  jonesShapeLabels: {
    bundle: 'Bundle',
    bowl: 'Bowl',
    locomotive: 'Locomotive',
    bucket: 'Bucket',
    seesaw: 'Seesaw',
    splay: 'Splay',
    splash: 'Splash',
  },
  chartShapeSentence: (shape: string, handle: string | undefined) =>
    handle === undefined ? `Chart shape: ${shape}.` : `Chart shape: ${shape} (handle: ${handle}).`,

  showOnChartColumn: 'Wheel',
  showOnChartButton: 'Show',
  showSignColumn: 'Sign on wheel',
  showSignButton: 'Show sign',
  showOnChart: (name: string) => `Show ${name} on the chart`,
  showOnWheel: (name: string) => `Show ${name} on the wheel`,
  selectedOnChart: (what: string) => `Selected on the chart: ${what}`,
  goToChart: 'Go to the chart',
  comparisonLabel: 'Comparison',
  natalLabel: 'Natal',
  shapeTabLabel: 'Chart shape',
  wheelViewLabel: 'Wheel',
  aspectsViewLabel: 'Aspects',
  matrixViewLabel: 'Aspect matrix',
  elementsViewLabel: 'Elements & modalities',
  emphasisCaption: 'Elements and modalities',
  emphasisHint:
    'Each body counted once, in the element and modality of the sign it stands in. The totals are along the right and the bottom.',
  emphasisElementLabel: 'Element',
  emphasisTotalLabel: 'Total',
  emphasisNone: '—',
  elementNames: { fire: 'Fire', earth: 'Earth', air: 'Air', water: 'Water' },
  modalityNames: { cardinal: 'Cardinal', fixed: 'Fixed', mutable: 'Mutable' },
  matrixLabel: 'Aspect matrix: select a pair to show it on the chart',
  matrixNameLabel: 'Name',
  compareFormulaLink: 'Custom formula points: open them in Extended settings (Special points)',
  emptyFilterNote:
    'No aspect contacts to show: the chart type, the chosen aspects or the preset filter them all out. Change one of them to see contacts again.',
  matrixHint:
    'Each cell is the aspect between the body named on its row and the one in its column. The aspect symbol is followed by the orb in degrees, and by a for applying, s for separating, x for exact or ? for indeterminate; cells are tinted by aspect family.',
  matrixHintPhone:
    'Each cell is the aspect between the body on its row and the one in its column, tinted by aspect family. Select a cell to see its orb and whether it is applying or separating.',
  matrixAspectsLink: 'Open the Aspects table for every orb and state',
  placementsViewLabel: 'Placements',
  patternsViewLabel: 'Patterns & condition',
  chartViewNavLabel: 'Chart view navigation',
  chartViewSelectLabel: 'Chart view',
  chartActionsLabel: 'Chart actions',
  aspectPatternsHeading: 'Aspect configurations',
  aspectPatternNames: {
    stellium: 'Stellium',
    'grand-trine': 'Grand Trine',
    't-square': 'T-Square',
    'grand-cross': 'Grand Cross',
    yod: 'Yod',
    cradle: 'Cradle',
    'mystic-rectangle': 'Mystic Rectangle',
    kite: 'Kite',
  },
  aspectPatternLine: (pattern: string, bodies: string, apex: string | undefined) =>
    apex === undefined ? `${pattern}: ${bodies}` : `${pattern}: ${bodies} (apex ${apex})`,
  aspectPatternSeparator: ', ',
  noAspectPatterns: 'No aspect configuration among the ten planets with the orbs in force.',
  aspectPatternsSourceNote:
    "Shapes as Astrolog 8.00 defines them, and the Kite as Huber defines its shape (Aspect Pattern Astrology, 2019). Astrolog does not list the Kite. In every shape the orb of each aspect comes from Astraya's orb settings, and Huber supplies only the Kite's shape. A stellium is three or four mutually conjunct planets. Only the ten planets, Sun to Pluto, are considered: no nodes, angles or asteroids. Yods need the quincunx turned on in the orb settings.",
  shapeSourceNote:
    'Chart shapes are a convention from Marc Edmund Jones (1941), widely taught in modern textbooks. They are not part of classical astrology and have not been validated empirically: read them as a tendency, never a verdict. The shape is worked out from the ten planets, Sun to Pluto, and its boundaries are approximate: a chart just either side of a boundary can fall in a neighbouring shape.',
  shapeCannotBeWorkedOut: 'The chart shape cannot be worked out: it needs at least two planets.',
  jonesShapeExplanations: {
    bundle:
      'All the planets sit within about a third of the circle. Traditionally read as a concentrated, self-contained focus with a narrow range of experience. A tendency, not a verdict.',
    bowl: 'The planets fill about half the circle and leave the other half empty. Often read as self-containment, the empty half being what the person looks toward or lacks; the planets at the edges of the filled half (the “rim”) are sometimes given extra weight.',
    locomotive:
      'The planets span about two thirds of the circle and leave a third empty. Often read as drive and momentum, with the planet leading the motion sometimes taken as the focal point; that last part is a later gloss.',
    bucket:
      'A bowl-like group of planets plus one separate planet, the handle. Read as the outlet or focus of the chart’s energy, so the handle matters for its sign, house and aspects.',
    seesaw:
      'Two groups of planets roughly facing each other across the circle. Read as balancing two sets of concerns, a polarity; “tension” is a modern gloss.',
    splay: 'Three or more irregular groups of planets. Read as individualistic and varied, without one dominant theme.',
    splash:
      'The planets are spread widely around the circle with few gaps. Read as many interests and an all-round range; the “scattered” downside is a modern gloss.',
  },

  lunarPhaseLabels: {
    new: 'New Moon',
    crescent: 'Crescent Moon',
    'first-quarter': 'First Quarter Moon',
    gibbous: 'Gibbous Moon',
    full: 'Full Moon',
    disseminating: 'Disseminating Moon',
    'last-quarter': 'Last Quarter Moon',
    balsamic: 'Balsamic Moon',
  },
  lunarPhaseKeyLabel: 'Lunar phase',
  lunarPhaseValue: (phase: string, elongation: string, waxing: boolean, litPercent: number) =>
    `${phase} — ${elongation} ahead of the Sun, ${waxing ? 'waxing' : 'waning'}, ${String(litPercent)}% lit`,

  prenatalSyzygyKeyLabel: 'Prenatal syzygy',
  prenatalSyzygyKindLabels: { conjunction: 'New Moon (conjunction)', prevention: 'Full Moon (prevention)' },
  prenatalSyzygyValue: (kind: string, position: string | undefined) =>
    position === undefined ? kind : `${kind}, ${position}`,

  sectKeyLabel: 'Sect',
  almutenKeyLabel: 'Almuten of Ascendant',
  dayChart: 'Day chart',
  nightChart: 'Night chart',

  pngSmall: 'Small (600px)',
  pngMedium: 'Medium (1200px)',
  pngLarge: 'Large (2400px)',

  housesUnknownHint: (name: string) =>
    `The birth time for ${name} is unknown, so houses, angles and the Ascendant-based derived points cannot be calculated — they are not shown below. Positions, aspects and dignities are still meaningful, though the Moon’s sign may be uncertain.`,

  housesUndefinedHint: (name: string) =>
    `The chosen house system has no valid solution for ${name}’s birth place at this exact time, so houses, angles and the Ascendant-based derived points are not shown below. This is different from an unknown birth time — try a different house system in Extended settings, or a location further from the poles. Positions, aspects and dignities are still meaningful.`,

  calculating: 'Calculating…',
  chartError: (message: string) => `The chart could not be calculated. ${message}`,

  exportPdfCreator: 'Export PDF',

  thisPerson: 'this person',
  thisPersonCapitalized: 'This person',
  personFallback: 'Person',
  chartFallback: 'Chart',
  chartTitle: (type: string, name: string) => `${name}’s ${type} Chart`,
  chartTitleFallback: (type: string) => `${type} Chart`,
  comparisonChartTitle: (name: string) => `${name}’s Natal and Harmonic Charts`,
  comparisonChartTitleFallback: 'Natal and Harmonic Charts',
  natalFallback: 'Natal',
  notCompleteChart: (name: string) =>
    `${name}’s birth record is not complete enough to calculate a chart yet. Fill in the missing fields on the`,
  personPageLink: 'person page',

  isolationClear: 'Clear',
  isolationOnlyThis: 'Show only this body’s aspects',
  isolationShowAll: 'Show all aspects',
  contactsLabel: 'Step through this body’s aspect contacts',
  contactsKeyHint:
    'Focus this control and use Right or Down for the next contact, Left or Up for the previous one. Contacts run in zodiac order from this body.',
  contactPrevious: 'Previous contact',
  contactNext: 'Next contact',
  contactsNone: 'No aspect lines are drawn for this body.',
  contactsIdle: (count: number) => `${String(count)} ${count === 1 ? 'contact' : 'contacts'}. None chosen yet.`,
  contactCurrent: (position: number, count: number, aspect: string, partner: string) =>
    `Contact ${String(position)} of ${String(count)}: ${aspect} ${partner}`,
  inspectorHeading: 'Selection',
  presetTimeLord: (lord: string) => `Active Time Lord (firdaria): ${lord}`,
  presetProfection: (sign: string, house: string, lords: string) =>
    `Profection year: ${sign}, ${house} house, lord ${lords}`,
  presetLordSeparator: ' and ',
  presetSeeConsultation: 'See Consultation',
  inspectorEmpty: 'Select a planet, sign, house cusp, or aspect to explore it',
  selectionInterpretationHeading: 'What it means',
  selectionLoading: 'Loading the interpretation…',
  selectionUnavailable: 'The interpretation text could not be loaded.',
  selectionMoreTitle: 'More meanings',
  selectionMoreSummary: (count: number) => `${String(count)} more`,
  selectionShowAll: 'Show all meanings',
  selectionHideAll: 'Hide meanings',
  signSectionHeading: 'Sign interpretation',
  houseSectionHeading: 'House interpretation',
  degreeSectionHeading: 'Degree or Sabian symbol',
  dignityStateLabels: { ruler: 'Ruler (home sign)', exalted: 'Exalted', detriment: 'Detriment', fall: 'Fall' },
  cuspHeading: (sign: string, house: number) => `${sign} on the cusp of house ${String(house)}`,
  isolationSignEmpty: 'No planets in this sign.',
  isolationHouseEmpty: 'No planets in this house.',
  wheelClickHint:
    'Click a planet, sign or aspect line to highlight it and its connections. Click it again, or an empty spot, to clear.',
};

const nl: typeof en = {
  signLabel: 'Teken',
  degLabel: 'Gr',
  minLabel: 'Min',
  secLabel: 'Sec',
  houseLabel: 'Huis',
  speedLabel: 'Snelheid',
  rxLabel: 'Rx',
  symbolLabel: 'Symbool',
  bodyLabel: 'Hemellichaam',
  angleLabel: 'Hoek',
  bodyALabel: 'Hemellichaam A',
  aspectLabel: 'Aspect',
  bodyBLabel: 'Hemellichaam B',
  orbLabel: 'Orb',
  applyingLabel: 'Toestand',
  applying: 'Toenemend',
  separating: 'Afnemend',
  exact: 'Exact',
  indeterminate: 'Onbepaald',
  rulerLabel: 'Heerser',
  exaltedLabel: 'Verheven',
  detrimentLabel: 'Val (detriment)',
  fallLabel: 'Val',
  pointLabel: 'Punt',
  anareticLabel: 'Anaretisch',
  outOfBoundsLabel: 'OOB',
  triplicityLabel: 'Triplicitiet',
  boundLabel: 'Bound',
  faceLabel: 'Decaan',
  dignityPointsLabel: 'Punten',
  peregrineLabel: 'Peregrine',
  chainLabel: 'Keten',
  finalDispositorLabel: 'Uiteindelijke dispositor',
  mutualReceptionLabel: 'Wederzijdse ontvangst',
  cycleLabel: 'Kringloop',
  contactLabel: 'Contact',
  kindLabel: 'Soort',
  starLabel: 'Ster',
  columnDesignation: 'Aanduiding',
  columnSourceVersion: 'Bronversie',
  sourceVersionCell: (hash: string) => `SHA-256 ${hash}`,
  parallel: 'Parallel',
  contraparallel: 'Contraparallel',
  antiscion: 'Antiscion',
  contraAntiscion: 'Contra-antiscion',

  // Tooltips for table column headers (Dutch)
  declinationKindTooltip:
    'Parallel: hemellichamen met dezelfde declinatie; Contraparallel: hemellichamen met gelijke maar tegengestelde declinaties',
  antisciaKindTooltip:
    'Antiscion: gereflecteerd over Kreeft-Leeuw-as; Contraantiscion: gereflecteerd over Ram-Weegschaal-as',
  applyingTooltip:
    'Toenemend: hemellichamen bewegen naar exact aspect; Afnemend: hemellichamen bewegen weg van exact aspect; Exact: het aspect is precies gevormd; Onbepaald: beide hemellichamen bewegen even snel, dus het aspect is niet toenemend en niet afnemend',
  speedTooltip:
    'Hoeveel graden dit hemellichaam per dag beweegt — sneller nabij perigeum/perihelium, trager (of negatief) nabij een retrograde ommekeer',
  retrogradeTooltip:
    'Retrograde (℞): het hemellichaam lijkt vanaf de Aarde achterwaarts door de dierenriem te bewegen, een visueel effect van relatieve omloopsnelheid, geen werkelijke omkering',
  aspectTooltip:
    'De hoekrelatie tussen twee hemellichamen — deze tabel bevat ook mineure aspecten naast de majeure (conjunctie, sextiel, vierkant, driehoek, oppositie)',
  starTooltip:
    'Een vaste ster die nauw samenvalt met een planeet of hoek — traditioneel gelezen als het overdragen van het eigen karakter van die ster aan het punt dat ze raakt',
  derivedPointTooltip:
    'Een punt dat berekend wordt uit andere posities in plaats van direct waargenomen — bijvoorbeeld de Fortuna, een combinatie van Zon, Maan en Ascendant',
  lotFormulaLabel: 'Formule',
  lotFormulaTooltip:
    'De eigen formule van het lot (#550): operandvolgorde bij een dagkaart, dan bij een nachtkaart (die twee wisselen hier altijd om) — leeg bij de middelpunten, die geen eigen lotformule hebben.',
  rulerTooltip:
    'Heerser (domicilie): de planeet staat in het teken dat ze heerst — haar eigen teken, waar ze het sterkst is',
  exaltedTooltip:
    'Verheven: de planeet staat in een teken waarin ze extra versterkt is, in kracht net na haar eigen heerserschap',
  detrimentTooltip:
    'Val (detriment): de planeet staat in het teken tegenover het teken dat ze heerst, waar ze verzwakt is',
  fallTooltip: 'Val: de planeet staat in het teken tegenover haar verheffing, waar ze het meest verzwakt is',
  triplicityTooltip:
    'Triplicitiet: een essentiële waardigheid toegekend op basis van element (vuur, aarde, lucht, water) en dag-/nachtsect, volgens de tabel van Dorotheus. Voor watertekens geeft Lilly Mars bij dag en bij nacht; Astraya gebruikt de heersers van Dorotheus (Venus bij dag, Mars bij nacht).',
  boundTooltip:
    'Bound (term): een klassieke onderverdeling van het teken in ongelijke segmenten, elk geheerst door een andere planeet',
  faceTooltip: 'Decaan: een derde van 10° van het teken, geheerst door een planeet in een vaste, roterende volgorde',
  peregrineTooltip:
    'Peregrine: de planeet heeft geen van de essentiële waardigheden in dit teken — geen heerserschap, verheffing, triplicitiet, bound of decaan',

  positionsCaption: 'Posities',
  housesCaption: 'Huizen',
  anglesCaption: 'Hoeken',
  aspectsCaption: 'Aspecten',
  dignitiesCaption: 'Waardigheden',
  derivedPointsCaption: 'Afgeleide punten',
  hermeticLotsCaption: 'Hermetische loten',
  hermeticLotNames: {
    'lot-of-eros': 'Lot van Eros',
    'lot-of-necessity': 'Lot van Noodzaak',
    'lot-of-courage': 'Lot van Moed',
    'lot-of-victory': 'Lot van Overwinning',
    'lot-of-nemesis': 'Lot van Nemesis',
  },
  dispositorsCaption: 'Dispositoren',
  dispositorsTooltip:
    'Een dispositor is de heerser van het teken van een planeet. De planetaire keten volgt elke heerser vooruit totdat deze op zichzelf terugvoert of een uiteindelijke dispositor bereikt. Gebruik dit om heersersakels te vinden en te begrijpen waar elke planeet van afhangt.',
  dispositorsTooltipLabel: 'Over dispositoren',
  conditionCaption: 'Conditie',
  conditionTooltip:
    'De conditie van een traditionele planeet, de gebruikelijke eerste blik op een traditionele horoscoop naast de waardigheden hierboven: sectafstemming (overeenstemmend met of in strijd met de eigen dag- of nachtsect van de horoscoop), hoekstand (hoekig/opvolgend/val-huis), hayz (van de sect, aan de eigen kant van de horizon, in een teken van het eigen geslacht), beweging, belegering (ingesloten door Mars en Saturnus), en zonnefase/-nabijheid (oosters of westers, cazimi, combust, of onder de stralen).',
  conditionTooltipLabel: 'Over conditie',
  sectAlignmentLabel: 'Sect',
  sectAlignmentTooltip:
    'Of deze planeet overeenstemt met de eigen dag-/nachtsect van de horoscoop, daarmee in strijd is, of (Mercurius) neutraal is ten opzichte van beide.',
  ofSect: 'Van de sect',
  contraSect: 'In strijd',
  sectNeutral: 'Neutraal',
  angularityLabel: 'Hoekstand',
  angularityTooltip: 'Hoekig (1e/4e/7e/10e huis), opvolgend (2e/5e/8e/11e), of val-huis (3e/6e/9e/12e).',
  angular: 'Hoekig',
  succedent: 'Opvolgend',
  cadent: 'Val-huis',
  motionLabel: 'Beweging',
  directLabel: 'Direct',
  retrogradeLabel: 'Retrograde',
  stationaryLabel: 'Stationair',
  stationaryFirstLabel: 'Stationair (1e station)',
  stationarySecondLabel: 'Stationair (2e station)',
  stationFirstMarker: 'St.1',
  stationSecondMarker: 'St.2',
  stationMarker: 'St.',
  stationWindowNote:
    'Stationaire planeten zijn gemarkeerd als St.1 (eerste station), St.2 (tweede station), of St. wanneer het type niet vastgesteld kan worden. Het stationsvenster is een Astraya-conventie, geen regel van Avelar & Ribeiro; zie Uitgebreide instellingen.',
  motionScoreLabel: 'Bewegingsscore',
  motionScoreTooltip:
    'Direct +4 of retrograde −5 (een eerste station telt als retrograde, een tweede als direct), plus snel +2 of traag −2 ten opzichte van de gemiddelde snelheid. Avelar & Ribeiro, blz. 197. De zon en de maan krijgen alleen de snelheidspunten. Leeg wanneer het stationstype van een stationaire planeet onbekend is.',
  hayzLabel: 'Hayz',
  hayzTooltip:
    'In hayz: van de sect van de horoscoop, aan de eigen kant van de horizon voor die sect, en in een teken van het eigen geslacht (mannelijk voor een dagplaneet, vrouwelijk voor een nachtplaneet). De kant van de horizon wordt alleen bepaald door de graad in de dierenriem, zonder de breedte van de planeet; een planeet dicht bij de horizon (meestal de Maan) kan daardoor aan de andere kant staan dan haar werkelijke hoogte.',
  besiegedLabel: 'Belegerd',
  besiegedTooltip: 'Binnen conjunctie-orb van zowel Mars als Saturnus tegelijk, één op elke kant.',
  besiegedEased: (rescuers: string) => `verlicht door ${rescuers}`,
  solarPhaseLabel: 'Zonnefase',
  solarPhaseTooltip: 'Oosters (komt op vóór de zon) of westers (komt op na de zon).',
  oriental: 'Oosters',
  occidental: 'Westers',
  solarConditionLabel: 'Zonnenabijheid',
  solarConditionTooltip:
    'Hoe dicht bij de zon: cazimi (binnen de schijf), combust, onder de stralen, of vrij van alle drie.',
  cazimi: 'Cazimi',
  combust: 'Combust',
  underTheBeams: 'Onder de stralen',
  solarConditionFree: 'Vrij',
  receptionCaption: 'Receptie',
  receptionTooltip:
    'Receptie: een planeet die in de essentiële waardigheid van een andere staat. Deze tabel toont welke paren traditionele planeten elkaar ontvangen, door welke waardigheid (heerser, verheven, triplicitiet, bound, decaan), of dit dezelfde waardigheid is op beide kanten, en of het paar ook in aspect staat. Wederzijdse receptie is elke planeet in de waardigheid van de ander van hetzelfde type (bijv. beide via heerserschap); gemengde receptie is elk in de waardigheid van de ander van een ander type; eenzijdig is slechts één kant. Receptie met aspect — het paar staat ook in aspect — is traditioneel het sterkere, directer actieve geval.',
  receptionTooltipLabel: 'Over receptie',
  receptionKindLabel: 'Soort',
  mutualReceptionKind: 'Wederzijds',
  oneWayReceptionKind: 'Eenzijdig',
  receptionAFromBLabel: 'A ontvangt van B via',
  receptionBFromALabel: 'B ontvangt van A via',
  receptionSameTypeLabel: 'Zelfde waardigheid',
  receptionSameTypeTooltip:
    'Wederzijdse receptie van hetzelfde waardigheidstype op beide kanten (bijv. beide via heerserschap), in plaats van gemengde receptie via verschillende types.',
  aspectLinkedLabel: 'Met aspect',
  aspectLinkedTooltip:
    'De twee planeten staan ook in aspect met elkaar — traditioneel het sterkere, directer actieve geval van receptie.',
  declinationsCaption: 'Declinaties',
  antisciaCaption: 'Antiscia',
  midpointTreeCaption: 'Middelpuntenboom (90°-dial)',
  allMidpointsCaption: 'Alle middelpunten',
  pairLabel: 'Paar',
  midpointKindTooltip: 'Direct: de helft van de kortste boog tussen het paar; Indirect: het antipode punt daarvan',
  directMidpoint: 'Direct',
  indirectMidpoint: 'Indirect',
  harmonicFamilyLabel: 'Familie',
  harmonicFamilyTooltip:
    'Addeys harmonische indeling: de kleinste verdeling van de cirkel waarvan dit aspect een veelvoud is (conjunctie H1, oppositie H2, driehoek H3, vierkant H4, kwintiel/bikwintiel H5, sextiel H6, halfvierkant/anderhalfvierkant H8, halfsextiel/quincunx H12)',
  harmonicFamilyFilterLabel: 'Aspectfamilie',
  allHarmonicFamilies: 'Alle harmonische families',
  harmonicFamilyOption: (family: string) => `H${family}`,
  fixedStarsCaption: 'Vaste sterren',
  fixedStarParansCaption: 'Parans met vaste sterren',
  paranStarEventLabel: 'Ster op',
  paranBodyEventLabel: 'Lichaam op',
  paranEvents: {
    rising: 'Opkomend',
    culminating: 'Culminerend',
    setting: 'Ondergaand',
    anticulminating: 'Anti-culminerend',
  },
  fixedStarParansNone: 'Geen paran binnen de orb voor de gekozen hoeken.',
  fixedStarParansNote:
    'Een paran is twee punten op de hoeken op dezelfde sterrentijd, op de breedtegraad waarvoor de horoscoop is berekend: een ster (dezelfde sterren als de tabel hierboven) met een lichaam, of twee lichamen, waarbij de eerste kolom het eerste punt is en de kolom Hemellichaam het tweede. Elk paar lichamen staat één keer in de lijst. De orb is in graden sterrentijd (1° is 4 minuten tijd).',
  fixedStarsScopeNote: (count: number, names: string) =>
    `Deze tabel controleert slechts ${count === 1 ? '1 ster' : `${String(count)} sterren`}: ${names}. Er wordt naar geen enkele andere vaste ster gezocht, dus een lege of korte lijst betekent niet dat er geen ster bij een planeet staat.`,
  derivedChartInterpretationNote: (chartKind: string) =>
    `Deze interpretatie past geboortehoroscoop-interpretaties toe op een afgeleide horoscoop (${chartKind}); beschouw haar als indicatief.`,

  almutenOfAscendantSentence: (names: string) => `Almuten van de Ascendant: ${names}`,
  almutenTooltip:
    'De almuten is de planeet met de meeste essentiële waardigheidspunten op een chartpunt — gevonden door elke waardigheid (heerschappij, exaltatie, triplicitair, grens/term, decanaat) die een planeet daar heeft te scoren, detriment en val ervan af te trekken en de hoogste totaalscore te nemen. Wederzijdse ontvangst wordt getoond, niet meegeteld.',
  almutenTooltipLabel: 'Over de almuten',
  almutenScopeNote:
    'Dit is de almuten van de Ascendant, uitsluitend gescoord met essentiële waardigheid en zwakte (5/4/3/2/1 voor heerschappij, exaltatie, triplicitair, grens en decanaat, min 5 voor detriment en 4 voor val, zoals in Lilly\u2019s fortitudes-tabel). Het omvat niet het planetaire uur of de prenatale syzygie die sommige auteurs toevoegen aan een Almuten Figuris.',
  almutenBreakdownCaption: 'Almuten-kandidaten',
  noAlmuten: 'Geen almuten (geen planeet scoort boven 0)',
  hylegHeading: 'Hyleg en alcocoden',
  hylegPointLabels: {
    sun: 'de Zon',
    moon: 'de Maan',
    fortune: 'het Fortuinpunt',
    ascendant: 'de Ascendant',
    syzygy: 'de graad van de prenatale syzygie',
  },
  hylegLine: (point: string, position: string) => `Hyleg (gever van leven): ${point}, ${position}`,
  hylegRuleLabels: {
    'sun-houses-1-10-11': 'De Zon staat in het 1e, 10e of 11e huis en een heer van haar graad heeft er een aspect mee.',
    'sun-houses-7-8-9-masculine':
      'De Zon staat in het 7e, 8e of 9e huis in een mannelijk teken en een heer van haar graad heeft er een aspect mee.',
    'moon-angular-succeedent-feminine':
      'De Maan staat in een hoekhuis of een volgend huis in een vrouwelijk teken en een heer van haar graad heeft er een aspect mee.',
    'fortune-angular-succeedent':
      'Het Fortuinpunt staat in een hoekhuis of een volgend huis en een heer van zijn graad heeft er een aspect mee.',
    ascendant: 'De Ascendant, omdat een heer van zijn graad er een aspect mee heeft.',
    'syzygy-degree':
      'De graad van de prenatale syzygie, in een hoekhuis of een volgend huis, omdat een heer van die graad er een aspect mee heeft.',
  },
  alcocodenLine: (planet: string) => `Alcocoden (gever van jaren): ${planet}`,
  alcocodenRuleLabels: {
    'only-aspecting':
      'De enige heer van de graad van de hyleg (heerschappij, exaltatie, grens of triplicitair) die er een aspect mee heeft.',
    'closest-aspect': 'Gelijk in waardigheden, maar het dichtst bij een exact aspect met de graad van de hyleg.',
    'more-dignities':
      'Heeft de meeste waardigheden in de graad van de hyleg van de heren die er een aspect mee hebben.',
    'angular-or-succeedent': 'Tot hier gelijk, maar staat in een hoekhuis of een volgend huis.',
    'closer-to-cusp': 'Tot hier gelijk, maar staat dichter bij de spits van zijn huis.',
    'own-dignity': 'Tot hier gelijk, maar staat in een eigen waardigheid en is niet peregrijn.',
    oriental: 'Tot hier gelijk, maar is oriëntaal.',
    'closer-to-sun': 'Tot hier gelijk, maar staat dichter bij de Zon en is niet verbrand.',
    'lord-order':
      'In al het overige gelijk, dus de eerste in de volgorde van heren: grens, heerschappij, exaltatie, triplicitair.',
  },
  noHyleg: 'Geen hyleg gevonden met deze methode',
  hylegSourceNote:
    'Naar Bonatti, Liber astronomiae, Tr. 9, deel 2, hoofdstuk 1\u20132 (naar \u2018Umar), met hele-tekenhuizen en hele-tekenaspecten, zonder orbs. Toont welk punt en welke planeet, niet de levensduur.',
  yesLabel: 'Ja',
  noLabel: 'Nee',
  jonesShapeLabels: {
    bundle: 'Bundle',
    bowl: 'Bowl',
    locomotive: 'Locomotive',
    bucket: 'Bucket',
    seesaw: 'Seesaw',
    splay: 'Splay',
    splash: 'Splash',
  },
  chartShapeSentence: (shape: string, handle: string | undefined) =>
    handle === undefined ? `Horoscoopvorm: ${shape}.` : `Horoscoopvorm: ${shape} (handvat: ${handle}).`,

  showOnChartColumn: 'Wiel',
  showOnChartButton: 'Toon',
  showSignColumn: 'Teken op wiel',
  showSignButton: 'Toon teken',
  showOnChart: (name: string) => `Toon ${name} op de horoscoop`,
  showOnWheel: (name: string) => `Toon ${name} op de wiel`,
  selectedOnChart: (what: string) => `Geselecteerd op de horoscoop: ${what}`,
  goToChart: 'Ga naar de horoscoop',
  comparisonLabel: 'Vergelijking',
  natalLabel: 'Natal',
  shapeTabLabel: 'Horoscoopvorm',
  wheelViewLabel: 'Wiel',
  aspectsViewLabel: 'Aspecten',
  matrixViewLabel: 'Aspectenmatrix',
  elementsViewLabel: 'Elementen & modaliteiten',
  emphasisCaption: 'Elementen en modaliteiten',
  emphasisHint:
    'Elk hemellichaam telt één keer mee, in het element en de modaliteit van het teken waarin het staat. De totalen staan rechts en onderaan.',
  emphasisElementLabel: 'Element',
  emphasisTotalLabel: 'Totaal',
  emphasisNone: '—',
  elementNames: { fire: 'Vuur', earth: 'Aarde', air: 'Lucht', water: 'Water' },
  modalityNames: { cardinal: 'Kardinaal', fixed: 'Vast', mutable: 'Veranderlijk' },
  matrixLabel: 'Aspectenmatrix: kies een paar om het op de horoscoop te tonen',
  matrixNameLabel: 'Naam',
  compareFormulaLink: 'Aangepaste formulepunten: open ze in Uitgebreide instellingen (Speciale punten)',
  emptyFilterNote:
    'Geen aspectcontacten om te tonen: het grafiektype, de gekozen aspecten of de preset filteren ze allemaal weg. Pas een van deze aan om weer contacten te zien.',
  matrixHint:
    'Elke cel is het aspect tussen het hemellichaam van de rij en dat van de kolom. Het aspectsymbool wordt gevolgd door de orb in graden en door a voor toenemend, s voor afnemend, x voor exact of ? voor onbepaald; cellen zijn gekleurd per aspectfamilie.',
  matrixHintPhone:
    'Elke cel is het aspect tussen het hemellichaam van de rij en dat van de kolom, gekleurd per aspectfamilie. Kies een cel om de orb te zien en of het aspect toenemend of afnemend is.',
  matrixAspectsLink: 'Open de aspecttabel voor elke orb en toestand',
  placementsViewLabel: 'Plaatsingen',
  patternsViewLabel: 'Patronen & conditie',
  chartViewNavLabel: 'Navigatie grafiekweergave',
  chartViewSelectLabel: 'Grafiekweergave',
  chartActionsLabel: 'Grafiekacties',
  aspectPatternsHeading: 'Aspectconfiguraties',
  aspectPatternNames: {
    stellium: 'Stellium',
    'grand-trine': 'Grote driehoek',
    't-square': 'T-vierkant',
    'grand-cross': 'Groot kruis',
    yod: 'Yod',
    cradle: 'Wieg',
    'mystic-rectangle': 'Mystieke rechthoek',
    kite: 'Vlieger',
  },
  aspectPatternLine: (pattern: string, bodies: string, apex: string | undefined) =>
    apex === undefined ? `${pattern}: ${bodies}` : `${pattern}: ${bodies} (top ${apex})`,
  aspectPatternSeparator: ', ',
  noAspectPatterns: 'Geen aspectconfiguratie tussen de tien planeten met de geldende orbs.',
  aspectPatternsSourceNote:
    'Vormen zoals Astrolog 8.00 ze definieert, en de vlieger zoals Huber de vorm ervan beschrijft (Aspect Pattern Astrology, 2019). Astrolog kent de vlieger niet. In elke vorm komt de orb van elk aspect uit de orbinstellingen van Astraya, en Huber levert alleen de vorm van de vlieger. Een stellium is drie of vier planeten die onderling conjunct staan. Alleen de tien planeten, Zon tot Pluto, tellen mee: geen knopen, hoeken of asteroïden. Voor een Yod moet de quincunx aan staan in de orbinstellingen.',
  shapeSourceNote:
    'Horoscoopvormen zijn een conventie van Marc Edmund Jones (1941), veel onderwezen in moderne leerboeken. Ze maken geen deel uit van de klassieke astrologie en zijn niet empirisch onderbouwd: lees ze als een neiging, nooit als een oordeel. De vorm wordt bepaald uit de tien planeten, Zon tot Pluto, en de grenzen zijn bij benadering: een horoscoop net aan de ene of andere kant van een grens kan in een naburige vorm vallen.',
  shapeCannotBeWorkedOut: 'De horoscoopvorm kan niet worden bepaald: er zijn minstens twee planeten nodig.',
  jonesShapeExplanations: {
    bundle:
      'Alle planeten staan binnen ongeveer een derde van de cirkel. Traditioneel gelezen als een geconcentreerde, in zichzelf gekeerde focus met een smal ervaringsgebied. Een neiging, geen oordeel.',
    bowl: 'De planeten vullen ongeveer de helft van de cirkel en laten de andere helft leeg. Vaak gelezen als in zichzelf gekeerdheid, waarbij de lege helft is waar iemand naar uitkijkt of wat iemand mist; de planeten aan de randen van de gevulde helft (de “rand”) krijgen soms extra gewicht.',
    locomotive:
      'De planeten beslaan ongeveer twee derde van de cirkel en laten een derde leeg. Vaak gelezen als drijfkracht en vaart, waarbij de planeet die de beweging aanvoert soms als brandpunt wordt gezien; dat laatste is een latere toevoeging.',
    bucket:
      'Een komvormige groep planeten plus één losse planeet, het handvat. Gelezen als de uitlaat of het brandpunt van de energie van de horoscoop, dus het handvat telt mee voor zijn teken, huis en aspecten.',
    seesaw:
      'Twee groepen planeten die elkaar ongeveer aankijken aan weerszijden van de cirkel. Gelezen als het in evenwicht brengen van twee reeksen zorgen, een polariteit; “spanning” is een moderne toevoeging.',
    splay:
      'Drie of meer onregelmatige groepen planeten. Gelezen als eigenzinnig en gevarieerd, zonder één overheersend thema.',
    splash:
      'De planeten zijn wijd over de cirkel verspreid met weinig tussenruimten. Gelezen als veel interesses en een brede, veelzijdige range; de “versnipperde” keerzijde is een moderne toevoeging.',
  },

  lunarPhaseLabels: {
    new: 'Nieuwe maan',
    crescent: 'Wassende sikkel',
    'first-quarter': 'Eerste kwartier',
    gibbous: 'Wassende maan',
    full: 'Volle maan',
    disseminating: 'Afnemende maan',
    'last-quarter': 'Laatste kwartier',
    balsamic: 'Balsamische maan',
  },
  lunarPhaseKeyLabel: 'Maanfase',
  lunarPhaseValue: (phase: string, elongation: string, waxing: boolean, litPercent: number) =>
    `${phase} — ${elongation} voor op de Zon, ${waxing ? 'wassend' : 'afnemend'}, ${String(litPercent)}% verlicht`,

  prenatalSyzygyKeyLabel: 'Prenatale syzygie',
  prenatalSyzygyKindLabels: { conjunction: 'Nieuwe maan (conjunctie)', prevention: 'Volle maan (oppositie)' },
  prenatalSyzygyValue: (kind: string, position: string | undefined) =>
    position === undefined ? kind : `${kind}, ${position}`,

  sectKeyLabel: 'Sect',
  almutenKeyLabel: 'Almuten van de Ascendant',
  dayChart: 'Daghoroscoop',
  nightChart: 'Nachthoroscoop',

  pngSmall: 'Klein (600px)',
  pngMedium: 'Middel (1200px)',
  pngLarge: 'Groot (2400px)',

  housesUnknownHint: (name: string) =>
    `De geboortetijd van ${name} is onbekend, dus huizen, hoeken en de op de Ascendant gebaseerde afgeleide punten kunnen niet worden berekend — ze worden hieronder niet getoond. Posities, aspecten en waardigheden blijven zinvol, al kan het teken van de Maan onzeker zijn.`,

  housesUndefinedHint: (name: string) =>
    `Het gekozen huizensysteem heeft geen geldige oplossing voor de geboorteplaats van ${name} op dit exacte moment, dus huizen, hoeken en de op de Ascendant gebaseerde afgeleide punten worden hieronder niet getoond. Dit is iets anders dan een onbekende geboortetijd — probeer een ander huizensysteem bij Uitgebreide instellingen, of een locatie verder van de polen. Posities, aspecten en waardigheden blijven zinvol.`,

  calculating: 'Berekenen…',
  chartError: (message: string) => `De horoscoop kon niet worden berekend. ${message}`,

  exportPdfCreator: 'PDF exporteren',

  thisPerson: 'deze persoon',
  thisPersonCapitalized: 'Deze persoon',
  personFallback: 'Persoon',
  chartFallback: 'Horoscoop',
  chartTitle: (type: string, name: string) => `${type} van ${name}`,
  chartTitleFallback: (type: string) => type,
  comparisonChartTitle: (name: string) => `Geboorte- en harmonische horoscopen van ${name}`,
  comparisonChartTitleFallback: 'Geboorte- en harmonische horoscopen',
  natalFallback: 'Natal',
  notCompleteChart: (name: string) =>
    `Het geboorterecord van ${name} is niet volledig genoeg om een horoscoop te berekenen. Vul de ontbrekende velden in op de`,
  personPageLink: 'persoonspagina',

  isolationClear: 'Wissen',
  isolationOnlyThis: 'Alleen aspecten van dit lichaam tonen',
  isolationShowAll: 'Alle aspecten tonen',
  contactsLabel: 'Door de aspectcontacten van dit lichaam stappen',
  contactsKeyHint:
    'Zet de focus op dit onderdeel en gebruik Rechts of Omlaag voor het volgende contact, Links of Omhoog voor het vorige. De contacten volgen de volgorde van de dierenriem vanaf dit lichaam.',
  contactPrevious: 'Vorig contact',
  contactNext: 'Volgend contact',
  contactsNone: 'Voor dit lichaam zijn geen aspectlijnen getekend.',
  contactsIdle: (count: number) => `${String(count)} ${count === 1 ? 'contact' : 'contacten'}. Nog geen gekozen.`,
  contactCurrent: (position: number, count: number, aspect: string, partner: string) =>
    `Contact ${String(position)} van ${String(count)}: ${aspect} ${partner}`,
  inspectorHeading: 'Selectie',
  presetTimeLord: (lord: string) => `Actieve tijdheer (firdaria): ${lord}`,
  presetProfection: (sign: string, house: string, lords: string) =>
    `Profectiejaar: ${sign}, ${house} huis, heer ${lords}`,
  presetLordSeparator: ' en ',
  presetSeeConsultation: 'Zie Consultatie',
  inspectorEmpty: 'Selecteer een planeet, teken, huispunt of aspect om het te verkennen',
  selectionInterpretationHeading: 'Wat het betekent',
  selectionLoading: 'De interpretatie wordt geladen…',
  selectionUnavailable: 'De interpretatietekst kon niet worden geladen.',
  selectionMoreTitle: 'Meer betekenissen',
  selectionMoreSummary: (count: number) => `${String(count)} meer`,
  selectionShowAll: 'Toon alle betekenissen',
  selectionHideAll: 'Verberg betekenissen',
  signSectionHeading: 'Tekeninterpretatie',
  houseSectionHeading: 'Huisinterpretatie',
  degreeSectionHeading: 'Graad of Sabiaans symbool',
  dignityStateLabels: { ruler: 'Heerser (eigen teken)', exalted: 'Verheffing', detriment: 'Schade', fall: 'Val' },
  cuspHeading: (sign: string, house: number) => `${sign} op de cusp van huis ${String(house)}`,
  isolationSignEmpty: 'Geen planeten in dit teken.',
  isolationHouseEmpty: 'Geen planeten in dit huis.',
  wheelClickHint:
    'Klik op een planeet, teken of aspectlijn om die en zijn verbindingen uit te lichten. Klik nogmaals, of op een lege plek, om te wissen.',
};

export const chartViewMessages = { en, nl };
