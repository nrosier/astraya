/**
 * @module ui/import-file-limit
 * @purpose The one size limit for every import file picker, checked before the file is read (#2113).
 * @conventions Pure; the limit is an owner decision recorded on #2113 (50 MiB). A file over it is refused with a localized message and never read.
 * @exports IMPORT_FILE_MAX_BYTES, importFileTooLargeText
 */
import { formatDecimal } from './format.js';
import { importFileLimitMessages } from './import-file-limit.messages.js';
import type { Locale } from '../interpretation/locales.js';

export const IMPORT_FILE_MAX_BYTES = 50 * 1024 * 1024;

const MIB = 1024 * 1024;

/** The refusal text for a file over the limit, or `undefined` when the file may be read. The size is rounded up, so it always reads above the limit. */
export function importFileTooLargeText(file: Pick<File, 'size'>, locale: Locale): string | undefined {
  if (file.size <= IMPORT_FILE_MAX_BYTES) return undefined;
  return importFileLimitMessages[locale].tooLarge(
    formatDecimal(Math.ceil((file.size / MIB) * 10) / 10, 1, locale),
    formatDecimal(IMPORT_FILE_MAX_BYTES / MIB, 1, locale),
  );
}
