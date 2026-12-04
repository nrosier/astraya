/**
 * Message catalogue for `ProgressionsView.tsx` (#398).
 */
/**
 * @module ProgressionsView.messages
 * @purpose English/Dutch message catalogue for the secondary/tertiary/minor progressions screen.
 * @conventions Co-located i18n file exporting `{ en, nl }`, consumed via `useMessages()` by the sibling `ProgressionsView.tsx`.
 * @exports progressionsViewMessages
 */
const en = {
  personFallback: 'Person',
  progressionsFallback: 'Progressions',
  thisPerson: 'This person',
  notCompleteProgressions: (name: string) =>
    `${name}’s birth record is not complete enough to calculate progressions yet. Fill in the missing fields on the`,
  personPageLink: 'person page',
  needsKnownTime: (name: string) =>
    `Progressed houses need a known birth time. ${name}’s birth time is unknown — the same reason their chart has no houses.`,

  basisDifferenceNotice: (name: string) =>
    `Progressions use ${name}’s zodiac with the default houses and orbs. A Chart query uses ${name}’s own settings, so its contacts can differ.`,
  searchBasisNotice: (name: string) => `Opened with the Chart query basis: ${name}’s own chart settings.`,
  heading: (name: string) => `${name}’s Progressions`,
  hint: 'A progressed chart substitutes elapsed time since birth for a symbolic unit of time, then recomputes positions and houses as if that substituted moment were the real one. The three techniques below differ only in which substitution they use.',
  techniqueLabel: 'Technique',
  secondaryTechnique: 'Secondary (a day for a year)',
  tertiaryTechnique: 'Tertiary (a day for a lunar month)',
  minorTechnique: 'Minor (a lunar month for a year)',
  mcMethodLabel: 'MC method',
  quotidianMethod: 'Quotidian (recompute houses directly at the progressed moment)',
  naibodMethod: 'Naibod (mean solar motion, in longitude)',
  solarArcMethod: 'Solar arc (match the Sun’s own progressed arc)',
  naibodRaMethod: 'Naibod in RA (mean solar motion, in right ascension)',
  solarArcRaMethod: 'True solar arc in RA (the Sun’s progressed arc, in right ascension)',
  asOfLabel: 'As of',
  nowLabel: 'Now',
  hintInfoLabel: 'About progressions',
  positionLabel: 'Position',
  calculating: 'Calculating…',
  error: (message: string) => `Progressions could not be calculated. ${message}`,

  ageLine: (age: string) => `Age ${age}`,
  beforeBirth: '(before birth)',
  mcMethodLine: (method: string) => `MC method: ${method}`,

  positionsCaption: 'Progressed positions',
  contactsCaption: 'Progressed-to-natal contacts',
  noContacts: 'No progressed-to-natal contacts within orb.',
  contactTargetLabel: 'Contacts to',
  contactTargets: { natal: 'Natal', progressed: 'Progressed', transit: 'Transits' },
  contactCaptions: {
    natal: 'Progressed-to-natal contacts',
    progressed: 'Progressed-to-progressed contacts',
    transit: 'Transit-to-progressed contacts',
  },
  noContactsFor: {
    natal: 'No progressed-to-natal contacts within orb.',
    progressed: 'No progressed-to-progressed contacts within orb.',
    transit: 'No transit-to-progressed contacts within orb.',
  },
  contactBodyLabels: {
    natal: { a: 'Progressed', b: 'Natal' },
    progressed: { a: 'Progressed', b: 'Progressed' },
    transit: { a: 'Transit', b: 'Progressed' },
  },

  symbolLabel: 'Symbol',
  bodyLabel: 'Body',
  houseLabel: 'House',

  bodyALabel: 'Progressed',
  aspectLabel: 'Aspect',
  bodyBLabel: 'Natal',
  orbLabel: 'Orb',
  applyingLabel: 'Applying',
  applying: 'Applying',
  separating: 'Separating',
  exact: 'Exact',
  indeterminate: 'Indeterminate',
};

