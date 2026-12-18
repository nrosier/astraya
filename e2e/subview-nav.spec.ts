/**
 * The sub-view navigation of the multi-view sections: the three person sections (#1175: Transits & Forecast,
 * Progressions & Directions, Relationship Charts) and Tools (#1139) share one frame, a section h1 over a row of route
 * links (#2108: plain links with aria-current="page", not ARIA tabs), with the open sub-view under its own h2. Each
 * link is reached with Tab, has a visible focus ring and points at its unchanged route, the labelled Select at 40rem
 * and below sits inside a landmark (axe `region`), and the frame holds at 390x844, 1280x800 and 3440x1440 in both themes.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import type { FastifyInstance } from 'fastify';
import { build } from '../server/index.ts';
import { EINSTEIN, newSeededContext, openSharedPerson } from './shared-people.ts';

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
  { width: 3440, height: 1440 },
] as const;
const THEMES = ['light', 'dark'] as const;

let dir: string;
let app: FastifyInstance;
let baseUrl: string;
let context: BrowserContext;
let page: Page;
let personId = '';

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

test.beforeEach(async ({ browser }) => {
  context = await newSeededContext(browser, baseUrl);
  page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 800 });
  await openSharedPerson(page, baseUrl, EINSTEIN);
  personId = /#\/people\/([^/]+)/.exec(page.url())?.[1] ?? '';
  expect(personId).not.toBe('');
});

test.afterEach(async () => {
  await context.close();
});

interface Section {
  readonly name: string;
  /** The section's h1. */
  readonly h1: string;
  readonly label: string;
  readonly hash: (id: string) => string;
  /** The first and last sub-view links' routes (the row's order is the section's menu order). */
  readonly firstRoute: string;
  readonly lastRoute: string;
}

const SECTIONS: readonly Section[] = [
  {
    name: 'Transits & forecast',
    h1: 'Transits & Forecast',
    label: 'Transits & Forecast subtabs',
    hash: (id) => `#/people/${id}/timing/transits`,
    firstRoute: 'timing/transits',
    lastRoute: 'timing/forecast',
  },
  {
    name: 'Progressions & directions',
    h1: 'Progressions & Directions',
    label: 'Progressions & Directions subtabs',
    hash: (id) => `#/people/${id}/timing/profections`,
    firstRoute: 'timing/timeline',
    lastRoute: 'timing/primary-directions',
  },
  {
    name: 'Relationship charts',
    h1: 'Relationship Charts',
    label: 'Relationship Charts subtabs',
    hash: (id) => `#/people/${id}/relationships/synastry`,
    firstRoute: 'relationships/synastry',
    lastRoute: 'relationships/composite',
  },
];

async function openSection(section: Section): Promise<void> {
  await page.goto(`${baseUrl}/${section.hash(personId)}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30_000 });
}

/** The computed outline of the focused element: a visible focus ring has a style and a width. */
async function focusRing(): Promise<{ width: string; style: string }> {
  return page.evaluate<{ width: string; style: string }>(
    `(() => ({ width: getComputedStyle(document.activeElement).outlineWidth, style: getComputedStyle(document.activeElement).outlineStyle }))()`,
  );
}

/**
 * #2108: the sub-views are route links, not ARIA tabs. Every one is an `<a>` at its route, exactly one carries
 * aria-current="page", and Tab reaches each in turn with a visible focus ring (the arrow, Home and End contract of the
 * old tablist is gone with the role).
 */
async function expectLinkRow(nav: Locator, label: string): Promise<void> {
  const links = nav.getByRole('link');
  const count = await links.count();
  expect(count, `${label}: links`).toBeGreaterThan(1);
  await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
  await expect(nav.getByRole('tab')).toHaveCount(0);
  for (let index = 0; index < count; index += 1) {
    await expect(links.nth(index)).toHaveAttribute(
      'href',
      /^#\/(people\/[^/]+\/(timing|relationships)|explore)\/[a-z-]+$/,
    );
  }
  await links.first().focus();
  for (let index = 0; index < count; index += 1) {
    await expect(links.nth(index), `${label}: link ${String(index)} is in tab order`).toBeFocused();
    const ring = await focusRing();
    expect(ring.style, `${label}: link ${String(index)} focus ring`).not.toBe('none');
    expect(ring.width, `${label}: link ${String(index)} focus ring width`).not.toBe('0px');
    await page.keyboard.press('Tab');
  }
}

test('every person section has its h1, a row of route links with the open sub-view current, and an h2 for the screen (#1175, #2108)', async () => {
  test.setTimeout(120_000);
  for (const section of SECTIONS) {
    await openSection(section);
    await expect(page.getByRole('heading', { level: 1, name: section.h1 })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expectLinkRow(page.getByRole('navigation', { name: section.label }), section.name);
    await expect(page.locator('.section-panel h2').first()).toBeVisible();
  }
});

test('person section links: each sub-view is a link at its unchanged route (#1175, #2108)', async () => {
  test.setTimeout(120_000);
  for (const section of SECTIONS) {
    await openSection(section);
    const nav = page.getByRole('navigation', { name: section.label });
    const links = nav.getByRole('link');
    await expect(links.first()).toHaveAttribute('href', `#/people/${personId}/${section.firstRoute}`);
    await expect(links.last()).toHaveAttribute('href', `#/people/${personId}/${section.lastRoute}`);
    await links.last().click();
    await expect(page).toHaveURL(new RegExp(`#/people/${personId}/${section.lastRoute}$`));
    await expect(links.last()).toHaveAttribute('aria-current', 'page');
  }
});

