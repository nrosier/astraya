/**
 * Message catalogue for `clipboard.ts` (#2110).
 */
/**
 * @module clipboard.messages
 * @purpose English/Dutch strings announcing the outcome of a Copy action: copied, refused by the browser, or unavailable.
 * @conventions Co-located i18n file exporting `{ en, nl }`, consumed by the Copy callers via `useMessages(clipboardMessages)`; `nl` is typed as `typeof en`.
 * @exports clipboardMessages
 */
const en = {
  copied: 'Copied to the clipboard.',
  failed: 'Could not copy: the browser did not allow access to the clipboard.',
  unavailable: 'Copying is not available in this browser or on this connection.',
};

const nl: typeof en = {
  copied: 'Naar het klembord gekopieerd.',
  failed: 'Kopiëren is mislukt: de browser gaf geen toegang tot het klembord.',
  unavailable: 'Kopiëren is niet beschikbaar in deze browser of via deze verbinding.',
};

export const clipboardMessages = { en, nl };
