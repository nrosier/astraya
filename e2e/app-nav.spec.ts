/**
 * The header navigation (#421, #506/#509): the Tools menu on every screen, the person's chip and
 * tabs in the header instead of a strip above the page, and the Menu button that folds it on a
 * phone. At >=64rem (Playwright's default viewport) `WorkspaceShell.tsx` lays this header out as
 * a left rail instead of a bar across the top of the page; below 64rem it stays the original
 * horizontal bar with its own folding panel, unchanged.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import type { FastifyInstance } from 'fastify';
import { build } from '../server/index.ts';
import { EINSTEIN, newSeededContext, openSharedPerson } from './shared-people.ts';
import {
  choosePill,
  closeSettings,
  gotoAndSettle,
  openChart,
  openNatalChart,
  openSettings,
  openTool,
  reloadAndSettle,
} from './support.ts';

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

test('Tools is one sidebar link on every screen; its tools are links on the page (#882)', async ({ page }) => {
  test.setTimeout(60_000);
  await gotoAndSettle(page, `${baseUrl}/#/people`);
  const header = page.getByRole('banner');
  const toolsTabs = page.getByRole('navigation', { name: 'Tools subtabs' });

  // No sub-menu: the entry is a link, not a dropdown button, and it opens the first tool.
  await expect(header.getByRole('button', { name: 'Tools', exact: true })).toHaveCount(0);
  await header.getByRole('link', { name: 'Tools', exact: true }).click();
  await expect(page).toHaveURL(/#\/explore\/cycles$/);
  await expect(header.getByRole('link', { name: 'Tools', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(toolsTabs).toBeVisible();
  for (const name of [
    'Planetary cycles',
    'Ephemeris research',
    'Eclipses',
    'Horary chart',
    'Electional search',
    'Birth-time rectification',
  ]) {
    await expect(toolsTabs.getByRole('link', { name, exact: true })).toBeVisible();
  }
  await toolsTabs.getByRole('link', { name: 'Eclipses', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Eclipses', level: 2 })).toBeVisible();
  await expect(toolsTabs.getByRole('link', { name: 'Eclipses', exact: true })).toHaveAttribute('aria-current', 'page');

  // It is there on screens that have nothing to do with a person.
  await gotoAndSettle(page, `${baseUrl}/#/about`);
  await expect(header.getByRole('link', { name: 'Tools', exact: true })).toBeVisible();
  await expect(toolsTabs).toHaveCount(0);
  await openTool(page, 'Horary chart');
  await expect(page.getByRole('heading', { name: 'Horary chart', level: 2 })).toBeVisible();
});

test.describe('with the shared people (#799)', () => {
  let context: BrowserContext;
  let page: Page;

  // A fresh context per test, holding the shared people; no test here saves, edits or deletes one.
  test.beforeEach(async ({ browser }) => {
    context = await newSeededContext(browser, baseUrl);
    page = await context.newPage();
  });

  test.afterEach(async () => {
    await context.close();
  });

  test('a person’s screens carry their name and tabs in the header, with no strip above the page', async () => {
    test.setTimeout(60_000);
    await openSharedPerson(page, baseUrl, EINSTEIN);
    const header = page.getByRole('banner');

    await expect(header.getByText('Albert Einstein', { exact: true })).toBeVisible();
    for (const name of ['Birth record', 'Interpretation', 'Astrocartography']) {
      await expect(header.getByRole('link', { name, exact: true })).toBeVisible();
    }
    // The charts cast for this person are one destination (#511), and the families come after it.
    await expect(header.getByRole('link', { name: 'Charts', exact: true })).toBeVisible();
    for (const name of ['Transits & Forecast', 'Progressions & Directions', 'Relationship Charts']) {
      await expect(header.getByRole('link', { name, exact: true })).toBeVisible();
      await expect(header.getByRole('button', { name, exact: true })).toHaveCount(0);
    }
    await expect(page.locator('.person-shelf')).toHaveCount(0);
    await expect(header.getByRole('link', { name: 'Birth record', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(header.getByText('Return to', { exact: true })).toHaveCount(0);

    // The sections are plain links: no sub-menu is ever drawn in the sidebar (#882).
    await expect(page.locator('.app-nav-menu')).toHaveCount(0);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(results.violations).toEqual([]);

    // Going to a tool keeps the person's tabs in the header (#453): a tool is not about their
    // chart, but losing the way back to it just for visiting one is its own kind of friction.
    await header.getByRole('link', { name: 'Tools', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Planetary cycles', level: 2 })).toBeVisible();
    await expect(header.getByText('Albert Einstein', { exact: true })).toBeVisible();
    await expect(header.getByRole('link', { name: 'Charts', exact: true })).toBeVisible();
    // The sidebar is the same on a tool page as on the person's own pages: no "Return to" heading (#1696).
    await expect(header.getByText('Return to', { exact: true })).toHaveCount(0);
    // None of the person's tabs is "current" on a tool page — it genuinely isn't one of them.
    await expect(header.getByRole('link', { name: 'Birth record', exact: true })).not.toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  test('a tool page remembers the last person visited, and returning to their tabs needs no re-pick (#453)', async () => {
    test.setTimeout(60_000);
    await openSharedPerson(page, baseUrl, EINSTEIN);
    const header = page.getByRole('banner');
    await openTool(page, 'Eclipses');
    await expect(page.getByRole('heading', { name: 'Eclipses', level: 2 })).toBeVisible();

    // Still Einstein's tabs, carried over from the person's screen the tool was opened from.
    await expect(header.getByText('Albert Einstein', { exact: true })).toBeVisible();
    await header.getByRole('link', { name: 'Birth record', exact: true }).click();
    await expect(page).toHaveURL(/#\/people\/[^/]+\/birth-record$/);
    await expect(header.getByText('Albert Einstein', { exact: true })).toBeVisible();

    // The People list keeps the last-viewed person's tabs, as the root did (#1730, reverses #914).
    await gotoAndSettle(page, `${baseUrl}/#/people`);
    await expect(header.getByText('Albert Einstein', { exact: true })).toBeVisible();

    // Reopening a tool straight from the People list (no person page visited this time) still
    // remembers Einstein from before, since nothing has overwritten that memory in between.
    await openTool(page, 'Horary chart');
    await expect(header.getByText('Albert Einstein', { exact: true })).toBeVisible();
  });

  test('the person rail ends with Relationship Charts, then Astrocartography (#2119)', async () => {
    test.setTimeout(60_000);
    await openSharedPerson(page, baseUrl, EINSTEIN);
    const names = await page
      .getByRole('banner')
      .locator('.rail-nav-item .app-nav-item .rail-nav-label')
      .allInnerTexts();
    const trimmed = names.map((name) => name.trim());
    expect(trimmed.slice(-4)).toEqual(['Relationship Charts', 'Astrocartography', 'Tools', 'PDF']);
  });

  test('the rail holds brand, then navigation, then the utilities at its foot, with and without a person', async () => {
    test.setTimeout(60_000);
    await gotoAndSettle(page, `${baseUrl}/#/people`);
    const layout = async (): Promise<void> => {
      const brand = await page.getByRole('link', { name: 'Astraya, back to the people list' }).boundingBox();
      const nav = await page.getByRole('navigation', { name: 'Main', exact: true }).boundingBox();
      const rail = await page.getByRole('banner').boundingBox();
      const signIn = await page.getByRole('button', { name: 'Sign in', exact: true }).boundingBox();
      if (brand === null || nav === null || rail === null || signIn === null) {
        throw new Error('fixture bug: missing rail element');
      }
      // The navigation starts below the brand inside the rail, whatever its own height (a person's
      // many tabs make it taller, not shorter above it).
      expect(nav.y).toBeGreaterThanOrEqual(brand.y + brand.height);
      // Account/language/theme are not navigation (#506/#509), but they live in the rail, below the
      // navigation, at its foot (#882) — inside the rail's own box, not floating over the content.
      expect(signIn.y).toBeGreaterThanOrEqual(nav.y + nav.height - 1);
      expect(signIn.x).toBeGreaterThanOrEqual(rail.x);
      expect(signIn.x + signIn.width).toBeLessThanOrEqual(rail.x + rail.width);
      await expect(page.locator('.app-header-end')).toHaveCSS('position', 'static');
    };
    await layout();
    await openSharedPerson(page, baseUrl, EINSTEIN);
    await layout();
  });

  test('a solar return and a lunar return are charts like any other, with their contacts to the natal chart', async () => {
    test.setTimeout(120_000);
    await openSharedPerson(page, baseUrl, EINSTEIN);

    // A house system chosen on the natal chart applies to the returns, which share its Extended settings.
    await openNatalChart(page);
    await openSettings(page);
    await page.getByLabel('House system', { exact: true }).selectOption('W');
    await page.getByRole('button', { name: 'Apply and redraw', exact: true }).click();

    await openChart(page, 'Solar return');
    await expect(page.getByRole('heading', { name: /solar return/i, level: 1 })).toBeVisible();
    await openSettings(page);
    await expect(page.getByLabel('House system', { exact: true })).toHaveValue('W');
    await closeSettings(page);
    await page.getByLabel('Year').fill('2025');
    await expect(page.getByText(/Exact return: 2025-03-/)).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('div.chart-wheel')).toBeVisible();
    await expect(page.getByRole('table', { name: 'Contacts to the natal chart' })).toBeVisible();
    await page.getByRole('link', { name: 'Placements', exact: true }).click();
    await expect(page).toHaveURL(/\/charts\/solar-return\/placements$/);

    // Cast somewhere else: the same moment, another Ascendant.
    await page.getByRole('radio', { name: 'Another place' }).check();
    await page.getByLabel('Latitude').fill('-33.87');
    await page.getByLabel('Longitude').fill('151.21');
    await expect(page.getByText(/Exact return: 2025-03-/)).toBeVisible({ timeout: 30_000 });

    await openChart(page, 'Lunar return');
    await expect(page.getByRole('heading', { name: /lunar return/i, level: 1 })).toBeVisible();
    await page.getByLabel('On or after').fill('2025-03-01');
    await expect(page.getByText(/Exact return: 2025-03-/)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('table', { name: 'Contacts to the natal chart' })).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(results.violations).toEqual([]);
  });

  test('the header’s only export action is the PDF builder link; a chart’s own exports live in its own PageHeader', async () => {
    test.setTimeout(90_000);
    await openSharedPerson(page, baseUrl, EINSTEIN);
    const header = page.getByRole('banner');

    // Full-data export and the people CSV moved to Preferences → Data & privacy (#510,
    // e2e/preferences.spec.ts covers them); the old Export dropdown is gone entirely — a single
    // item does not get a dropdown, so this is now a plain link, same shape as Overview/Birth record.
    // The PDF builder link has moved to the Documents workspace (#563), renamed to "Documents".
    await expect(header.getByRole('button', { name: 'Export', exact: true })).toHaveCount(0);
    await expect(header.getByRole('link', { name: 'PDF', exact: true })).toBeVisible();

    // On a chart, its one export is a link to the PDF creator in the page's own header (#915); the SVG,
    // PNG and print-PDF items are gone, and the wheel carries no buttons.
    await openNatalChart(page);
    await expect(page.locator('div.chart-wheel')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Download SVG', exact: true })).toHaveCount(0);
    const main = page.getByRole('main');
    await expect(main.getByRole('button', { name: 'Export', exact: true })).toHaveCount(0);
    // The link sits in the page's own header, not in the view-navigation bar, and carries the open view.
    const pageHeaderLink = main.locator('.page-header').getByRole('link', { name: 'Export PDF', exact: true });
    await expect(pageHeaderLink).toBeVisible();
    await expect(pageHeaderLink).toHaveAttribute('href', /&section=natal&view=wheel$/);
    await expect(main.locator('nav.chart-view-nav').getByRole('link', { name: 'Export PDF', exact: true })).toHaveCount(
      0,
    );
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(results.violations).toEqual([]);

    // Leaving the chart takes its PageHeader, and so its exports, away entirely; the site header is
    // unaffected either way, since it never listed them.
    await openTool(page, 'Eclipses');
    await expect(page.getByRole('button', { name: 'Export', exact: true })).toHaveCount(0);
    await expect(header.getByRole('link', { name: 'PDF', exact: true })).toBeVisible();
  });

  test('the person sections stay in the sidebar when moving from a person page to Documents (#914)', async () => {
    test.setTimeout(60_000);
    await openSharedPerson(page, baseUrl, EINSTEIN);
    const header = page.getByRole('banner');
    await expect(header.getByRole('link', { name: 'Birth record', exact: true })).toBeVisible();

    await header.getByRole('link', { name: 'PDF', exact: true }).click();
    await expect(page).toHaveURL(/#\/documents$/);
    await expect(header.getByRole('link', { name: 'PDF', exact: true })).toHaveAttribute('aria-current', 'page');
    for (const name of ['Birth record', 'Interpretation', 'Astrocartography', 'Charts']) {
      await expect(header.getByRole('link', { name, exact: true })).toBeVisible();
    }
  });

  test('on a phone the navigation folds behind a Menu button, and nothing scrolls sideways', async () => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 800 });
    await openSharedPerson(page, baseUrl, EINSTEIN);
    const header = page.getByRole('banner');

    await expect(header.getByRole('link', { name: 'Charts', exact: true })).toBeHidden();
    const menu = header.getByRole('button', { name: 'Menu', exact: true });
    await expect(menu).toHaveAttribute('aria-expanded', 'false');
    await menu.click();
    await expect(header.getByRole('button', { name: 'Close menu', exact: true })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await expect(header.getByRole('link', { name: 'Charts', exact: true })).toBeVisible();
    expect(await page.evaluate('document.documentElement.scrollWidth - window.innerWidth')).toBeLessThanOrEqual(1);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(results.violations).toEqual([]);

    // Choosing Tools closes the whole menu and opens the first tool; the other tools are tabs on the page.
    await header.getByRole('link', { name: 'Tools', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Planetary cycles', level: 2 })).toBeVisible();
    await expect(header.getByRole('button', { name: 'Menu', exact: true })).toHaveAttribute('aria-expanded', 'false');

    // Escape closes the open menu and returns focus to its button.
    await header.getByRole('button', { name: 'Menu', exact: true }).click();
    await page.keyboard.press('Escape');
    await expect(header.getByRole('button', { name: 'Menu', exact: true })).toBeFocused();
  });

  test('the rail (#506/#509) keeps the navigation reachable while the page scrolls, clear of the content it sits beside, not above', async () => {
    test.setTimeout(60_000);
    await openSharedPerson(page, baseUrl, EINSTEIN);
    await openNatalChart(page);
    await expect(page.locator('div.chart-wheel')).toBeVisible();
    await page.evaluate('window.scrollTo(0, document.body.scrollHeight)');
    const header = page.getByRole('banner');
    // The rail is sticky to the left at its full height, so it stays reachable through any amount
    // of vertical scroll — unlike the old top bar, nothing above the content needs clearing by
    // scroll padding, since the rail no longer occupies any space above it (`app.css`'s `min-width:
    // 64rem` override replaces the measured-header-height scroll padding with a small constant).
    // A tiny sub-pixel shortfall (document height not landing on a whole pixel) is tolerated here,
    // not a real gap.
    await expect(header).toBeInViewport({ ratio: 0.99 });
    const padding = await page.evaluate('parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)');
    expect(padding).toBeLessThanOrEqual(20);
    await expect(header.getByRole('link', { name: 'Tools', exact: true })).toBeVisible();
  });

  for (const { width, height } of [
    { width: 1280, height: 800 },
    { width: 3440, height: 1440 },
  ]) {
    test(`the rail collapses to icons from its header toggle, persists across a reload, and shows tooltips on focus at ${String(width)}px (#1747)`, async () => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width, height });
      await openSharedPerson(page, baseUrl, EINSTEIN);
      const header = page.getByRole('banner');
      const shell = page.locator('.workspace-shell');
      const main = page.locator('.workspace-main');
      const widthOf = async (locator: typeof header): Promise<number> => {
        const box = await locator.boundingBox();
        if (box === null) throw new Error('not laid out');
        return box.width;
      };

      // Expanded: the labels are visible, the header toggle offers to collapse, the links are named.
      await expect(shell).not.toHaveClass(/workspace-shell-collapsed/);
      const expandedRail = await widthOf(header);
      const expandedMain = await widthOf(main);
      await expect(header.getByRole('link', { name: 'Tools', exact: true }).locator('.rail-nav-label')).toBeVisible();
      const toggle = header.getByRole('button', { name: 'Collapse sidebar', exact: true });
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');

      // Every nav icon keeps its vertical position when the rail collapses (#1747).
      const iconTops = async (): Promise<Record<string, number>> =>
        Object.fromEntries(
          await header.locator('.rail-nav-item .app-nav-item').evaluateAll(
            (
              items: readonly {
                getAttribute: (name: string) => string | null;
                querySelector: (selector: string) => { getBoundingClientRect: () => { top: number } } | null;
              }[],
            ) =>
              items.map((item) => [
                item.getAttribute('aria-label') ?? '',
                item.querySelector('svg')?.getBoundingClientRect().top ?? Number.NaN,
              ]),
          ),
        ) as Record<string, number>;
      const expandedTops = await iconTops();
      expect(Object.keys(expandedTops)).toHaveLength(11);

      // Expanded, hovering the toggle shows the short 'Collapse' tooltip below the button, inside the viewport
      // (owner answer, 2026-11-20: below, so it does not cover the page).
      const collapseTooltip = toggle.locator('xpath=following-sibling::*[@role="tooltip"]');
      await expect(collapseTooltip).toBeHidden();
      await toggle.hover();
      await expect(collapseTooltip).toBeVisible();
      await expect(collapseTooltip).toHaveText('Collapse');
      const toggleBox = await toggle.boundingBox();
      const tipBox = await collapseTooltip.boundingBox();
      if (toggleBox === null || tipBox === null) throw new Error('not laid out');
      expect(tipBox.y).toBeGreaterThanOrEqual(toggleBox.y + toggleBox.height);
      expect(tipBox.x).toBeGreaterThanOrEqual(0);
      expect(tipBox.x + tipBox.width).toBeLessThanOrEqual(width);
      expect(tipBox.y + tipBox.height).toBeLessThanOrEqual(height);

      // Collapse: the rail narrows to about 60px, the page gains that width, the links keep their names.
      await toggle.click();
      await expect(shell).toHaveClass(/workspace-shell-collapsed/);
      await expect(header.getByRole('button', { name: 'Expand sidebar', exact: true })).toHaveAttribute(
        'aria-expanded',
        'false',
      );
      const collapsedRail = await widthOf(header);
      const collapsedTops = await iconTops();
      // The unfocused skip link stays fully above the viewport in the narrow rail (#1747 review, 2026-11-20).
      const skipBox = await page.getByRole('link', { name: 'Skip to main content' }).boundingBox();
      if (skipBox !== null) expect(skipBox.y + skipBox.height).toBeLessThanOrEqual(0);
      for (const [name, top] of Object.entries(expandedTops)) {
        expect(collapsedTops[name], name).toBeCloseTo(top, 0);
      }
      expect(collapsedRail).toBeLessThanOrEqual(64);
      expect(collapsedRail).toBeLessThan(expandedRail - 100);
      expect(await widthOf(main)).toBeGreaterThan(expandedMain + (expandedRail - collapsedRail) - 2);
      // The label is visually hidden (clipped to 1px), still in the DOM as the link's text.
      expect(
        await widthOf(header.getByRole('link', { name: 'Tools', exact: true }).locator('.rail-nav-label')),
      ).toBeLessThanOrEqual(1);
      await expect(header.getByRole('link', { name: 'Charts', exact: true })).toBeVisible();

      // The choice is kept across a reload.
      await reloadAndSettle(page);
      await expect(shell).toHaveClass(/workspace-shell-collapsed/);
      expect(await widthOf(header)).toBeCloseTo(collapsedRail, 0);

      // Keyboard: the tooltip shows on focus, Escape dismisses it without moving focus, and the header
      // toggle is the first stop of the rail (#1851).
      const tools = header.getByRole('link', { name: 'Tools', exact: true });
      const tooltip = tools.locator('xpath=following-sibling::*[@role="tooltip"]');
      await expect(tooltip).toBeHidden();
      await tools.focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expect(tools).toBeFocused();
      await expect(tooltip).toBeVisible();
      await expect(tooltip).toHaveText('Tools');
      await page.keyboard.press('Escape');
      await expect(tooltip).toBeHidden();
      await expect(tools).toBeFocused();

      // The header toggle, focused from the keyboard, shows its own short tooltip (owner decisions, 2026-11-20):
      // the tooltip reads 'Expand' while the accessible name stays 'Expand sidebar'.
      const expandToggle = header.getByRole('button', { name: 'Expand sidebar', exact: true });
      await expandToggle.focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expect(expandToggle).toBeFocused();
      const toggleTooltip = expandToggle.locator('xpath=following-sibling::*[@role="tooltip"]');
      await expect(toggleTooltip).toBeVisible();
      await expect(toggleTooltip).toHaveText('Expand');

      // Tab walks forward from the toggle and reaches every one of the 11 rail entries.
      const railNames = Object.keys(expandedTops);
      const reached = new Set<string>();
      for (let i = 0; i < 60 && !railNames.every((name) => reached.has(name)); i += 1) {
        await page.keyboard.press('Tab');
        const name = (await page.locator(':focus').getAttribute('aria-label')) ?? '';
        reached.add(name);
      }
      for (const name of railNames) expect(reached.has(name), name).toBe(true);

      // Expand again from the same toggle.
      await header.getByRole('button', { name: 'Expand sidebar', exact: true }).click();
      await expect(shell).not.toHaveClass(/workspace-shell-collapsed/);
      expect(await widthOf(header)).toBeCloseTo(expandedRail, 0);
    });
  }

  test('a 900px window, below 64rem, keeps the Menu panel and ignores a collapsed preference (#1747)', async () => {
    test.setTimeout(60_000);
    await page.addInitScript(() => {
      localStorage.setItem('astraya:workspaceRailCollapsed', 'true');
    });
    await page.setViewportSize({ width: 900, height: 800 });
    await openSharedPerson(page, baseUrl, EINSTEIN);
    const header = page.getByRole('banner');
    await expect(header.getByRole('button', { name: 'Menu', exact: true })).toBeVisible();
    await expect(header.locator('.rail-collapse-button')).toBeHidden();
    await expect(header.getByRole('link', { name: 'Charts', exact: true })).toBeHidden();
  });

  test('Charts is one destination, and the page keeps the type and the view in the URL', async () => {
    test.setTimeout(90_000);
    await openSharedPerson(page, baseUrl, EINSTEIN);
    const header = page.getByRole('banner');

    // The header has one Charts link and no chart-type menu; the type is chosen once, on the page.
    await header.getByRole('link', { name: 'Charts', exact: true }).click();
    await expect(header.getByRole('button', { name: 'Charts', exact: true })).toHaveCount(0);
    const selector = page.getByRole('button', { name: 'Chart type' });
    await expect(selector).toContainText('Natal');
    await selector.click();
    await expect(page.getByRole('radiogroup', { name: 'Chart type', exact: true }).getByRole('radio')).toHaveText([
      'Natal',
      'Draconic',
      'Harmonic',
      'Heliocentric',
      'Solar return',
      'Lunar return',
      'Lunar phase return',
      'Rise/set',
      'Trutine of Hermes',
      'Relocated',
    ]);
    await page.keyboard.press('Escape');

    // Choosing a type opens that chart; natal needs no query.
    await choosePill(page, 'Chart type', 'Draconic');
    await expect(page.getByRole('heading', { name: /draconic/i, level: 1 })).toBeVisible();
    await expect(page).toHaveURL(/#\/people\/[^/]+\/charts\/draconic\/wheel$/);

    // The views are ordinary links on the page (#511), and the open one is in the URL beside the type.
    await page.getByRole('link', { name: 'Aspects', exact: true }).click();
    await expect(page).toHaveURL(/\/charts\/draconic\/aspects$/);

    // Switching type keeps the view.
    await choosePill(page, 'Chart type', 'Natal');
    await expect(page).toHaveURL(/\/charts\/natal\/aspects$/);
    await expect(page.getByRole('heading', { name: 'Aspects', level: 2 })).toBeVisible();
    await expect(selector).toContainText('Natal');

    // The header's Charts link marks the chart page as current.
    await expect(header.getByRole('link', { name: 'Charts', exact: true })).toHaveAttribute('aria-current', 'page');

    // A reload keeps the view; the wheel needs no query.
    await reloadAndSettle(page);
    await expect(page.getByRole('heading', { name: 'Aspects', level: 2 })).toBeVisible();
    await page.getByRole('link', { name: 'Wheel', exact: true }).click();
    await expect(page).toHaveURL(/\/charts\/natal\/wheel$/);
    await expect(page.locator('div.chart-wheel')).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(results.violations).toEqual([]);

    // The old links to the draconic and harmonic screens are gone: they fall back to the People page (#1730), not to a guess.
    const personId = /#\/people\/([^/]+)\/charts/.exec(page.url())?.[1];
    await page.goto(`${baseUrl}/#/draconic/${personId ?? ''}`);
    await expect(page.getByRole('heading', { name: 'People', level: 1 })).toBeVisible();
    await page.goto(`${baseUrl}/#/people/${personId ?? ''}/charts/draconic/wheel`);
    await expect(page.getByRole('heading', { name: /draconic/i, level: 1 })).toBeVisible();
  });
});
