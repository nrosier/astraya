/**
 * A saved horary judgment survives an export and restore into a clean profile (#2090). A reader saves a judgment for a
 * question, exports the full file from Preferences with "Include question text" ticked, and restores it into a second,
 * empty browser profile, where the judgment appears with its question and with the summary as it was saved. Restoring
 * the same file again adds nothing. Exporting with the box unticked leaves the question text out of the file, and the
 * judgment still restores, without its question. Real server, real browser storage, signed out.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import type { FastifyInstance } from 'fastify';
import { build } from '../server/index.ts';
import { EINSTEIN, newSeededContext, openSharedPerson } from './shared-people.ts';
import { gotoAndSettle, openTool } from './support.ts';

let dir: string;
let app: FastifyInstance;
let baseUrl: string;

/** A distinctive question, so the list and the file can be searched for it exactly. */
const QUESTION = 'Where is the lost ring?';
/** How a judgment is labelled when its question text is not in the file (HoraryJudgments, `noQuestion`). */
const NO_QUESTION_LABEL = 'No question';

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

/** Casts the London chart the horary golden path uses (the same moment and place, so the chart is known to work). */
async function castLondonChart(page: Page): Promise<void> {
  await page.getByLabel('Date the question was asked').fill('2024-03-08');
  await page.getByLabel('Local time').fill('12:00');
  await page.getByLabel('Latitude', { exact: true }).fill('51.5072');
  await page.getByLabel('Longitude', { exact: true }).fill('-0.1276');
  await page.getByRole('button', { name: 'Cast chart', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Considerations before judgment' })).toBeVisible({
    timeout: 60_000,
  });
}

/** Chooses a file through Preferences > Data & Privacy > Restore from File, which stages it for review. */
async function stageRestoreFile(page: Page, file: string): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Restore from File...', exact: true }).click();
  await (await chooser).setFiles(file);
}

/** Opens the saved judgment's card in the Horary chart's Saved judgments list, and returns the Judgment summary shown. */
async function openSavedJudgment(page: Page, name: string): Promise<string> {
  await page.getByRole('button', { name: `Open ${name}`, exact: true }).click();
  const summary = page.locator('.horary-saved-opened .horary-saved-record dt:text-is("Judgment") + dd');
  await expect(summary).toBeVisible();
  return ((await summary.textContent()) ?? '').trim();
}

/** Clicks Export JSON (Full) and returns the downloaded file's path. The caller sets the question-text box first. */
async function downloadFullExport(page: Page): Promise<string> {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export JSON (Full)', exact: true }).click(),
  ]);
  return download.path();
}