for (const theme of THEMES) {
  test(`at 390x844 the sub-view Select sits in a landmark: axe region passes on every group (${theme})`, async () => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme: theme });
    await page.setViewportSize({ width: 390, height: 844 });
    for (const section of SECTIONS) {
      await openSection(section);
      await expect(page.locator('.section-select')).toBeVisible();
      await expect(page.locator('nav.section-tabs')).toBeHidden();
      const results = await new AxeBuilder({ page }).withRules(['region']).analyze();
      expect(
        results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
        `${section.name} (${theme})`,
      ).toEqual([]);
    }
  });
}

const TOOL_HASHES = [
  'cycles',
  'graphic-ephemeris',
  'event-search',
  'eclipses',
  'sky-times',
  'horary',
  'electional',
  'rectification',
] as const;

test('every Tools page has a Tools h1, a row of route links with the tool current, and its own name as a section heading (#1139, #2108)', async () => {
  test.setTimeout(120_000);
  for (const tool of TOOL_HASHES) {
    await page.goto(`${baseUrl}/#/explore/${tool}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Tools' })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    const nav = page.getByRole('navigation', { name: 'Tools subtabs' });
    await expect(nav.getByRole('link')).toHaveCount(TOOL_HASHES.length);
    await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
    await expect(page.locator('.section-panel h2').first()).toBeVisible();
  }
});

test('Tools links: each tool is a link at its unchanged route, reached with Tab with a visible focus ring (#1139, #2108)', async () => {
  test.setTimeout(120_000);
  await page.goto(`${baseUrl}/#/explore/cycles`);
  const nav = page.getByRole('navigation', { name: 'Tools subtabs' });
  await expect(nav).toBeVisible({ timeout: 30_000 });
  await expectLinkRow(nav, 'Tools');
  const links = nav.getByRole('link');
  for (let index = 0; index < TOOL_HASHES.length; index += 1) {
    await expect(links.nth(index)).toHaveAttribute('href', `#/explore/${TOOL_HASHES[index] ?? ''}`);
  }
});

for (const theme of THEMES) {
  test(`the person section frame holds at 390x844, 1280x800 and 3440x1440 in the ${theme} theme (#1175)`, async () => {
    test.setTimeout(240_000);
    await page.emulateMedia({ colorScheme: theme });
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize(viewport);
      for (const section of SECTIONS) {
        await openSection(section);
        const what = `${section.name} at ${String(viewport.width)}x${String(viewport.height)} (${theme})`;
        const sideways = await page.evaluate<boolean>(
          'document.documentElement.scrollWidth > document.documentElement.clientWidth + 1',
        );
        expect(sideways, `${what}: scrolls sideways`).toBe(false);
        const narrow = viewport.width <= 640;
        await expect(page.locator('.section-select')).toBeVisible({ visible: narrow });
        await expect(page.locator('nav.section-tabs')).toBeVisible({ visible: !narrow });
        const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
        expect(
          axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
          `${what}: accessibility`,
        ).toEqual([]);
      }
    }
  });

  test(`the Tools frame holds at 390x844, 1280x800 and 3440x1440 in the ${theme} theme (#1139)`, async () => {
    test.setTimeout(240_000);
    await page.emulateMedia({ colorScheme: theme });
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize(viewport);
      for (const tool of TOOL_HASHES) {
        await page.goto(`${baseUrl}/#/explore/${tool}`);
        await expect(page.getByRole('heading', { level: 1, name: 'Tools' })).toBeVisible({ timeout: 30_000 });
        const what = `${tool} at ${String(viewport.width)}x${String(viewport.height)} (${theme})`;
        const sideways = await page.evaluate<boolean>(
          'document.documentElement.scrollWidth > document.documentElement.clientWidth + 1',
        );
        expect(sideways, `${what}: scrolls sideways`).toBe(false);
        const narrow = viewport.width <= 640;
        await expect(page.locator('.section-select')).toBeVisible({ visible: narrow });
        await expect(page.locator('nav.section-tabs')).toBeVisible({ visible: !narrow });
        const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
        expect(
          axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
          `${what}: accessibility`,
        ).toEqual([]);
      }
    }
  });
}

