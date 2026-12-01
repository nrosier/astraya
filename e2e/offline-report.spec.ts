/**
 * An offline reload of a prepared report shows its interpretation text, in English and in Dutch (#2089).
 *
 * The service worker caches the two corpus chunks (`/corpus/en.json`, `/corpus/nl.json`) during the automatic warm
 * (#2164). This spec waits until that warm has put both chunks in Cache Storage, opens a shared person's
 * Interpretation report online, then takes the context offline with `context.setOffline(true)` (real offline, not a
 * route abort), reloads, and asserts that the reading text is still shown, in each language.
 *
 * Base path: this spec runs the production build at the root (the e2e build has no base path), so it does not cover
 * the GitHub Pages `/Astraya/` case. That case is covered by the unit test of the warm URL instead:
 * test/pwa-warm.test.ts, the URL-equality test for `/Astraya/` against `CORPUS_BASE_URL`.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import type { FastifyInstance } from 'fastify';
import { build } from '../server/index.ts';
import { EINSTEIN, newSeededContext, openSharedPerson } from './shared-people.ts';
import { gotoAndSettle, setLanguage } from './support.ts';

/** The corpus chunk paths the automatic warm must have cached, one per locale (#2164). */
const CORPUS_PATHS = ['/corpus/en.json', '/corpus/nl.json'];

/** The pathnames of every entry in the app's corpus cache (`astraya-corpus-<version>`), read from Cache Storage. */
const CACHED_CORPUS_PATHS = `caches.keys().then(async (keys) => {
  const paths = [];
  for (const key of keys) {
    if (!key.startsWith('astraya-corpus-')) continue;
    const cache = await caches.open(key);
    for (const request of await cache.keys()) paths.push(new URL(request.url).pathname);
  }
  return paths;
})`;

let dir: string;
let app: FastifyInstance;
let baseUrl: string;

test.beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'astraya-e2e-'));
  process.env.LOG_LEVEL = 'silent';
  app = await build({ dbPath: join(dir, 'astraya.db') });
  await app.listen({ port: 0, host: '127.0.0.1' });
  const address = app.server.address();
  if (address === null || typeof address === 'string') throw new Error('server did not bind to a port');
  baseUrl = `http://127.0.0.1:${String(address.port)}`;
});

test.afterAll(async () => {
  await app.close();
  rmSync(dir, { recursive: true, force: true });
});

/** The first reading paragraph of the report: a `li.report-paragraph` in one of the report's sections. */
function firstReadingParagraph(page: Page) {
  return page.locator('section.report-section li.report-paragraph').first();
}

/** Waits until the automatic warm has cached both locales' corpus chunks (#2164). The page must already be controlled by the worker. */
async function waitForCorpusWarm(page: Page): Promise<void> {
  await page.evaluate<unknown>('navigator.serviceWorker.ready.then(() => true)');
  await expect
    .poll(() => page.evaluate<string[]>(CACHED_CORPUS_PATHS), { timeout: 120_000 })
    .toEqual(expect.arrayContaining(CORPUS_PATHS));
}

/** Opens the shared Einstein person's report through the given sidebar label, and waits for its reading text. */
async function openReport(page: Page, navLabel: string): Promise<void> {
  await openSharedPerson(page, baseUrl, EINSTEIN);
  await page.getByRole('link', { name: navLabel, exact: true }).click();
  await expect(firstReadingParagraph(page)).toBeVisible({ timeout: 60_000 });
}

/**
 * Takes the context offline for real (Playwright's network switch, not a route abort), reloads, and asserts the
 * reading text is still shown with the same words as online. The reload can only be served by the worker's caches.
 */
async function expectOfflineReportReload(context: BrowserContext, page: Page): Promise<void> {
  const paragraph = firstReadingParagraph(page);
  // textContent, not innerText: toHaveText compares against textContent, and innerText adds line breaks between blocks.
  const onlineText = ((await paragraph.textContent()) ?? '').trim();
  expect(onlineText.length).toBeGreaterThan(0);

  await context.setOffline(true);
  try {
    await page.reload();
    await expect(firstReadingParagraph(page)).toBeVisible({ timeout: 60_000 });
    await expect(firstReadingParagraph(page)).toHaveText(onlineText);
    await expect(page.getByText(/Could not load the interpretation/)).toHaveCount(0);
  } finally {
    await context.setOffline(false);
  }
}

test('an offline reload of the English report shows its interpretation text', async ({ browser }) => {
  test.setTimeout(240_000);
  const context = await newSeededContext(browser, baseUrl);
  try {
    const page = await context.newPage();
    await gotoAndSettle(page, `${baseUrl}/#/people`);
    await waitForCorpusWarm(page);

    await openReport(page, 'Interpretation');
    await expectOfflineReportReload(context, page);
  } finally {
    await context.close();
  }
});

test('an offline reload of the Dutch report shows its interpretation text', async ({ browser }) => {
  test.setTimeout(240_000);
  const context = await newSeededContext(browser, baseUrl);
  try {
    const page = await context.newPage();
    await gotoAndSettle(page, `${baseUrl}/#/people`);
    await waitForCorpusWarm(page);

    await setLanguage(page, 'NL');
    await openReport(page, 'Interpretatie');
    await expectOfflineReportReload(context, page);
  } finally {
    await context.close();
  }
});
