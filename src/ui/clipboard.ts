/**
 * Copy-to-clipboard helper (#2110). Every Copy action goes through `copyText`, which checks that the Clipboard API is
 * present, catches a refused write and reports the result, so each caller can announce it through `StatusMessage`.
 *
 * @module ui/clipboard
 * @purpose Shared copy-to-clipboard helper with feature detection, returning a copied, failed or unavailable outcome.
 * @conventions Pure TypeScript with no DOM rendering; the host is injectable (defaults to `navigator`) so tests need no browser; `writeText` is never destructured, so the unbound-method lint rule holds; callers render the outcome text from `clipboard.messages.ts`.
 * @exports CopyOutcome, ClipboardHost, copyText
 */

/** What a copy did: written, refused by the browser, or not possible here (no API, e.g. an insecure origin). */
export type CopyOutcome = 'copied' | 'failed' | 'unavailable';

/** The part of `navigator` a copy needs; tests pass their own. */
export interface ClipboardHost {
  readonly clipboard?: Partial<Pick<Clipboard, 'writeText'>> | undefined;
}

/**
 * Writes `text` to the clipboard and reports the outcome. Never throws: a missing API yields `'unavailable'`, and a
 * rejected write (for example a permission denial) yields `'failed'`.
 */
export async function copyText(text: string, host: ClipboardHost = navigator): Promise<CopyOutcome> {
  const clipboard = host.clipboard;
  if (clipboard?.writeText === undefined) return 'unavailable';
  try {
    await clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'failed';
  }
}
