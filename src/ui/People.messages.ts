/**
 * Message catalogue for `People.tsx` (#158).
 */
/**
 * @module People.messages
 * @purpose English/Dutch i18n strings for the People list screen: creation, the incomplete-birth-record hint, and the deleted/restore section.
 * @conventions Co-located i18n file exporting `{ en, nl }`, consumed by People.tsx via `useMessages(peopleMessages)`; `nl` is typed as `typeof en`.
 * @exports peopleMessages
 */
const en = {
  heading: 'People',
  tagline:
    'Charts belong to a person, so this is where they start. Signed out, everything here is stored on this device. Signed in, it also syncs to this server.',
  saveFailed: 'That did not save.',
  addPerson: 'Add a person',
  toolbarLabel: 'Find people',
  quickFilterLabel: 'Filter by name or place',
  chartQuery: 'Chart query',
  openWithSearchBasis: 'Open with search basis',
  openWithSearchBasisLabel: (name: string) => `Open ${name}’s progressions with the Chart query basis`,
  chartQueryCount: (n: string) => `Chart query (${n})`,
  savedSearches: 'Saved searches',
  noFilterMatch: 'No one matches this filter.',
  clearFilter: 'Clear the filter',
  importData: 'Import data',
  empty:
    'Nobody yet. Add a person and their birth record; a chart can be drawn once the date, time and coordinates are in.',
  unnamed: 'Unnamed',
  hintPrefix: 'A',
  hintSuffix:
    'after an offset means resolving it raised something — a timezone boundary, an hour the clocks repeated, or a date before standard time. Open the person to see what and to overrule it.',
  deletedHeading: 'Deleted',
  restore: 'Restore',
  deletePermanently: 'Delete permanently',
  unnamedPersonPlaceholder: 'this person',
  confirmHeading: 'Delete this person permanently?',
  confirmDelete: (name: string) => `Permanently delete ${name}? This cannot be undone.`,
};

const nl: typeof en = {
  heading: 'Personen',
  tagline:
    'Horoscopen horen bij een persoon, dus hier begint het. Uitgelogd wordt alles hier op dit apparaat opgeslagen. Ingelogd wordt het ook met deze server gesynchroniseerd.',
  saveFailed: 'Dat is niet opgeslagen.',
  addPerson: 'Persoon toevoegen',
  toolbarLabel: 'Personen zoeken',
  quickFilterLabel: 'Filteren op naam of plaats',
  chartQuery: 'Horoscoopzoekopdracht',
  openWithSearchBasis: 'Openen met zoekbasis',
  openWithSearchBasisLabel: (name: string) => `Progressies van ${name} openen met de zoekbasis`,
  chartQueryCount: (n: string) => `Horoscoopzoekopdracht (${n})`,
  savedSearches: 'Opgeslagen zoekopdrachten',
  noFilterMatch: 'Niemand voldoet aan dit filter.',
  clearFilter: 'Filter wissen',
  importData: 'Gegevens importeren',
  empty:
    'Nog niemand. Voeg een persoon en hun geboortegegevens toe; een horoscoop kan worden getekend zodra de datum, tijd en coördinaten bekend zijn.',
  unnamed: 'Naamloos',
  hintPrefix: 'Een',
  hintSuffix:
    'na een offset betekent dat het herleiden ervan iets opleverde — een tijdzonegrens, een uur dat de klok herhaalde, of een datum van vóór de standaardtijd. Open de persoon om te zien wat, en om het te overschrijven.',
  deletedHeading: 'Verwijderd',
  restore: 'Herstellen',
  deletePermanently: 'Definitief verwijderen',
  unnamedPersonPlaceholder: 'deze persoon',
  confirmHeading: 'Deze persoon definitief verwijderen?',
  confirmDelete: (name: string) => `${name} definitief verwijderen? Dit kan niet ongedaan worden gemaakt.`,
};

export const peopleMessages = { en, nl };
