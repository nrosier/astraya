/**
 * @module ui/import-file-limit.messages
 * @purpose English/Dutch copy for the refusal of an import file over the shared size limit (#2113).
 * @conventions Co-located `{ en, nl }` catalogue with exact key parity; sizes arrive already formatted in the reader's notation.
 * @exports importFileLimitMessages
 */
const en = {
  tooLarge: (size: string, limit: string) => `This file is ${size} MB. Files up to ${limit} MB can be imported.`,
};

const nl: typeof en = {
  tooLarge: (size: string, limit: string) =>
    `Dit bestand is ${size} MB. Bestanden tot ${limit} MB kunnen worden geïmporteerd.`,
};

export const importFileLimitMessages = { en, nl };
