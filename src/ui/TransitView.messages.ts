/**
 * Message catalogue for `TransitView.tsx` (#158).
 */
/**
 * @module TransitView.messages
 * @purpose English/Dutch message catalogue for the transit bi-wheel screen.
 * @conventions Co-located i18n file exporting `{ en, nl }`, consumed via `useMessages()` by the sibling `TransitView.tsx`.
 * @exports transitViewMessages
 */
const en = {
  transitsFallback: 'Transits',
  personFallback: 'Person',
  thisPerson: 'this person',
  notCompleteTransits: (name: string) =>
    `${name}’s birth record is not complete enough to calculate transits yet. Fill in the missing fields on the`,
  personPageLink: 'person page',
  needsKnownTime: (name: string) =>
    `A transit wheel needs houses on both rings, so it needs a known birth time. ${name}’s birth time is unknown — the same reason their chart has no houses.`,

  basisDifferenceNotice: (name: string) =>
    `Transits use the default zodiac and houses with the transit orbs. A Chart query uses ${name}’s own settings, so its contacts can differ.`,
  heading: (name: string) => `${name}’s Transits`,
  hint: (name: string) =>
    `A bi-wheel: ${name}’s natal chart on the inner ring, transiting positions for the chosen date on the outer ring, cast for their natal place.`,
  // The collapsible explainer under the date bar (#1400, #1440, owner review 2026-11-12): the owner's text, closed until opened.
  explainerTitle: 'How to read this screen',
  explainerSummary: 'Playback keys, the bi-wheel, the filter and how to select',
  explainerShow: 'Show explanation',
  explainerHide: 'Hide explanation',
  asOfLabel: 'As of',
  calculating: 'Calculating…',
  error: (message: string) => `Transits could not be calculated. ${message}`,

  // Void-of-course Moon (#402), stated for noon UTC on the chosen date.
  vocVoid: (when: string, since: string, last: string | undefined, nextSign: string, until: string) =>
    `Void-of-course Moon at ${when}: yes — since ${since}${last === undefined ? ' (when it entered its sign)' : ` (last aspect: ${last})`}, until it enters ${nextSign} at ${until}.`,
  vocActive: (when: string, next: string, at: string, sign: string, until: string) =>
    `Void-of-course Moon at ${when}: no — its next aspect is ${next} at ${at}, before it leaves ${sign} at ${until}.`,
  vocBasis: 'Counts the five major aspects to the Sun and Mercury through Pluto, from the moment each is exact.',

  contactsCaption: 'Contacts',
  transitingLabel: 'Transiting',
  aspectLabel: 'Aspect',
  natalLabel: 'Natal',
  transitRingLabel: 'Transit',
  orbLabel: 'Orb',
  applyingLabel: 'State',
  applying: 'Applying',
  separating: 'Separating',
  exact: 'Exact',
  indeterminate: 'Indeterminate',
};

const nl: typeof en = {
  transitsFallback: 'Transits',
  personFallback: 'Persoon',
  thisPerson: 'deze persoon',
  notCompleteTransits: (name: string) =>
    `Het geboorterecord van ${name} is niet volledig genoeg om transits te berekenen. Vul de ontbrekende velden in op de`,
  personPageLink: 'persoonspagina',
  needsKnownTime: (name: string) =>
    `Een transitwiel heeft huizen op beide ringen nodig, dus is een bekende geboortetijd vereist. De geboortetijd van ${name} is onbekend — dezelfde reden waarom hun horoscoop geen huizen heeft.`,

  basisDifferenceNotice: (name: string) =>
    `Transits gebruiken de standaarddierenriem en -huizen met de transitorbs. Een horoscoopzoekopdracht gebruikt de eigen instellingen van ${name}, dus de contacten kunnen verschillen.`,
  heading: (name: string) => `Transits van ${name}`,
  hint: (name: string) =>
    `Een biwiel: de natale horoscoop van ${name} op de binnenring, transiterende posities voor de gekozen datum op de buitenring, berekend voor hun geboorteplaats.`,
  explainerTitle: 'Zo lees je dit scherm',
  explainerSummary: 'Afspeeltoetsen, het biwiel, het filter en hoe je selecteert',
  explainerShow: 'Uitleg tonen',
  explainerHide: 'Uitleg verbergen',
  asOfLabel: 'Vanaf',
  calculating: 'Berekenen…',
  error: (message: string) => `Transits konden niet worden berekend. ${message}`,

  vocVoid: (when: string, since: string, last: string | undefined, nextSign: string, until: string) =>
    `Maan zonder koers op ${when}: ja — sinds ${since}${last === undefined ? ' (toen ze haar teken binnenging)' : ` (laatste aspect: ${last})`}, tot ze ${nextSign} binnengaat om ${until}.`,
  vocActive: (when: string, next: string, at: string, sign: string, until: string) =>
    `Maan zonder koers op ${when}: nee — haar volgende aspect is ${next} om ${at}, voordat ze ${sign} verlaat om ${until}.`,
  vocBasis: 'Telt de vijf hoofdaspecten met de Zon en Mercurius tot en met Pluto, vanaf het moment dat elk exact is.',

  contactsCaption: 'Contacten',
  transitingLabel: 'Transiterend',
  aspectLabel: 'Aspect',
  natalLabel: 'Natal',
  transitRingLabel: 'Transit',
  orbLabel: 'Orb',
  applyingLabel: 'Toestand',
  applying: 'Toenemend',
  separating: 'Afnemend',
  exact: 'Exact',
  indeterminate: 'Onbepaald',
};

export const transitViewMessages = { en, nl };
