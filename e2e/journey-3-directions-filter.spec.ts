/**
 * Journey 3 of the final acceptance list (#514): enter a target date, change the Primary Directions
 * time key, and filter transits. Both controls are the real shared primitives on the real screens:
 * the time key is the Naibod/Ptolemy `ChoiceGroup` on the Primary Directions page, and the transit
 * filter is the "Change filters" button in the page header, whose card holds the "Show" presets and the rest (#1227).
 *
 * Step -> box text:
 *   1. "Enter a target date"          -> the Primary Directions "As of" date field sets the age (third test).
 *   2. "change the Primary Directions time key" -> Naibod to Ptolemy changes the basis line and the arc (first test).
 *   3. "filter transits"              -> the Transits "Show" presets narrow and restore the list (second test).
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import type { FastifyInstance } from 'fastify';
import { build } from '../server/index.ts';
import { EINSTEIN, newSeededContext, openSharedPerson } from './shared-people.ts';
import { setLanguage } from './support.ts';

let dir: string;
let app: FastifyInstance;
let baseUrl: string;
let context: BrowserContext;
let page: Page;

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

// A fresh context per test, holding the shared people (#799); no test here saves, edits or deletes one.
test.beforeEach(async ({ browser }) => {
  context = await newSeededContext(browser, baseUrl);
  page = await context.newPage();
});

test.afterEach(async () => {
  await context.close();
});

/** The transit contacts count, e.g. "Important · 4 of 12 shown", as its shown and total numbers. */
async function transitCount(page: Page): Promise<readonly [number, number]> {
  const text = (await page.locator('.filter-summary-count').textContent()) ?? '';
  const match = /· (\d+) of (\d+) shown$/.exec(text);
  if (match === null) throw new Error(`unexpected count text: ${text}`);
  return [Number(match[1]), Number(match[2])];
}

test('the Primary Directions time key can be changed to Ptolemy and the arc for the age follows it', async () => {
  test.setTimeout(60_000);

  await openSharedPerson(page, baseUrl, EINSTEIN);
  await page.getByRole('link', { name: 'Progressions & Directions', exact: true }).click();
  await page
    .locator('nav.section-tabs')
    .getByRole('link', { name: 'Primary Directions (Placidus)', exact: true })
    .click();

  const keyGroup = page.getByRole('radiogroup', { name: 'Time key', exact: true });
  const arcLine = page.getByText(/Arc for this age: /);
  await expect(arcLine).toBeVisible();
  await expect(keyGroup.getByLabel('Naibod', { exact: true })).toBeChecked();
  const naibodArc = await arcLine.textContent();
  const basis = page.locator('.page-header-basis');
  await expect(basis).toContainText(
    'Tropical · Placidus · Mean node · Naibod key · Placidus semi-arcs, in zodiaco · ±1° of arc',
  );

  await keyGroup.getByLabel('Ptolemy', { exact: true }).check();
  await expect(keyGroup.getByLabel('Ptolemy', { exact: true })).toBeChecked();
  await expect(keyGroup.getByLabel('Naibod', { exact: true })).not.toBeChecked();
  await expect(basis).toContainText('Ptolemy key');

  // The key drives the calculation, so the arc for the same age must change (Ptolemy is 1° a year, Naibod ~0.9856°).
  await expect(arcLine).not.toHaveText(naibodArc ?? '');
});

