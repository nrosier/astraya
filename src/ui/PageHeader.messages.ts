/**
 * Message catalogue for `PageHeader.tsx` (#506/#509).
 */
/**
 * @module ui/PageHeader.messages
 * @purpose English/Dutch i18n strings for the content header's export dropdown and status text.
 * @conventions Co-located i18n file exporting `{ en, nl }`, consumed via `useMessages()`.
 * @exports pageHeaderMessages
 */
const en = {
  exportLabel: 'Export',
  exportPreparing: (what: string) => `Preparing ${what}…`,
  exportDone: (what: string) => `${what} exported.`,
  exportFailed: (message: string) => `The export failed: ${message}`,
  editBasis: 'Edit',
  editBasisLabel: 'Edit calculation basis in Preferences',
  editBasisPersonLabel: 'Edit calculation basis in this person’s chart settings',
};

const nl: typeof en = {
  exportLabel: 'Exporteren',
  exportPreparing: (what: string) => `${what} voorbereiden…`,
  exportDone: (what: string) => `${what} geëxporteerd.`,
  exportFailed: (message: string) => `De export is mislukt: ${message}`,
  editBasis: 'Bewerken',
  editBasisLabel: 'Berekeningsbasis bewerken in Voorkeuren',
  editBasisPersonLabel: 'Berekeningsbasis bewerken in de horoscoopinstellingen van deze persoon',
};

export const pageHeaderMessages = { en, nl };