test.describe('route focus (#2108)', () => {
  const rail = (name: string): Locator => page.getByRole('banner').getByRole('link', { name, exact: true });

  test('keyboard entry into a section moves focus to its h1', async () => {
    test.setTimeout(120_000);
    for (const [link, h1] of [
      ['Tools', 'Tools'],
      ['Progressions & Directions', 'Progressions & Directions'],
    ] as const) {
      await rail(link).focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('heading', { level: 1, name: h1 })).toBeFocused({ timeout: 30_000 });
    }
  });

  test('changing sub-view keeps focus on the control used, and Back returns to the first tool', async () => {
    test.setTimeout(120_000);
    await rail('Tools').focus();
    await page.keyboard.press('Enter');
    const nav = page.getByRole('navigation', { name: 'Tools subtabs' });
    await expect(nav).toBeVisible({ timeout: 30_000 });
    const first = nav.getByRole('link').first();
    const firstHref = (await first.getAttribute('href')) ?? '';
    expect(firstHref).toMatch(/^#\/explore\/[a-z-]+$/);
    await expect(first).toHaveAttribute('aria-current', 'page');

    const eclipses = nav.getByRole('link', { name: 'Eclipses', exact: true });
    await eclipses.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#\/explore\/eclipses$/);
    await expect(eclipses).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
    await expect(eclipses).toBeFocused();

    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${firstHref}$`));
    await expect(nav.getByRole('link').first()).toHaveAttribute('aria-current', 'page');
  });

  test('at 390x844 choosing a sub-view in the Select leaves focus on the Select', async () => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${baseUrl}/#/explore/cycles`);
    await expect(page.getByRole('heading', { level: 1, name: 'Tools' })).toBeVisible({ timeout: 30_000 });
    const select = page.getByRole('combobox', { name: 'Tools subtabs' });
    await select.focus();
    await expect(select).toBeFocused();
    await select.selectOption({ label: 'Eclipses' });
    await expect(page).toHaveURL(/#\/explore\/eclipses$/);
    await expect(select).toBeFocused();
  });

  test('the skip link is first in tab order and moves focus into the content', async () => {
    test.setTimeout(120_000);
    await page.goto(`${baseUrl}/${SECTIONS[0]?.hash(personId) ?? ''}`);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30_000 });
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main-content')).toBeFocused();
    await page.keyboard.press('Tab');
    expect(await page.evaluate(`document.getElementById('main-content')?.contains(document.activeElement)`)).toBe(true);
    expect(await page.evaluate(`document.activeElement?.id`)).not.toBe('main-content');
  });

  test('on a phone Escape returns focus to Menu, and choosing Tools from the Menu focuses the Tools h1', async () => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const header = page.getByRole('banner');
    const menu = header.getByRole('button', { name: 'Menu', exact: true });
    await menu.click();
    await expect(header.getByRole('button', { name: 'Close menu', exact: true })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await page.keyboard.press('Escape');
    await expect(menu).toBeFocused();
    await menu.click();
    await header.getByRole('link', { name: 'Tools', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Tools' })).toBeFocused({ timeout: 30_000 });
  });
});
