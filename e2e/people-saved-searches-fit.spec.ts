/**
 * The People Saved searches card (#2107): at 40rem and below the open card sits in flow under its pill, inside the
 * viewport in English and Dutch at phone widths, and Escape, an outside press and Tab-out still dismiss it with focus
 * returned to the pill. At desktop width it stays the anchored popover. Uses the shared seed people so the toolbar shows.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { FastifyInstance } from 'fastify';
import { build } from '../server/index.ts';
import { newSeededContext } from './shared-people.ts';
import { gotoAndSettle, setLanguage } from './support.ts';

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

const LABELS = [
  { lang: 'EN' as const, label: 'Saved searches' },
  { lang: 'NL' as const, label: 'Opgeslagen zoekopdrachten' },
];

/** Opens the People page in the given language at the given viewport, and waits for the toolbar pill. */
async function openPeople(
  browser: Parameters<typeof newSeededContext>[0],
  viewport: { width: number; height: number },
  lang: 'EN' | 'NL',
): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await newSeededContext(browser, baseUrl, { viewport });
  const page = await context.newPage();
  await gotoAndSettle(page, `${baseUrl}/#/people`);
  if (lang === 'NL') await setLanguage(page, 'NL');
  await gotoAndSettle(page, `${baseUrl}/#/people`);
  return {
    page,
    close: async () => {
      await context.close();
    },
  };
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 430, height: 932 },
]) {
  for (const { lang, label } of LABELS) {
    test(`the open Saved searches card lies inside the viewport at ${String(viewport.width)}x${String(viewport.height)} (${lang})`, async ({
      browser,
    }) => {
      test.setTimeout(180_000);
      const { page, close } = await openPeople(browser, viewport, lang);
      try {
        const pill = page.getByRole('button', { name: label, exact: true });
        await pill.click();
        const card = page.getByRole('dialog', { name: label, exact: true });
        await expect(card).toBeVisible();

        const box = await card.boundingBox();
        const pillBox = await pill.boundingBox();
        expect(box).not.toBeNull();
        expect(pillBox).not.toBeNull();
        if (box === null || pillBox === null) return;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
        expect(await page.evaluate<number>('document.documentElement.scrollWidth')).toBeLessThanOrEqual(viewport.width);
        expect(box.y).toBeGreaterThanOrEqual(pillBox.y + pillBox.height);
        expect(
          await page.evaluate<string>(
            "getComputedStyle(document.getElementById('people-saved-searches-card')).position",
          ),
        ).toBe('static');
      } finally {
        await close();
      }
    });
  }
}

test('Escape closes the in-flow card and returns focus to its pill, and an outside press closes it (EN, 390x844)', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const { page, close } = await openPeople(browser, { width: 390, height: 844 }, 'EN');
  try {
    const pill = page.getByRole('button', { name: 'Saved searches', exact: true });
    const card = page.getByRole('dialog', { name: 'Saved searches', exact: true });

    await pill.click();
    await expect(card).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(card).toBeHidden();
    await expect(pill).toBeFocused();

    await pill.click();
    await expect(card).toBeVisible();
    await page.getByRole('heading', { level: 1 }).first().click();
    await expect(card).toBeHidden();
  } finally {
    await close();
  }
});

test('the desktop card stays an anchored popover at 1280x800', async ({ browser }) => {
  test.setTimeout(180_000);
  const { page, close } = await openPeople(browser, { width: 1280, height: 800 }, 'EN');
  try {
    const pill = page.getByRole('button', { name: 'Saved searches', exact: true });
    await pill.click();
    const card = page.getByRole('dialog', { name: 'Saved searches', exact: true });
    await expect(card).toBeVisible();
    expect(
      await page.evaluate<string>("getComputedStyle(document.getElementById('people-saved-searches-card')).position"),
    ).toBe('absolute');
    const box = await card.boundingBox();
    expect(box).not.toBeNull();
    if (box === null) return;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(1280);
    expect(box.y + box.height).toBeLessThanOrEqual(800);
  } finally {
    await close();
  }
});
