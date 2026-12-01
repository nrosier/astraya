/**
 * Message catalogue for `PersonForm.tsx` (#158).
 */
/**
 * @module PersonForm.messages
 * @purpose English/Dutch message catalogue for the birth-data entry/edit form.
 * @conventions Co-located i18n file exporting `{ en, nl }`, consumed via `useMessages()` by the sibling `PersonForm.tsx`.
 * @exports personFormMessages
 */
const en = {
  accuracyRecorded: 'Recorded — from a certificate or record',
  accuracyRemembered: 'Remembered — someone’s recollection',
  accuracyApproximate: 'Approximate — “around teatime”',
  accuracyUnknown: 'Unknown — no time on record',

  newPerson: 'New Person',
  tagline:
    'A one-hour error moves the Ascendant about 15°, so the resolved offset and how it was decided are shown below the fields that produced them.',
  saveFailed: (message: string) => `That did not save, so nothing was changed. ${message}`,

  birthRecordTitle: (name: string) => `Birth record · ${name}`,

  identityCardHeading: 'Identity and birth timestamp',
  identityInfoLabel: 'About the identity and birth timestamp',
  nameLabel: 'Name',
  placeOfBirthLabel: 'Place of birth',
  placeOfBirthPlaceholder: 'Vevay, Indiana',

  dateLabel: 'Date',
  timeLabel: 'Time',
  timeKnownLabel: 'How the time is known',
  sourceLabel: 'Data source',
  sourceNoteLabel: 'Source note (optional)',
  sourceKinds: {
    '': 'Not recorded',
    certificate: 'Birth certificate or registry',
    family: 'Family record',
    memory: 'Remembered',
    collection: 'Chart collection (for example Astro-Databank)',
    other: 'Other',
  },
  nextStep: 'The birth record is complete. Next:',
  nextStepChart: 'open the natal chart.',

  locationCardHeading: 'Location and geocoding',
  latitudeLabel: 'Latitude',
  longitudeLabel: 'Longitude',

  timezoneResolved: 'Timezone resolved',
  timezoneNotResolved: 'Timezone not resolved yet',
  timezoneDetailsTitle: 'Timezone details',
  timezoneShowDetails: 'Show details',
  timezoneHideDetails: 'Hide details',
  overridesTitle: 'Calendar and timezone overrides',
  overridesShow: 'Show overrides',
  overridesHide: 'Hide overrides',
  calendarLabel: 'Calendar',
  calendarAutomatic: 'Automatic',
  calendarGregorian: 'Gregorian',
  calendarJulian: 'Julian',
  utcOffsetOverrideLabel: 'UTC offset override',
  offsetOverridePlaceholder: 'minutes, e.g. -300',
  timezoneOverrideLabel: 'Timezone override',
  timezoneOverridePlaceholder: 'America/Indiana/Vevay',
  timezoneHint:
    'Leave the override empty to use the timezone database. Enter it in minutes east of UTC — a birth certificate that states the offset beats any lookup we can do, and 0 means UTC rather than “no override”.',

  notesCardHeading: 'Notes',
  notesLabel: 'Notes',

  utcOffsetLabel: 'UTC offset',
  derivedFromLabel: 'Derived from',
  timezoneLabel: 'Timezone',
  noneOffsetFromLongitude: 'none — the offset came from longitude or from you',
  calendarResolvedLabel: 'Calendar',
  alsoValidLabel: 'Also valid',
  tzdbLabel: 'Timezone data',
  tzdbHint:
    'The record is resolved against this timezone data and stores it, so a saved chart does not move when a timezone update ships.',

  worthCheckingHeading: 'Worth checking',

  timeUnavailableReason: 'The time is not used while it is set to Unknown. Choose another option above to enter one.',
  unknownTimeHint:
    'With no birth time, houses, the Ascendant and the Midheaven cannot be calculated at all — they are not approximate, they are undefined. Planetary positions are still meaningful, and the Moon moves about 13° a day, so its sign may be uncertain.',

  saving: 'Saving…',
  saveButton: 'Save changes',
  savedButton: 'Saved ✓',
  statusSavedLabel: 'Status: Saved on this device',
  statusSavedTooltip: 'All changes saved on this device',
  statusUnsavedLabel: 'Status: Unsaved changes',
  statusUnsavedTooltip: 'You have unsaved changes',
  fillFieldsHint: 'Fill in the fields marked above to save.',

  lifeEventsHeading: 'Life events',
  lifeEventsHint: 'Dated events in this life. A time is local time at the birth place.',
  lifeEventDateLabel: 'Date',
  lifeEventTimeLabel: 'Time',
  lifeEventLabelLabel: 'What happened',
  lifeEventAdd: 'Add event',
  lifeEventRemove: 'Remove',
  lifeEventUntitled: 'untitled event',
  lifeEventRemoveLabel: (label: string) => `Remove life event: ${label}`,
  lifeEventsCount: (count: number, max: number) => `${String(count)} of ${String(max)} events`,
  lifeEventsAtCap: (max: number) => `You can store at most ${String(max)} events. Remove one to add another.`,
  lifeEventDateRequired: 'Enter the date of the event.',
  lifeEventDateInvalid: 'Enter a real date as YYYY-MM-DD.',
  lifeEventLabelRequired: 'Say what happened.',
  lifeEventLabelTooLong: (max: number) => `Use at most ${String(max)} characters.`,
  lifeEventsFixHint: 'Fix the life events marked above to save.',
  lifeEventsUnreadable: 'The saved life events for this person cannot be read.',
  lifeEventsUnreadableDetail:
    'They are left as they are and cannot be edited here, so saving the birth record will not overwrite them.',

  deleteHeading: 'Danger zone',
  deleteHint:
    'Deleting hides this person and their charts. Nothing is really removed, so it can be undone from the people list.',
  deleteButton: (name: string) => `Delete ${name}`,
  thisPerson: 'this person',
};

