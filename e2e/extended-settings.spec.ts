/**
 * The chart's Extended settings drawer (#442, #824): a summary button that opens a right-anchored drawer, its four
 * categories, the pinned Apply and Cancel footer, the staged formula points, and the phone layout (full width at 390).
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import type { FastifyInstance } from 'fastify';
import { build } from '../server/index.ts';
import { BORN, EINSTEIN, newSeededContext, openSharedPerson } from './shared-people.ts';
import {
  closeSettings,
  createPerson,
  gotoAndSettle,
  openNatalChart,
  openSettings,
  openSettingsTab,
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

  test('the settings open as a card, apply together or are dropped, and the button says what changed', async () => {
    test.setTimeout(90_000);
    await openSharedPerson(page, baseUrl, EINSTEIN);
    await openNatalChart(page);
    await expect(page.locator('div.chart-wheel')).toBeVisible();

    const trigger = page.locator('button.extended-settings-trigger');
    await expect(trigger).toHaveText('Extended settings');

    // The drawer: a right-anchored dialog with five categories, and the Profile & frame tab first.
    await openSettings(page);
    const card = page.locator('dialog.settings-card');
    await expect(card).toHaveAttribute('data-placement', 'right');
    await expect(card.getByRole('heading', { name: 'Extended settings', level: 2 })).toBeVisible();
    await expect(card.getByRole('tab')).toHaveText([
      'Profile & frame',
      'Bodies',
      'Orbs & aspects',
      'Special points',
      'Display & glyphs',
    ]);
    await expect(card.getByRole('tab', { name: 'Profile & frame' })).toHaveAttribute('aria-selected', 'true');
    await expect(card.locator('fieldset.settings-card-group > legend').first()).toHaveText('Calculation profile');
    await expect(card.getByRole('button', { name: /^Apply and redraw/ })).toBeDisabled();
    // The device preference (symbols) is in Display & glyphs and says how it applies.
    await openSettingsTab(page, 'Display & glyphs');
    await expect(
      card.getByText('Shown at once, kept when you apply or save, and put back by Cancel.').first(),
    ).toBeVisible();
    await openSettingsTab(page, 'Profile & frame');

    // Cancel drops the draft: nothing is applied and the button still says nothing.
    await card.getByLabel('House system', { exact: true }).selectOption('W');
    await card.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(card).toBeHidden();
    await expect(trigger).toHaveText('Extended settings');
    await openSettings(page);
    await expect(card.getByLabel('House system', { exact: true })).toHaveValue('P');
    await closeSettings(page);

    // A built-in calculation profile replaces every value it owns in one go; applying it redraws and the button names what changed.
    await openSettings(page);
    await card
      .getByRole('radiogroup', { name: 'Calculation profile', exact: true })
      .getByRole('radio', { name: /^Traditional Western/ })
      .check();
    await expect(card.getByText('also sets the planetary rulers to Traditional')).toBeVisible();
    await card.getByRole('button', { name: 'Apply and redraw', exact: true }).click();
    await expect(card).toBeHidden();
    // The pill counts the changes and names none of them (#1929).
    await expect(trigger).toContainText('changed');
    await expect(trigger).not.toContainText('Object visibility customized');
    // The person now owns the settings, so the header's Edit link opens this drawer, not Preferences (#2120).
    const basisEdit = page.locator('.page-header-basis-edit');
    await expect(basisEdit).toHaveAttribute('href', /drawer=extended-settings/);
    await basisEdit.click();
    await expect(card).toBeVisible();
    await closeSettings(page);
    await openSettings(page);
    await expect(
      card
        .getByRole('radiogroup', { name: 'Planetary rulers', exact: true })
        .getByRole('radio', { name: /^Traditional/ }),
    ).toBeChecked();
    await expect(
      card
        .getByRole('radiogroup', { name: 'Calculation profile', exact: true })
        .getByRole('radio', { name: /^Traditional Western/ }),
    ).toBeChecked();

    // The orbs now in force are spelled out, not only a percentage (the orb scale is in Orbs & aspects).
    await openSettingsTab(page, 'Orbs & aspects');
    await card.getByRole('slider', { name: 'Orb scale' }).fill('-10');
    await expect(card.getByText(/major aspects 6[.,]3°/)).toBeVisible();

    // Escape closes without applying (the house system is in Profile & frame).
    await openSettingsTab(page, 'Profile & frame');
    await card.getByLabel('House system', { exact: true }).selectOption('P');
    await page.keyboard.press('Escape');
    await expect(card).toBeHidden();
    await openSettings(page);
    await expect(card.getByLabel('House system', { exact: true })).toHaveValue('W');

    const results = await new AxeBuilder({ page }).include('dialog.settings-card').analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });

  test('the unified object-visibility checklist: presets, group actions, and the live count (#585)', async () => {
    test.setTimeout(90_000);
    await openSharedPerson(page, baseUrl, EINSTEIN);
    await openNatalChart(page);
    await expect(page.locator('div.chart-wheel')).toBeVisible();

    await openSettings(page, 'Bodies');
    const card = page.locator('dialog.settings-card');
    // The visibility matrix (#824): one dense table, Object then Visible, Aspects and Reports checkboxes.
    const bodiesGroup = card.locator('fieldset.settings-card-group', { hasText: 'Object visibility' });
    await expect(bodiesGroup.locator('.data-table table thead th').nth(1)).toHaveText(/Visible/);

    // Starts on no named preset (the shipped default isn't exactly Core/Traditional/All).
    const presets = bodiesGroup.getByRole('radiogroup', { name: 'Object visibility preset', exact: true });
    await expect(presets.getByRole('radio', { name: /^Custom/ })).toBeChecked();

    // Choosing "Core" applies a complete policy at once: Jupiter (not core) drops out, Sun stays.
    await presets.getByRole('radio', { name: /^Core/ }).check();
    await expect(bodiesGroup.getByLabel('Jupiter — visible', { exact: true })).not.toBeChecked();
    await expect(bodiesGroup.getByLabel('Sun — visible', { exact: true })).toBeChecked();
    await expect(presets.getByRole('radio', { name: /^Core/ })).toBeChecked();

    // The Planets group's own "All" button turns every planet back on, independent of the preset.
    await bodiesGroup
      .getByRole('group', { name: 'Planets', exact: true })
      .getByRole('button', { name: 'All', exact: true })
      .click();
    await expect(bodiesGroup.getByLabel('Jupiter — visible', { exact: true })).toBeChecked();
    // No longer any named preset once a group action diverges from it.
    await expect(presets.getByRole('radio', { name: /^Custom/ })).toBeChecked();

    await card.getByRole('button', { name: 'Apply and redraw', exact: true }).click();
    await expect(card).toBeHidden();
    await expect(page.locator('button.extended-settings-trigger')).toContainText('changed');
    await expect(page.locator('button.extended-settings-trigger')).not.toContainText('Object visibility customized');

    // A fresh pass against the checklist's own interactive state, not just the dialog at rest.
    await openSettings(page);
    const results = await new AxeBuilder({ page }).include('dialog.settings-card').analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });

  test('a user-defined ayanamsa starts from the current one, then moves the chart by the degrees given (#1407)', async () => {
    test.setTimeout(90_000);
    await openSharedPerson(page, baseUrl, EINSTEIN);
    await openNatalChart(page, 'Placements');
    const sunRow = page.locator('#chart-view-placements tbody tr').first();
    const card = page.locator('dialog.settings-card');
    const apply = card.getByRole('button', { name: 'Apply and redraw', exact: true });

    // Sidereal, Lahiri (the default sidereal mode), applied first.
    await openSettings(page);
    await card.getByRole('radiogroup', { name: 'Zodiac', exact: true }).getByText('Sidereal', { exact: true }).click();
    await apply.click();
    await expect(card).toBeHidden();
    const lahiriSun = await sunRow.textContent();

    // User-defined starts from Lahiri's mean value today, so the chart does not move.
    await openSettings(page);
    await card.getByLabel('Ayanamsa', { exact: true }).selectOption({ label: 'User-defined' });
    const fields = card.getByRole('group', { name: 'User-defined ayanamsa', exact: true });
    await expect(fields.getByLabel('Reference date', { exact: true })).not.toHaveValue('');
    const degrees = fields.getByRole('spinbutton', { name: /^Degrees/ });
    await expect(degrees).not.toHaveValue('');
    await apply.click();
    await expect(card).toBeHidden();
    await expect(page.locator('.page-header-basis')).toContainText(/^Sidereal \(user-defined\) · /);
    await expect(sunRow).toHaveText(lahiriSun ?? '');

    // One more degree of ayanamsa moves the Sun a degree back in the zodiac.
    await openSettings(page);
    const shown = Number(await degrees.inputValue());
    await degrees.fill(String(shown + 1));
    await apply.click();
    await expect(card).toBeHidden();
    await expect(sunRow).not.toHaveText(lahiriSun ?? '');
    await openSettings(page);
    await expect(degrees).toHaveValue(String(shown + 1));
    await closeSettings(page);
  });

  test('the drawer opens focused inside, traps Tab, closes on Escape and returns focus to its trigger (#824)', async () => {
    test.setTimeout(90_000);
    await openSharedPerson(page, baseUrl, EINSTEIN);
    await openNatalChart(page);
    await expect(page.locator('div.chart-wheel')).toBeVisible();

    const trigger = page.locator('button.extended-settings-trigger');
    const card = page.locator('dialog.settings-card');
    await openSettings(page);
    // The tab bar sits in the header, outside the scrolling body.
    await expect(card.locator('.settings-card-subheader').getByRole('tab')).toHaveCount(5);
    await expect(card.locator('.settings-card-body').getByRole('tab')).toHaveCount(0);

    // Tab many times: focus never leaves the dialog.
    for (let step = 0; step < 40; step += 1) {
      await page.keyboard.press('Tab');
      await expect(card.locator(':focus')).toHaveCount(1);
    }
    for (let step = 0; step < 40; step += 1) {
      await page.keyboard.press('Shift+Tab');
      await expect(card.locator(':focus')).toHaveCount(1);
    }

    await page.keyboard.press('Escape');
    await expect(card).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test('a column checkbox sets every object at once, and the segmented control moves with the arrow keys (#824)', async () => {
    test.setTimeout(90_000);
    await openSharedPerson(page, baseUrl, EINSTEIN);
    await openNatalChart(page);
    await expect(page.locator('div.chart-wheel')).toBeVisible();

    const card = page.locator('dialog.settings-card');
    await openSettings(page, 'Bodies');
    const matrix = card.locator('fieldset.settings-card-group', { hasText: 'Object visibility' });
    await expect(matrix.locator('.data-table table thead th')).toHaveText([/Object/, /Visible/, /Aspects/, /Reports/]);

    const allReports = matrix.getByRole('checkbox', { name: 'All in the report', exact: true });
    await expect(allReports).toBeChecked();
    await allReports.uncheck();
    await expect(matrix.getByLabel('Sun — included in the written report', { exact: true })).not.toBeChecked();
    await expect(matrix.getByLabel('Jupiter — included in the written report', { exact: true })).not.toBeChecked();
    await expect(matrix.getByLabel('Sun — visible', { exact: true })).toBeChecked();
    await allReports.check();
    await expect(matrix.getByLabel('Jupiter — included in the written report', { exact: true })).toBeChecked();

    // The orb scale is one slider with three detent chips under it on the Orbs & aspects first screen (#1544).
    await openSettingsTab(page, 'Orbs & aspects');
    const chips = card.getByRole('group', { name: 'Orb scale steps', exact: true });
    await expect(chips.getByRole('button')).toHaveCount(3);
    await chips.getByRole('button', { name: 'Wide +40%', exact: true }).click();
    await expect(chips.getByRole('button', { name: 'Wide +40%', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await chips.getByRole('button', { name: 'Standard 0%', exact: true }).click();
    await expect(chips.getByRole('button', { name: 'Standard 0%', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const tops = await Promise.all(
      [0, 1, 2].map(async (index) => (await chips.getByRole('button').nth(index).boundingBox())?.y ?? -1),
    );
    expect(new Set(tops.map((top) => Math.round(top))).size).toBe(1);

    // The 42rem cap holds on a wide screen.
    const box = await card.boundingBox();
    expect(box?.width ?? Infinity).toBeLessThanOrEqual(672 + 1);
    await closeSettings(page);
  });

  for (const [width, height] of [
    [1280, 800],
    [390, 844],
  ] as const) {
    test(`the matrix groups its rows and keeps its column header at the top of its scroll frame at ${String(width)}x${String(height)} (#1544)`, async () => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width, height });
      await openSharedPerson(page, baseUrl, EINSTEIN);
      if (width < 500) {
        await page.getByRole('button', { name: 'Menu', exact: true }).click();
        await page.getByRole('link', { name: 'Charts', exact: true }).click();
        await expect(page.locator('div.chart-wheel')).toBeVisible();
      } else {
        await openNatalChart(page);
        await expect(page.locator('div.chart-wheel')).toBeVisible();
      }
      await openSettings(page, 'Bodies');
      const card = page.locator('dialog.settings-card');
      const matrix = card.locator('fieldset.settings-card-group', { hasText: 'Object visibility' });

      // Three groups, each with its own All, Clear and None.
      for (const group of ['Planets', 'Asteroids', 'Points']) {
        const actions = matrix.getByRole('group', { name: group, exact: true });
        await expect(actions.getByRole('button', { name: 'All', exact: true })).toBeVisible();
        await expect(actions.getByRole('button', { name: 'None', exact: true })).toBeVisible();
      }
      // None on Asteroids clears only the asteroids.
      await matrix
        .getByRole('group', { name: 'Asteroids', exact: true })
        .getByRole('button', { name: 'None', exact: true })
        .click();
      await expect(matrix.getByLabel('Ceres — visible', { exact: true })).not.toBeChecked();
      await expect(matrix.getByLabel('Sun — visible', { exact: true })).toBeChecked();

      // Scroll the matrix: the column header row stays at the top of the scroll container.
      const frame = matrix.locator('.data-table-scroll-tall');
      await expect(frame).toBeVisible();
      const measured = JSON.parse(
        await page.evaluate(`(() => {
          const frame = document.querySelector('dialog.settings-card .data-table-scroll-tall');
          frame.scrollTop = frame.scrollHeight;
          const header = frame.querySelector('thead th');
          return JSON.stringify({
            scrolled: frame.scrollTop,
            offset: header.getBoundingClientRect().top - frame.getBoundingClientRect().top,
          });
        })()`),
      ) as { scrolled: number; offset: number };
      expect(measured.scrolled).toBeGreaterThan(0);
      const offset = measured.offset;
      // The frame's own 1px border sits above the header, which is pinned at the top of its padding box.
      expect(Math.abs(offset - 1)).toBeLessThanOrEqual(1);
      await closeSettings(page);
    });
  }

  test('the Apply button enables when only Symbols are changed (#459)', async () => {
    test.setTimeout(90_000);
    await openSharedPerson(page, baseUrl, EINSTEIN);
    await openNatalChart(page);
    await expect(page.locator('div.chart-wheel')).toBeVisible();

    await openSettings(page, 'Display & glyphs');
    const card = page.locator('dialog.settings-card');
    const applyButton = card.getByRole('button', { name: /^Apply and redraw/ });

    // Initially disabled
    await expect(applyButton).toBeDisabled();

    // Change only the symbol class (the default is already 'drawn') - should enable the apply button
    await card.getByLabel('Symbols', { exact: true }).selectOption('unicode');

    // The button should now be enabled
    await expect(applyButton).toBeEnabled();

    // Cancel puts the symbols back: nothing sticks, and reopening shows the original choice (#510)
    await card.getByRole('button', { name: 'Cancel', exact: true }).click();
    await openSettings(page, 'Display & glyphs');
    await expect(card.getByLabel('Symbols', { exact: true })).toHaveValue('drawn');
    await expect(card.getByRole('button', { name: /^Apply and redraw/ })).toBeDisabled();

    await closeSettings(page);
  });

  test('saving a profile as the device default changes new people only, never one who already has a copy (#510, #806)', async () => {
    test.setTimeout(90_000);
    await openSharedPerson(page, baseUrl, EINSTEIN);
    await openNatalChart(page);
    await expect(page.locator('div.chart-wheel')).toBeVisible();

    // Save Sidereal (Lahiri) as this device's default, without applying it to the chart open now.
    await openSettings(page);
    const card = page.locator('dialog.settings-card');
    await card
      .getByRole('radiogroup', { name: 'Calculation profile', exact: true })
      .getByRole('radio', { name: /^Sidereal/ })
      .check();
    await card.getByRole('button', { name: /^Defaults/ }).click();
    await card.getByRole('button', { name: 'Save as my default', exact: true }).click();
    await expect(card).toBeHidden();
    // Einstein was given a copy of the default when he was created, so the card shows his own settings (#806).
    await openSettings(page);
    await expect(card.getByLabel('House system', { exact: true })).toHaveValue('P');
    await closeSettings(page);

    // The reload checks that the new default persists across a real page load.
    await page.reload();
    await page.waitForLoadState('load');

    // A person created after the change receives a copy of the new default.
    await gotoAndSettle(page, `${baseUrl}/#/people`);
    await createPerson(page, {
      name: 'Late Arrival',
      date: '1990-06-15',
      time: '17:00',
      latitude: '51.5072',
      longitude: '-0.1276',
    });
    await openNatalChart(page);
    await expect(page.locator('div.chart-wheel')).toBeVisible();

    await openSettings(page);
    await expect(
      card
        .getByRole('radiogroup', { name: 'Calculation profile', exact: true })
        .getByRole('radio', { name: /^Sidereal/ }),
    ).toBeChecked();
    await expect(card.getByLabel('House system', { exact: true })).toHaveValue('W');
    await closeSettings(page);

    // The seeded person who already held a copy is still on Placidus.
    await openSharedPerson(page, baseUrl, BORN);
    await openNatalChart(page);
    await expect(page.locator('div.chart-wheel')).toBeVisible();
    await openSettings(page);
    await expect(card.getByLabel('House system', { exact: true })).toHaveValue('P');
    await closeSettings(page);
  });

  test('the drawer works on a phone: full width at 390, scrolls inside, keeps Apply and Cancel in reach (#824)', async () => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await openSharedPerson(page, baseUrl, EINSTEIN);
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await page.getByRole('link', { name: 'Charts', exact: true }).click();
    await expect(page.locator('div.chart-wheel')).toBeVisible();

    await openSettings(page);
    const card = page.locator('dialog.settings-card');
    const box = await card.boundingBox();
    // Full width on a 390px screen (D-824c: the drawer is full width below its 42rem maximum).
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(388);
    // Fit to content (#1449, app.css .drawer-fit): the drawer leaves room above and below on the phone screen, so it
    // never fills the whole 844px height. The rendered height includes the dialog's own border and padding.
    expect(box?.height ?? 0).toBeLessThan(844 - 16);
    // The drawer's tabs are the labelled select on a phone, not a scrolling tab row.
    await expect(card.getByRole('combobox', { name: 'Category', exact: true })).toBeVisible();
    await expect(card.getByRole('tablist')).toBeHidden();
    await expect(card.getByRole('button', { name: /^Apply and redraw/ })).toBeInViewport();
    await expect(card.getByRole('button', { name: 'Cancel', exact: true })).toBeInViewport();
    expect(
      await page.evaluate(
        "document.querySelector('dialog.settings-card').scrollWidth - document.querySelector('dialog.settings-card').clientWidth",
      ),
    ).toBeLessThanOrEqual(1);
    const results = await new AxeBuilder({ page }).include('dialog.settings-card').analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });

  for (const size of [
    { width: 1920, height: 1080 },
    { width: 1280, height: 800 },
  ]) {
    test(`the planetary-rule strip starts on the description box's left edge at ${String(size.width)}x${String(size.height)} (#1305)`, async () => {
      test.setTimeout(90_000);
      await page.setViewportSize(size);
      await openSharedPerson(page, baseUrl, EINSTEIN);
      await openNatalChart(page);
      await openSettings(page, 'Profile & frame');
      const card = page.locator('dialog.settings-card');
      const group = card.locator('fieldset.settings-card-group', { hasText: 'Rulership' }).first();
      const boxes = {
        group,
        segmented: group.getByRole('radiogroup', { name: 'Planetary rulers', exact: true }),
        // The one explanation that remains: the modern, traditional or co-rulers text, found by its words (#1544).
        note: group.getByText(/^(Modern rulership includes|Traditional rulership uses|Co-rulers shows)/),
      };
      const edges: Record<string, { x: number; right: number }> = {};
      for (const [name, locator] of Object.entries(boxes)) {
        const box = await locator.boundingBox();
        if (box === null) throw new Error(`${name} has no box`);
        edges[name] = { x: box.x, right: box.x + box.width };
      }
      // The strip is a content-hugging pill (#1508, #1600): it starts on the description box's left line and ends inside it.
      expect(edges.segmented?.x).toBeCloseTo(edges.note?.x ?? Number.NaN, 0);
      expect(edges.segmented?.right ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual((edges.note?.right ?? 0) + 1);
      expect(edges.note?.right ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual((edges.group?.right ?? 0) + 1);
    });
  }

  test('the planetary-rulers explanation appears once in the drawer, inside the bordered box (#1544)', async () => {
    test.setTimeout(90_000);
    await openSharedPerson(page, baseUrl, EINSTEIN);
    await openNatalChart(page);
    await openSettings(page, 'Profile & frame');
    const card = page.locator('dialog.settings-card');
    const group = card.locator('fieldset.settings-card-group', { hasText: 'Rulership' }).first();
    // The bordered explanation is shown once; the consequence line and the hint beneath the strip are not.
    await expect(group.getByText(/^Modern rulership includes/)).toBeVisible();
    await expect(group.locator('.rulership-setting-consequence')).toHaveCount(0);
    await expect(group.getByText(/^Only Scorpio, Aquarius and Pisces differ/)).toHaveCount(0);
  });

  test('a radio option card stacks its title above its description with a 4px row gap (#1544)', async () => {
    test.setTimeout(90_000);
    await openSharedPerson(page, baseUrl, EINSTEIN);
    await openNatalChart(page);
    await openSettings(page, 'Profile & frame');
    const card = page.locator('dialog.settings-card');
    await expect(
      card
        .getByRole('radiogroup', { name: 'Calculation profile', exact: true })
        .locator('label.primitive-option-card')
        .first(),
    ).toBeVisible();
    // --space-1 is 0.25rem; the px value follows the root font size, so this reads the computed value, not the token.
    const rowGap = await page.evaluate<string>(
      "getComputedStyle(document.querySelector('dialog.settings-card label.primitive-option-card')).rowGap",
    );
    expect(rowGap).toBe('4px');
  });

  test('opening and cancelling the card keeps what is selected on the wheel (applying redraws, which clears it)', async () => {
    test.setTimeout(90_000);
    await openSharedPerson(page, baseUrl, EINSTEIN);
    await openNatalChart(page);
    await expect(page.locator('div.chart-wheel')).toBeVisible();

    await page.getByRole('link', { name: 'Placements', exact: true }).click();
    await page.getByRole('button', { name: 'Show Sun on the wheel', exact: true }).click();
    await page.getByRole('link', { name: 'Placements', exact: true }).click();
    await expect(page.locator('tr.data-table-row-selected')).toContainText('Sun');

    await openSettings(page);
    await closeSettings(page);
    await expect(page.locator('tr.data-table-row-selected')).toContainText('Sun');
  });

  test('formula points are staged in the drawer: an add and a delete save only on Apply, and Cancel drops them (#824, D-824b)', async () => {
    test.setTimeout(90_000);
    await openSharedPerson(page, baseUrl, EINSTEIN);
    await openNatalChart(page);
    await expect(page.locator('div.chart-wheel')).toBeVisible();

    const card = page.locator('dialog.settings-card');
    const formulaSection = card.locator('fieldset.settings-card-group', { hasText: 'Custom formula points' });
    // A saved point is a row in the drawer's FormulaPointsSection list, not a wheel body (#817, moved to #824).
    const keptRow = (): Locator => formulaSection.locator('tbody tr td:first-child').filter({ hasText: 'Kept point' });
    // The card is closed after Apply and Cancel, so the saved list is read by reopening the Special points tab and closing again.
    const expectSavedAfterClose = async (count: number): Promise<void> => {
      await openSettings(page, 'Special points');
      await expect(keptRow()).toHaveCount(count);
      await closeSettings(page);
    };

    // Stage a new point and cancel: it never reaches the person, and the open page's own list stays empty.
    await openSettings(page, 'Special points');
    await formulaSection.getByLabel('Name', { exact: true }).fill('Staged point');
    await formulaSection.getByLabel('Formula', { exact: true }).fill('Asc + Sun - MC');
    await formulaSection.getByRole('button', { name: 'Add formula point', exact: true }).click();
    await expect(formulaSection.locator('tbody tr td:first-child').filter({ hasText: 'Staged point' })).toBeVisible();
    await expect(formulaSection.getByText('Draft, saved on Apply')).toBeVisible();
    await expect(keptRow()).toHaveCount(0);
    await card.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(card).toBeHidden();
    await expectSavedAfterClose(0);
    await openSettings(page, 'Special points');
    await expect(formulaSection.locator('tbody tr td:first-child').filter({ hasText: 'Staged point' })).toHaveCount(0);

    // Stage it again and Apply: now it is saved on the person.
    await formulaSection.getByLabel('Name', { exact: true }).fill('Kept point');
    await formulaSection.getByLabel('Formula', { exact: true }).fill('Asc + Sun - MC');
    await formulaSection.getByRole('button', { name: 'Add formula point', exact: true }).click();
    await card.getByRole('button', { name: 'Apply and redraw', exact: true }).click();
    await expect(card).toBeHidden();
    await expectSavedAfterClose(1);

    // A delete is staged too: marked removed in the drawer, still saved until Apply, restored by Cancel.
    await openSettings(page, 'Special points');
    await formulaSection.getByRole('button', { name: 'Remove Kept point', exact: true }).click();
    await expect(formulaSection.getByText('Removed, saved on Apply')).toBeVisible();
    await expect(keptRow()).toHaveCount(1);
    await card.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expectSavedAfterClose(1);
    await openSettings(page, 'Special points');
    await formulaSection.getByRole('button', { name: 'Remove Kept point', exact: true }).click();
    await card.getByRole('button', { name: 'Apply and redraw', exact: true }).click();
    await expect(card).toBeHidden();
    await expectSavedAfterClose(0);
  });

  test('the fixed-star paran table is off by default, and its settings choose the orb and the angles (#1407)', async () => {
    test.setTimeout(150_000);
    await openSharedPerson(page, baseUrl, EINSTEIN);
    await openNatalChart(page, 'Placements');
    // The Placements tables have drawn before "no paran table" means anything.
    await expect(page.locator('main table').first()).toBeVisible();
    const parans = page.getByRole('table', { name: 'Fixed-star parans' });
    await expect(parans).toHaveCount(0);

    // Off by default: the trigger counts no change, and switching it on is one setting among the Advanced ones.
    const card = page.locator('dialog.settings-card');
    const openParanSettings = async (): Promise<void> => {
      await openSettings(page, 'Special points');
      const advanced = card.getByRole('button', { name: /^Advanced/ });
      if ((await advanced.getAttribute('aria-expanded')) !== 'true') await advanced.click();
    };
    await openParanSettings();
    const switchOn = card.getByRole('checkbox', { name: 'Fixed-star parans', exact: true });
    await expect(switchOn).not.toBeChecked();
    await expect(card.getByLabel('Paran orb', { exact: true })).toHaveCount(0);
    await switchOn.check();
    // Switched on: the 1 degree orb of the owner's choice, and all four angles.
    await expect(card.getByLabel('Paran orb', { exact: true })).toHaveValue('1');
    for (const angle of ['Rising', 'Culminating', 'Setting', 'Anti-culminating']) {
      await expect(card.getByRole('checkbox', { name: angle, exact: true })).toBeChecked();
    }
    await card.getByLabel('Paran orb', { exact: true }).fill('10');
    await card.getByRole('button', { name: 'Apply and redraw', exact: true }).click();
    await expect(card).toBeHidden();

    // The table sits under the fixed-star conjunctions, with the angle each of the two is on.
    await expect(parans).toBeVisible();
    await expect(parans.getByRole('columnheader', { name: /Star on/ })).toBeVisible();
    await expect(parans.getByRole('columnheader', { name: /Body on/ })).toBeVisible();
    await expect(parans.getByRole('cell', { name: 'Culminating', exact: true }).first()).toBeVisible();

    // Unticking Culminating removes every paran that uses it, on either side, and keeps the rest.
    await openParanSettings();
    await card.getByRole('checkbox', { name: 'Culminating', exact: true }).uncheck();
    await card.getByRole('button', { name: 'Apply and redraw', exact: true }).click();
    await expect(card).toBeHidden();
    await expect(parans).toBeVisible();
    await expect(parans.getByRole('cell', { name: 'Culminating', exact: true })).toHaveCount(0);
    await expect(parans.locator('tbody tr').first()).toBeVisible();

    // Back to the 1 degree default and one angle: few or none, and a note rather than an empty table when none.
    await openParanSettings();
    await card.getByRole('checkbox', { name: 'Fixed-star parans', exact: true }).uncheck();
    await card.getByRole('button', { name: 'Apply and redraw', exact: true }).click();
    await expect(card).toBeHidden();
    await expect(parans).toHaveCount(0);
  });

  test('an Advanced group starts closed on Profile and Special, none on Orbs or Display, and the open state is remembered (#856)', async () => {
    test.setTimeout(90_000);
    await openSharedPerson(page, baseUrl, EINSTEIN);
    await openNatalChart(page);
    await expect(page.locator('div.chart-wheel')).toBeVisible();

    const card = page.locator('dialog.settings-card');
    const panel = card.locator('[role="tabpanel"]:not([hidden])');
    await openSettings(page);
    for (const tab of ['Profile & frame', 'Special points'] as const) {
      await card.getByRole('tab', { name: tab, exact: true }).click();
      await expect(panel.getByRole('button', { name: /^Advanced/ })).toHaveAttribute('aria-expanded', 'false');
    }
    // The orb scale and minor aspects are on the Orbs & aspects first screen (#1544): no Advanced group there.
    await card.getByRole('tab', { name: 'Orbs & aspects', exact: true }).click();
    await expect(panel.getByRole('button', { name: /^Advanced/ })).toHaveCount(0);
    await expect(panel.getByRole('slider', { name: 'Orb scale' })).toBeVisible();
    await card.getByRole('tab', { name: 'Display & glyphs', exact: true }).click();
    await expect(panel.getByRole('button', { name: /^Advanced/ })).toHaveCount(0);

    // Open the Profile group, close the card and reload: the choice is a device preference, so it holds.
    await card.getByRole('tab', { name: 'Profile & frame', exact: true }).click();
    await panel.getByRole('button', { name: /^Advanced/ }).click();
    await expect(panel.getByRole('button', { name: /^Advanced/ })).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(card).toBeHidden();
    await page.reload();
    await expect(page.locator('div.chart-wheel')).toBeVisible();
    await openSettings(page);
    await card.getByRole('tab', { name: 'Profile & frame', exact: true }).click();
    await expect(panel.getByRole('button', { name: /^Advanced/ })).toHaveAttribute('aria-expanded', 'true');
    await card.getByRole('tab', { name: 'Special points', exact: true }).click();
    await expect(panel.getByRole('button', { name: /^Advanced/ })).toHaveAttribute('aria-expanded', 'false');
  });

  test('the card is not part of the printed page', async () => {
    test.setTimeout(90_000);
    await openSharedPerson(page, baseUrl, EINSTEIN);
    await openNatalChart(page);
    await expect(page.locator('div.chart-wheel')).toBeVisible();
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('button.extended-settings-trigger')).toBeHidden();
    await page.emulateMedia({ media: 'screen' });
    await expect(page.locator('button.extended-settings-trigger')).toBeVisible();
  });
});