const nl: typeof en = {
  personFallback: 'Persoon',
  progressionsFallback: 'Progressies',
  thisPerson: 'Deze persoon',
  notCompleteProgressions: (name: string) =>
    `Het geboorterecord van ${name} is niet volledig genoeg om progressies te berekenen. Vul de ontbrekende velden in op de`,
  personPageLink: 'persoonspagina',
  needsKnownTime: (name: string) =>
    `Progressieve huizen vereisen een bekende geboortetijd. De geboortetijd van ${name} is onbekend — dezelfde reden waarom hun horoscoop geen huizen heeft.`,

  basisDifferenceNotice: (name: string) =>
    `Progressies gebruiken de dierenriem van ${name} met de standaardhuizen en -orbs. Een horoscoopzoekopdracht gebruikt de eigen instellingen van ${name}, dus de contacten kunnen verschillen.`,
  searchBasisNotice: (name: string) => `Geopend met de zoekbasis: de eigen horoscoopinstellingen van ${name}.`,
  heading: (name: string) => `Progressies van ${name}`,
  hint: 'Een progressieve horoscoop vervangt de verstreken tijd sinds de geboorte door een symbolische tijdseenheid, en berekent vervolgens posities en huizen opnieuw alsof dat vervangende moment het echte moment was. De drie technieken hieronder verschillen alleen in welke vervanging ze gebruiken.',
  techniqueLabel: 'Techniek',
  secondaryTechnique: 'Secundair (een dag voor een jaar)',
  tertiaryTechnique: 'Tertiair (een dag voor een maanmaand)',
  minorTechnique: 'Minor (een maanmaand voor een jaar)',
  mcMethodLabel: 'MC-methode',
  quotidianMethod: 'Quotidian (huizen direct herberekenen op het progressieve moment)',
  naibodMethod: 'Naibod (gemiddelde zonnebeweging, in lengtegraad)',
  solarArcMethod: 'Solar arc (gelijk aan de eigen progressieve boog van de Zon)',
  naibodRaMethod: 'Naibod in RK (gemiddelde zonnebeweging, in rechte klimming)',
  solarArcRaMethod: 'Ware zonneboog in RK (de progressieve boog van de Zon, in rechte klimming)',
  asOfLabel: 'Vanaf',
  nowLabel: 'Nu',
  hintInfoLabel: 'Over progressies',
  positionLabel: 'Positie',
  calculating: 'Berekenen…',
  error: (message: string) => `Progressies konden niet worden berekend. ${message}`,

  ageLine: (age: string) => `Leeftijd ${age}`,
  beforeBirth: '(vóór de geboorte)',
  mcMethodLine: (method: string) => `MC-methode: ${method}`,

  positionsCaption: 'Progressieve posities',
  contactsCaption: 'Progressief-natale contacten',
  noContacts: 'Geen progressief-natale contacten binnen orb.',
  contactTargetLabel: 'Contacten met',
  contactTargets: { natal: 'Natal', progressed: 'Progressief', transit: 'Transits' },
  contactCaptions: {
    natal: 'Progressief-natale contacten',
    progressed: 'Progressief-progressieve contacten',
    transit: 'Contacten van transits met progressief',
  },
  noContactsFor: {
    natal: 'Geen progressief-natale contacten binnen orb.',
    progressed: 'Geen progressief-progressieve contacten binnen orb.',
    transit: 'Geen contacten van transits met progressief binnen orb.',
  },
  contactBodyLabels: {
    natal: { a: 'Progressief', b: 'Natal' },
    progressed: { a: 'Progressief', b: 'Progressief' },
    transit: { a: 'Transit', b: 'Progressief' },
  },

  symbolLabel: 'Symbool',
  bodyLabel: 'Hemellichaam',
  houseLabel: 'Huis',

  bodyALabel: 'Progressief',
  aspectLabel: 'Aspect',
  bodyBLabel: 'Natal',
  orbLabel: 'Orb',
  applyingLabel: 'Toenemend',
  applying: 'Toenemend',
  separating: 'Afnemend',
  exact: 'Exact',
  indeterminate: 'Onbepaald',
};

export const progressionsViewMessages = { en, nl };