const nl: typeof en = {
  accuracyRecorded: 'Vastgelegd — van een certificaat of document',
  accuracyRemembered: 'Herinnerd — iemands herinnering',
  accuracyApproximate: 'Ongeveer — “rond etenstijd”',
  accuracyUnknown: 'Onbekend — geen tijd bekend',

  newPerson: 'Nieuwe persoon',
  tagline:
    'Een fout van een uur verplaatst de Ascendant ongeveer 15°, dus de opgeloste afwijking en hoe die is bepaald staan hieronder bij de velden die ze hebben opgeleverd.',
  saveFailed: (message: string) => `Dat is niet opgeslagen, er is dus niets veranderd. ${message}`,

  birthRecordTitle: (name: string) => `Geboortegegevens · ${name}`,

  identityCardHeading: 'Identiteit en geboortemoment',
  identityInfoLabel: 'Over de identiteit en het geboortemoment',
  nameLabel: 'Naam',
  placeOfBirthLabel: 'Geboorteplaats',
  placeOfBirthPlaceholder: 'Vevay, Indiana',

  dateLabel: 'Datum',
  timeLabel: 'Tijd',
  timeKnownLabel: 'Hoe de tijd bekend is',
  sourceLabel: 'Gegevensbron',
  sourceNoteLabel: 'Notitie bij de bron (optioneel)',
  sourceKinds: {
    '': 'Niet vastgelegd',
    certificate: 'Geboorteakte of register',
    family: 'Familiebron',
    memory: 'Herinnering',
    collection: 'Horoscopencollectie (bijvoorbeeld Astro-Databank)',
    other: 'Anders',
  },
  nextStep: 'De geboortegegevens zijn compleet. Vervolgens:',
  nextStepChart: 'de horoscoop openen.',

  locationCardHeading: 'Plaats en zoeken',
  latitudeLabel: 'Breedtegraad',
  longitudeLabel: 'Lengtegraad',

  timezoneResolved: 'Tijdzone opgelost',
  timezoneNotResolved: 'Tijdzone nog niet opgelost',
  timezoneDetailsTitle: 'Tijdzonedetails',
  timezoneShowDetails: 'Toon details',
  timezoneHideDetails: 'Verberg details',
  overridesTitle: 'Kalender en tijdzone overschrijven',
  overridesShow: 'Toon overschrijvingen',
  overridesHide: 'Verberg overschrijvingen',
  calendarLabel: 'Kalender',
  calendarAutomatic: 'Automatisch',
  calendarGregorian: 'Gregoriaans',
  calendarJulian: 'Juliaans',
  utcOffsetOverrideLabel: 'UTC-afwijking overschrijven',
  offsetOverridePlaceholder: 'minuten, bijv. -300',
  timezoneOverrideLabel: 'Tijdzone overschrijven',
  timezoneOverridePlaceholder: 'America/Indiana/Vevay',
  timezoneHint:
    'Laat de overschrijving leeg om de tijdzonedatabase te gebruiken. Voer deze in minuten oost van UTC in — een geboortecertificaat dat de afwijking vermeldt, verslaat elke opzoeking die wij kunnen doen, en 0 betekent UTC in plaats van “geen overschrijving”.',

  notesCardHeading: 'Notities',
  notesLabel: 'Notities',

  utcOffsetLabel: 'UTC-afwijking',
  derivedFromLabel: 'Afgeleid van',
  timezoneLabel: 'Tijdzone',
  noneOffsetFromLongitude: 'geen — de afwijking kwam van de lengtegraad of van jou',
  calendarResolvedLabel: 'Kalender',
  alsoValidLabel: 'Ook geldig',
  tzdbLabel: 'Tijdzonedata',
  tzdbHint:
    'Het record is opgelost tegen deze tijdzonedata en slaat die op, zodat een opgeslagen horoscoop niet verschuift wanneer een tijdzone-update uitkomt.',

  worthCheckingHeading: 'Het controleren waard',

  timeUnavailableReason:
    'De tijd wordt niet gebruikt zolang die op Onbekend staat. Kies hierboven een andere optie om een tijd in te vullen.',
  unknownTimeHint:
    'Zonder geboortetijd kunnen huizen, de Ascendant en het Hemelmidden helemaal niet worden berekend — ze zijn niet bij benadering, ze zijn onbepaald. Planeetposities blijven wel betekenisvol, en de Maan verplaatst ongeveer 13° per dag, dus haar teken kan onzeker zijn.',

  saving: 'Opslaan…',
  saveButton: 'Wijzigingen opslaan',
  savedButton: 'Opgeslagen ✓',
  statusSavedLabel: 'Status: opgeslagen op dit apparaat',
  statusSavedTooltip: 'Alle wijzigingen zijn opgeslagen op dit apparaat',
  statusUnsavedLabel: 'Status: niet-opgeslagen wijzigingen',
  statusUnsavedTooltip: 'Je hebt niet-opgeslagen wijzigingen',
  fillFieldsHint: 'Vul de hierboven gemarkeerde velden in om op te slaan.',

  lifeEventsHeading: 'Levensgebeurtenissen',
  lifeEventsHint: 'Gedateerde gebeurtenissen in dit leven. Een tijd is lokale tijd op de geboorteplaats.',
  lifeEventDateLabel: 'Datum',
  lifeEventTimeLabel: 'Tijd',
  lifeEventLabelLabel: 'Wat er gebeurde',
  lifeEventAdd: 'Gebeurtenis toevoegen',
  lifeEventRemove: 'Verwijderen',
  lifeEventUntitled: 'naamloze gebeurtenis',
  lifeEventRemoveLabel: (label: string) => `Levensgebeurtenis verwijderen: ${label}`,
  lifeEventsCount: (count: number, max: number) => `${String(count)} van ${String(max)} gebeurtenissen`,
  lifeEventsAtCap: (max: number) =>
    `Je kunt maximaal ${String(max)} gebeurtenissen bewaren. Verwijder er een om een andere toe te voegen.`,
  lifeEventDateRequired: 'Vul de datum van de gebeurtenis in.',
  lifeEventDateInvalid: 'Vul een echte datum in als JJJJ-MM-DD.',
  lifeEventLabelRequired: 'Vul in wat er gebeurde.',
  lifeEventLabelTooLong: (max: number) => `Gebruik hoogstens ${String(max)} tekens.`,
  lifeEventsFixHint: 'Herstel de hierboven gemarkeerde levensgebeurtenissen om op te slaan.',
  lifeEventsUnreadable: 'De bewaarde levensgebeurtenissen van deze persoon kunnen niet worden gelezen.',
  lifeEventsUnreadableDetail:
    'Ze blijven zoals ze zijn en kunnen hier niet worden bewerkt, dus opslaan van de geboortegegevens overschrijft ze niet.',

  deleteHeading: 'Gevarenzone',
  deleteHint:
    'Verwijderen verbergt deze persoon en hun horoscopen. Er wordt niets echt verwijderd, dus het kan ongedaan worden gemaakt vanuit de personenlijst.',
  deleteButton: (name: string) => `${name} verwijderen`,
  thisPerson: 'deze persoon',
};

export const personFormMessages = { en, nl };
