/**
 * A small cross-engine gate for the PWA and local storage (#2127). It runs on Chromium, Firefox and WebKit
 * (`playwright.config.ts`); every other spec stays on Chromium.
 *
 * Four checks, each on the engine's own service worker, IndexedDB and Web Locks:
 *   1. startup                 -> `#/people` loads and the worker controls the page.
 *   2. offline reload          -> a prepared natal chart and its interpretation text (the corpus, #2089) survive a
 *                                 real offline reload (`context.setOffline(true)`).
 *   3. two tabs, one writer    -> two tabs share one IndexedDB store; only one writes at a time (`store/tab-lock`).
 *   4. update activation       -> a changed `sw.js` is offered as "An updated version is ready." and activates on
 *                                 "Reload to update", keeping the stored person.
 *
 * Firefox answers `navigator.storage.persist()` with a permission prompt that nothing in automation can accept, so the
 * call never settles and `openStore` (which awaits it, `store/persist`) leaves the app on "Opening your local data…".
 * `freshContext` below therefore refuses persistence up front, which the app already handles as the 'evictable' state.
 *
 * Contexts are created fresh and people are made through the UI: the seeded contexts of `global-setup.ts` hold
 * IndexedDB state that Chromium wrote, which another engine cannot read.
 */
import { cpSync, mkdtempSync, appendFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import type { FastifyInstance } from 'fastify';
import { build } from '../server/index.ts';
import { EINSTEIN } from './shared-people.ts';
import { createPerson, gotoAndSettle, openNatalChart, reloadAndSettle } from './support.ts';

const MARIC = { name: 'Mileva Marić', date: '1875-12-19', latitude: '45.2', longitude: '20.3' };
const BORN = { name: 'Max Born', date: '1882-12-11', latitude: '51.1', longitude: '17.0' };

/** The corpus chunk paths the automatic warm must have cached, one per locale. */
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

async function listen(server: FastifyInstance): Promise<string> {
  await server.listen({ port: 0, host: '127.0.0.1' });
  const address = server.server.address();
  if (address === null || typeof address === 'string') throw new Error('server did not bind to a port');
  return `http://127.0.0.1:${String(address.port)}`;
}

test.beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'astraya-e2e-'));
  process.env.LOG_LEVEL = 'silent';
  app = await build({ dbPath: join(dir, 'astraya.db') });
  baseUrl = await listen(app);
});

test.afterAll(async () => {
  await app.close();
  rmSync(dir, { recursive: true, force: true });
});

/** A fresh context whose `navigator.storage.persist()` answers `false` at once instead of waiting on a prompt. */
async function freshContext(browser: Browser): Promise<BrowserContext> {
  const context = await browser.newContext();
  await context.addInitScript("if ('storage' in navigator) navigator.storage.persist = () => Promise.resolve(false);");
  return context;
}

function controlled(page: Page): Promise<boolean> {
  return page.evaluate<boolean>("'serviceWorker' in navigator && navigator.serviceWorker.controller !== null");
}

test('startup: the People list loads under a controlling service worker', async ({ browser }) => {
  const context = await freshContext(browser);
  try {
    const page = await context.newPage();
    await gotoAndSettle(page, `${baseUrl}/#/people`);
    await expect(page.getByRole('heading', { name: 'People', exact: true }).first()).toBeVisible();
    await expect.poll(() => controlled(page)).toBe(true);
  } finally {
    await context.close();
  }
});

test('offline reload of a prepared chart shows the wheel, the person and the interpretation text', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const context = await freshContext(browser);
  try {
    const page = await context.newPage();
    await gotoAndSettle(page, `${baseUrl}/#/people`);
    await createPerson(page, EINSTEIN);
    await openNatalChart(page);
    await expect(page.locator('div.chart-wheel')).toBeVisible();
    await expect(page.getByText('Preparing offline use')).toHaveCount(0, { timeout: 120_000 });
    await expect
      .poll(() => page.evaluate<string[]>(CACHED_CORPUS_PATHS), { timeout: 120_000 })
      .toEqual(expect.arrayContaining(CORPUS_PATHS));

    await context.setOffline(true);
    try {
      await page.reload();
      await expect(page.locator('div.chart-wheel')).toBeVisible({ timeout: 60_000 });

      await page.getByRole('link', { name: 'Interpretation', exact: true }).click();
      await expect(page.locator('section.report-section li.report-paragraph').first()).toBeVisible({
        timeout: 60_000,
      });
      await expect(page.getByText(/Could not load the interpretation/)).toHaveCount(0);

      await page.goto(`${baseUrl}/#/people`);
      await expect(page.getByText(EINSTEIN.name, { exact: true }).first()).toBeVisible();
    } finally {
      await context.setOffline(false);
    }
  } finally {
    await context.close();
  }
});

test('two tabs on one IndexedDB store keep the people of both writers', async ({ browser }) => {
  const context = await freshContext(browser);
  try {
    const tabA = await context.newPage();
    await gotoAndSettle(tabA, `${baseUrl}/#/people`);
    await createPerson(tabA, EINSTEIN);

    const tabB = await context.newPage();
    await gotoAndSettle(tabB, `${baseUrl}/#/people`);
    await expect(tabB.getByText(EINSTEIN.name, { exact: true }).first()).toBeVisible();

    // Closing A releases the writer lock (`store/tab-lock`); B reloads to take it, then writes.
    await tabA.close();
    await reloadAndSettle(tabB);
    await createPerson(tabB, MARIC);

    const tabC = await context.newPage();
    await gotoAndSettle(tabC, `${baseUrl}/#/people`);
    await reloadAndSettle(tabC);
    await expect(tabC.getByText(EINSTEIN.name, { exact: true }).first()).toBeVisible();
    await expect(tabC.getByText(MARIC.name, { exact: true }).first()).toBeVisible();
  } finally {
    await context.close();
  }
});

test('a changed service worker is offered, activates on request and keeps the stored person', async ({ browser }) => {
  const copy = mkdtempSync(join(tmpdir(), 'astraya-e2e-dist-'));
  cpSync('dist', copy, { recursive: true });
  const updateApp = await build({ dbPath: join(dir, 'update.db'), distRoot: copy });
  const updateUrl = await listen(updateApp);
  const context = await freshContext(browser);
  try {
    const page = await context.newPage();
    await gotoAndSettle(page, `${updateUrl}/#/people`);
    await createPerson(page, BORN);
    await expect.poll(() => controlled(page)).toBe(true);

    appendFileSync(join(copy, 'sw.js'), '\n// update #2127\n');
    await page.evaluate<unknown>(
      'navigator.serviceWorker.getRegistration().then((registration) => registration?.update())',
    );

    await expect(page.getByText('An updated version is ready.')).toBeVisible({ timeout: 60_000 });
    await page.getByRole('button', { name: 'Reload to update', exact: true }).click();

    await expect(page.getByText('An updated version is ready.')).toHaveCount(0, { timeout: 60_000 });
    await expect.poll(() => controlled(page)).toBe(true);
    await page.goto(`${updateUrl}/#/people`);
    await expect(page.getByText(BORN.name, { exact: true }).first()).toBeVisible();
  } finally {
    await context.close();
    await updateApp.close();
    rmSync(copy, { recursive: true, force: true });
  }
});