test('the Time key pills stay inside their strip, with unclipped corners, when they wrap at 390 px (#2029)', async () => {
  test.setTimeout(60_000);

  await openSharedPerson(page, baseUrl, EINSTEIN);
  // Dutch labels are the longest, so at a phone width the four options wrap onto two rows (measured on main for #2040).
  await setLanguage(page, 'NL');
  await page.getByRole('link', { name: 'Progressies & directies', exact: true }).click();
  await page
    .locator('nav.section-tabs')
    .getByRole('link', { name: 'Primaire directies (Placidus)', exact: true })
    .click();
  const keyGroup = page.getByRole('radiogroup', { name: 'Tijdsleutel', exact: true });
  await expect(keyGroup).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await keyGroup.scrollIntoViewIfNeeded();

  // The e2e project has no DOM types, so boxes come from boundingBox() and the radius from a string-form page.evaluate.
  const group = await keyGroup.boundingBox();
  if (group === null) throw new Error('the Time key strip has no box');
  const labels = await keyGroup.locator('label').all();
  expect(labels).toHaveLength(4);
  const boxes = await Promise.all(labels.map((label) => label.boundingBox()));
  const tops = new Set<number>();
  for (const box of boxes) {
    if (box === null) throw new Error('a Time key pill has no box');
    tops.add(Math.round(box.y));
    // Every pill lies inside the strip, so no edge of a pill is cut off by the strip's border or radius.
    expect(box.y).toBeGreaterThanOrEqual(group.y);
    expect(box.x).toBeGreaterThanOrEqual(group.x);
    expect(box.y + box.height).toBeLessThanOrEqual(group.y + group.height);
    expect(box.x + box.width).toBeLessThanOrEqual(group.x + group.width);
  }
  // The options wrap: at least two rows of pills.
  expect(tops.size).toBeGreaterThan(1);
  // A wrapped strip uses a small radius, not a full pill radius that would cut the corner pills (#2029's fix).
  const radius = await page.evaluate<number>(
    `(() => Number.parseFloat(getComputedStyle(document.querySelector('.timing-key-choice')).borderTopLeftRadius))()`,
  );
  expect(radius).toBeLessThan(group.height / 4);
});

/** Chooses a preset in the transit filter card, which a header button opens (#1227), and applies it. */
async function choosePreset(page: Page, label: string): Promise<void> {
  await page.getByRole('button', { name: 'Change filters', exact: true }).click();
  await page.getByRole('radiogroup', { name: 'Preset', exact: true }).getByLabel(label, { exact: true }).check();
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
}

test('the transit filter narrows the list of transits, and choosing All restores them', async () => {
  test.setTimeout(60_000);

  await openSharedPerson(page, baseUrl, EINSTEIN);
  await page.getByRole('link', { name: 'Transits & Forecast', exact: true }).click();
  await page.locator('nav.section-tabs').getByRole('link', { name: 'Transits', exact: true }).click();
  await expect(page.getByRole('table', { name: 'Contacts' })).toBeVisible();

  const rows = page.getByRole('table', { name: 'Contacts' }).locator('tbody tr');
  const [, total] = await transitCount(page);
  await choosePreset(page, 'Personal');
  await expect(page.locator('.filter-summary-count')).toContainText('Personal');
  const [narrowed] = await transitCount(page);
  expect(narrowed).toBeLessThan(total);
  await expect(rows).toHaveCount(narrowed);

  await choosePreset(page, 'All');
  await expect(rows).toHaveCount(total);
  const [restored] = await transitCount(page);
  expect(restored).toBe(total);
});

test('a target date entered on Primary Directions sets the age, and a date before birth is refused in words', async () => {
  test.setTimeout(60_000);

  await openSharedPerson(page, baseUrl, EINSTEIN);
  await page.getByRole('link', { name: 'Progressions & Directions', exact: true }).click();
  await page
    .locator('nav.section-tabs')
    .getByRole('link', { name: 'Primary Directions (Placidus)', exact: true })
    .click();
  const asOf = page.getByLabel('As of', { exact: true });
  const age = page.getByLabel('Age (years)', { exact: true });
  await expect(page.getByText(/Arc for this age: /)).toBeVisible();

  // Forty years after the 1879-03-14 birth: the age shown is the one the typed date implies.
  await asOf.fill('1919-03-14');
  await expect(age).toHaveValue(/^(39\.99|40\.00|40\.01)$/);

  // A date before birth gets the shipped explanation instead of a made-up arc.
  await asOf.fill('1870-01-01');
  await expect(page.getByText('This date is before birth; primary directions start at birth.')).toBeVisible();
  await expect(page.getByText(/Arc for this age: /)).toHaveCount(0);
});