test('a saved horary judgment survives an export and restore into a clean profile (#2090)', async ({ browser }) => {
  test.setTimeout(300_000);

  let source: BrowserContext | undefined;
  let clean: BrowserContext | undefined;
  let bare: BrowserContext | undefined;
  try {
    let page: Page;
    let summarySaved = '';
    let withText = '';

    await test.step('1. save a horary judgment through the Horary chart screen', async () => {
      source = await newSeededContext(browser, baseUrl);
      page = await source.newPage();
      await openSharedPerson(page, baseUrl, EINSTEIN);
      await openTool(page, 'Horary chart');
      await expect(page.getByRole('heading', { name: 'Horary chart', level: 2 })).toBeVisible();
      await page.getByLabel('The question asked', { exact: true }).fill(QUESTION);
      await castLondonChart(page);
      await page.getByRole('button', { name: 'Save judgment', exact: true }).click();
      await expect(page.getByText(`Saved “${QUESTION}”.`, { exact: true })).toBeVisible();
      await expect(page.locator('.horary-saved-list .name', { hasText: QUESTION })).toHaveCount(1);
      // The summary as it was saved, read from this profile's stored record before the export.
      summarySaved = await openSavedJudgment(page, QUESTION);
    });

    await test.step('2. export the full file with Include question text ticked', async () => {
      await gotoAndSettle(page, `${baseUrl}/#/preferences/data`);
      const includeText = page.getByRole('checkbox', { name: /^Include question text/ });
      await includeText.check();
      await expect(includeText).toBeChecked();
      withText = await downloadFullExport(page);
      const archive = JSON.parse(readFileSync(withText, 'utf8')) as {
        version: number;
        horary?: { judgments: { question?: string }[]; questionsExcluded?: number };
      };
      expect(archive.version).toBe(5);
      expect(archive.horary?.judgments).toHaveLength(1);
      expect(archive.horary?.judgments[0]?.question).toBe(QUESTION);
      expect(archive.horary?.questionsExcluded ?? 0).toBe(0);
    });

    let other: Page;
    await test.step('3. restore the file into a new clean profile and confirm', async () => {
      clean = await browser.newContext();
      other = await clean.newPage();
      await gotoAndSettle(other, `${baseUrl}/#/preferences/data`);
      await stageRestoreFile(other, withText);
      await expect(other.getByText(/Saved judgments: 1 new, 0 already here/)).toBeVisible();
      await other.getByRole('button', { name: 'Apply restore', exact: true }).click();
      await other.getByRole('dialog').getByRole('button', { name: 'Restore now', exact: true }).click();
      // After a restore the app opens the people list (#1921).
      await expect.poll(() => new URL(other.url()).hash).toBe('#/people');
    });

    await test.step('4. the judgment appears with its question and the summary as saved', async () => {
      await openTool(other, 'Horary chart');
      await expect(other.locator('.horary-saved-list .name', { hasText: QUESTION })).toHaveCount(1);
      const summaryRestored = await openSavedJudgment(other, QUESTION);
      await expect(other.locator('.horary-saved-opened .horary-saved-record dt:text-is("Question") + dd')).toHaveText(
        QUESTION,
      );
      expect(summaryRestored).toBe(summarySaved);
    });

    await test.step('5. restoring the same file again changes nothing', async () => {
      await gotoAndSettle(other, `${baseUrl}/#/preferences/data`);
      await stageRestoreFile(other, withText);
      await expect(other.getByText(/Saved judgments: 0 new, 1 already here/)).toBeVisible();
      await other.getByRole('button', { name: 'Apply restore', exact: true }).click();
      await openTool(other, 'Horary chart');
      await expect(other.locator('.horary-saved-list li')).toHaveCount(1);
      await expect(other.locator('.horary-saved-list .name', { hasText: QUESTION })).toHaveCount(1);
    });

    await test.step('6. with the box unticked, the question is left out and the judgment still restores', async () => {
      await gotoAndSettle(page, `${baseUrl}/#/preferences/data`);
      const includeText = page.getByRole('checkbox', { name: /^Include question text/ });
      await includeText.uncheck();
      await expect(includeText).not.toBeChecked();
      const withoutText = await downloadFullExport(page);
      await expect(page.getByText(/The question text of 1 saved judgment was left out/)).toBeVisible();
      const bareFile = readFileSync(withoutText, 'utf8');
      const bareArchive = JSON.parse(bareFile) as {
        horary?: { judgments: { question?: string }[]; questionsExcluded?: number };
      };
      expect(bareArchive.horary?.judgments).toHaveLength(1);
      expect(bareArchive.horary?.judgments[0]?.question).toBeUndefined();
      expect(bareArchive.horary?.questionsExcluded).toBe(1);
      expect(bareFile).not.toContain(QUESTION);

      bare = await browser.newContext();
      const fresh = await bare.newPage();
      await gotoAndSettle(fresh, `${baseUrl}/#/preferences/data`);
      await stageRestoreFile(fresh, withoutText);
      await expect(fresh.getByText(/Saved judgments: 1 new, 0 already here/)).toBeVisible();
      await fresh.getByRole('button', { name: 'Apply restore', exact: true }).click();
      await fresh.getByRole('dialog').getByRole('button', { name: 'Restore now', exact: true }).click();
      await expect.poll(() => new URL(fresh.url()).hash).toBe('#/people');

      await openTool(fresh, 'Horary chart');
      const list = fresh.locator('.horary-saved-list');
      await expect(list.locator('li')).toHaveCount(1);
      await expect(list.locator('.name.unnamed', { hasText: NO_QUESTION_LABEL })).toHaveCount(1);
      await expect(list).not.toContainText(QUESTION);
      expect(await openSavedJudgment(fresh, NO_QUESTION_LABEL)).toBe(summarySaved);
    });
  } finally {
    await bare?.close();
    await clean?.close();
    await source?.close();
  }
});
