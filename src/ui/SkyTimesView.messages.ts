/** Message catalogue for `SkyTimesView.tsx` (#2064). */
/**
 * @module SkyTimesView.messages
 * @purpose English/Dutch i18n strings for the Sky Times tool screen: the date and place form, the table of rise, culmination and set times, and the circumpolar and never-rises statuses.
 * @conventions Co-located i18n file exporting `{ en, nl }`, consumed by SkyTimesView.tsx via `useMessages(skyTimesViewMessages)`; `nl` is typed as `typeof en`.
 * @exports skyTimesViewMessages
 */
const en = {
  heading: 'Sky Times',
  basis: 'Visual horizon (upper limb, with refraction) · Topocentric Moon',
  hint: 'When each body rises, culminates, sets and reaches its lowest point on one day at one place, in the place’s own time and in UT. Found from the ephemeris alone, with no birth chart involved.',
  settingsHeading: 'Date and place',
  dateLabel: 'Date (local)',
  dateHelp: 'The calendar day at the place, 1800 to 2399.',
  latitudeLabel: 'Latitude',
  longitudeLabel: 'Longitude',
  showButton: 'Show times',
  calculating: 'Calculating…',
  emptyState: 'Pick a place and a date to see the times.',
  fieldErrors: {
    date: 'Enter the date as a real calendar date.',
    latitude: 'Enter a latitude from -90 to 90.',
    longitude: 'Enter a longitude from -180 to 180.',
  },
  error: (message: string) => `The times could not be calculated. ${message}`,
  summaryHeading: 'Where and when',
  placeLabel: 'Place',
  dateFactLabel: 'Date',
  zoneLabel: 'Local time',
  lmt: 'Local Mean Time, from the longitude (before standard time)',
  conventions:
    'Rise and set are when the upper edge of the disc meets the horizon, with refraction; the Moon is seen from the place (topocentric), as almanacs give it. Each time is the first one after local midnight that falls on the day.',
  tableCaption: 'Sky Times',
  bodyColumn: 'Body',
  statusColumn: 'Status',
  eventColumn: {
    rise: 'Rise',
    culminate: 'Upper culmination',
    set: 'Set',
    anticulminate: 'Lower culmination',
  },
  localColumn: (event: string) => `${event} (local)`,
  utColumn: (event: string) => `${event} (UT)`,
  status: {
    'rises-and-sets': 'Rises and sets',
    circumpolar: 'Circumpolar',
    'never-rises': 'Never rises',
  },
  circumpolarCell: 'Always up',
  neverRisesCell: 'Never up',
  noneThisDay: 'None this day',
  withDate: (time: string, date: string) => `${time} (${date})`,
};

const nl: typeof en = {
  heading: 'Hemeltijden',
  basis: 'Zichtbare horizon (bovenrand, met refractie) · Topocentrische Maan',
  hint: 'Wanneer elk hemellichaam op één dag op één plaats opkomt, culmineert, ondergaat en zijn laagste punt bereikt, in de tijd van de plaats en in UT. Berekend uit alleen de efemeriden, zonder geboortehoroscoop.',
  settingsHeading: 'Datum en plaats',
  dateLabel: 'Datum (lokaal)',
  dateHelp: 'De kalenderdag op de plaats, 1800 tot 2399.',
  latitudeLabel: 'Breedte',
  longitudeLabel: 'Lengte',
  showButton: 'Tijden tonen',
  calculating: 'Berekenen…',
  emptyState: 'Kies een plaats en een datum om de tijden te zien.',
  fieldErrors: {
    date: 'Vul de datum in als een echte kalenderdatum.',
    latitude: 'Vul een breedte in van -90 tot 90.',
    longitude: 'Vul een lengte in van -180 tot 180.',
  },
  error: (message: string) => `De tijden konden niet worden berekend. ${message}`,
  summaryHeading: 'Waar en wanneer',
  placeLabel: 'Plaats',
  dateFactLabel: 'Datum',
  zoneLabel: 'Lokale tijd',
  lmt: 'Plaatselijke middelbare tijd, uit de lengte (van voor de standaardtijd)',
  conventions:
    'Opkomst en ondergang zijn de momenten waarop de bovenrand van de schijf de horizon raakt, met refractie; de Maan is gezien vanaf de plaats (topocentrisch), zoals almanakken die geven. Elke tijd is de eerste na lokale middernacht die op de dag valt.',
  tableCaption: 'Hemeltijden',
  bodyColumn: 'Hemellichaam',
  statusColumn: 'Status',
  eventColumn: {
    rise: 'Opkomst',
    culminate: 'Bovenculminatie',
    set: 'Ondergang',
    anticulminate: 'Benedenculminatie',
  },
  localColumn: (event: string) => `${event} (lokaal)`,
  utColumn: (event: string) => `${event} (UT)`,
  status: {
    'rises-and-sets': 'Komt op en gaat onder',
    circumpolar: 'Circumpolair',
    'never-rises': 'Komt niet op',
  },
  circumpolarCell: 'Altijd boven',
  neverRisesCell: 'Nooit boven',
  noneThisDay: 'Niet op deze dag',
  withDate: (time: string, date: string) => `${time} (${date})`,
};

export const skyTimesViewMessages = { en, nl };
