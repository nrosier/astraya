/**
 * #2106: the Change filters footer on the transits page. At phone width (40rem and narrower) its two groups wrap so all
 * four buttons, Apply included, sit inside the bottom sheet, in English and Dutch. At desktop width the footer stays
 * one row. The footer is measured in the built app, so a wrap, a clipped label or an overflow shows up here.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import { build } from '../server/index.ts';
import { EINSTEIN, newSeededContext, openSharedPerson } from './shared-people.ts';
import { gotoAndSettle, setLanguage } from './support.ts';

const PHONE_SIZES = [
  { width: 390, height: 844 },
  { width: 430, height: 932 },
];
const DESKTOP = { width: 1280, height: 800 };

let dir: string;
let app: Awaited<ReturnType<typeof build>>;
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

interface FooterButton {
  text: string;
  top: number;
  bottom: number;
  left: number;
  right: number;
  scrollWidth: number;
  clientWidth: number;
}

interface FooterMeasure {
  sheet: { left: number; right: number };
  buttons: FooterButton[];
  scrollWidth: number;
  viewport: number;
}

/** Opens Einstein's transits page and the Change filters dialog. The viewport must already be set (the dialog closes on resize). */
async function openFilterDialog(context: BrowserContext, language: 'EN' | 'NL'): Promise<Page> {
  const page = await context.newPage();
  await openSharedPerson(page, baseUrl, EINSTEIN);
  const personId = /#\/people\/([^/]+)/.exec(page.url())?.[1] ?? '';
  expect(personId).not.toBe('');
  await gotoAndSettle(page, `${baseUrl}/#/people/${personId}/timing/transits`);
  if (language === 'NL') await setLanguage(page, 'NL');
  const trigger = language === 'NL' ? /^Filters wijzigen$/ : /^Change filters$/;
  await page.getByRole('button', { name: trigger }).click();
  await page.locator('dialog.transit-filter-dialog[open]').waitFor({ state: 'visible' });
  return page;
}

/** Each footer button's box and overflow, plus the sheet's box and the page's horizontal overflow. */
async function measureFooter(page: Page): Promise<FooterMeasure> {
  return page.evaluate<FooterMeasure>(`(() => {
    const sheet = document.querySelector('dialog.transit-filter-dialog');
    const sheetBox = sheet.getBoundingClientRect();
    const buttons = [...document.querySelectorAll('dialog.transit-filter-dialog .settings-card-footer button')];
    return {
      sheet: { left: sheetBox.left, right: sheetBox.right },
      buttons: buttons.map((button) => {
        const box = button.getBoundingClientRect();
        return {
          text: (button.textContent ?? '').trim(),
          top: box.top,
          bottom: box.bottom,
          left: box.left,
          right: box.right,
          scrollWidth: button.scrollWidth,
          clientWidth: button.clientWidth,
        };
      }),
      scrollWidth: document.documentElement.scrollWidth,
      viewport: document.documentElement.clientWidth,
    };
  })()`);
}

for (const language of ['EN', 'NL'] as const) {
  const applyLabel = language === 'NL' ? 'Toepassen' : 'Apply';
  for (const viewport of PHONE_SIZES) {
    test(`${language} at ${String(viewport.width)}x${String(viewport.height)}: all four footer buttons sit inside the sheet`, async ({
      browser,
    }) => {
      const context = await newSeededContext(browser, baseUrl, { viewport, hasTouch: true });
      const page = await openFilterDialog(context, language);
      const fit = await measureFooter(page);

      expect(fit.buttons).toHaveLength(4);
      for (const button of fit.buttons) {
        expect(button.left, `${button.text} starts inside the sheet`).toBeGreaterThanOrEqual(fit.sheet.left);
        expect(button.right, `${button.text} ends inside the sheet`).toBeLessThanOrEqual(fit.sheet.right);
        expect(button.right, `${button.text} ends inside the viewport`).toBeLessThanOrEqual(viewport.width);
        expect(button.scrollWidth, `${button.text} label is not clipped`).toBeLessThanOrEqual(button.clientWidth);
      }
      expect(fit.scrollWidth, 'no horizontal scroll').toBeLessThanOrEqual(viewport.width);

      // Primary action last: Apply is the last button in DOM order and has the lowest and rightmost box.
      const last = fit.buttons.at(-1);
      expect(last?.text).toBe(applyLabel);
      for (const button of fit.buttons) {
        expect(last?.bottom ?? 0, `Apply sits at or below ${button.text}`).toBeGreaterThanOrEqual(button.bottom - 0.5);
        expect(last?.right ?? 0, `Apply is right of ${button.text}`).toBeGreaterThanOrEqual(button.right - 0.5);
      }

      // Buttons on one row share their bottom edge, so no button sits at a different height.
      for (const a of fit.buttons) {
        for (const b of fit.buttons) {
          if (Math.abs(a.top - b.top) <= 0.5) expect(Math.abs(a.bottom - b.bottom)).toBeLessThanOrEqual(0.5);
        }
      }
      await context.close();
    });
  }
}

test('EN at 1280x800: the desktop footer stays one row', async ({ browser }) => {
  const context = await newSeededContext(browser, baseUrl, { viewport: DESKTOP });
  const page = await openFilterDialog(context, 'EN');
  const fit = await measureFooter(page);

  expect(fit.buttons).toHaveLength(4);
  const [reset, applyDefault, cancel, apply] = fit.buttons;
  if (reset === undefined || applyDefault === undefined || cancel === undefined || apply === undefined) {
    throw new Error('expected four footer buttons');
  }
  for (const button of fit.buttons) {
    expect(Math.abs(button.top - reset.top), `${button.text} shares the first row`).toBeLessThanOrEqual(0.5);
  }
  expect(reset.right).toBeLessThanOrEqual(applyDefault.left + 0.5);
  expect(applyDefault.right).toBeLessThanOrEqual(cancel.left + 0.5);
  expect(cancel.right).toBeLessThanOrEqual(apply.left + 0.5);
  await context.close();
});

/** The computed border-radius of the presets and orb tolerance strips and their options, plus the resolved --radius token. */
interface SegmentedRadius {
  token: string;
  strips: { strip: string; options: string[] }[];
}

async function measureSegmentedRadius(page: Page): Promise<SegmentedRadius> {
  return page.evaluate<SegmentedRadius>(`(() => {
    const probe = document.createElement('div');
    probe.style.borderRadius = 'var(--radius)';
    document.body.appendChild(probe);
    const token = getComputedStyle(probe).borderRadius;
    probe.remove();
    const strips = [...document.querySelectorAll('dialog.transit-filter-dialog .primitive-choice-group-segmented')];
    return {
      token,
      strips: strips.map((strip) => ({
        strip: getComputedStyle(strip).borderRadius,
        options: [...strip.querySelectorAll('.primitive-choice')].map((option) => getComputedStyle(option).borderRadius),
      })),
    };
  })()`);
}

test('EN at 390x844: the phone presets and orb tolerance use the standard radius, not a pill (#2106)', async ({
  browser,
}) => {
  const viewport = { width: 390, height: 844 };
  const context = await newSeededContext(browser, baseUrl, { viewport, hasTouch: true });
  const page = await openFilterDialog(context, 'EN');
  const radius = await measureSegmentedRadius(page);

  expect(radius.strips.length).toBeGreaterThan(0);
  for (const { strip, options } of radius.strips) {
    expect(strip, 'segmented strip radius').toBe(radius.token);
    expect(options.length).toBeGreaterThan(0);
    for (const option of options) expect(option, 'segmented option radius').toBe(radius.token);
  }
  await context.close();
});

test('EN at 1280x800: the desktop segmented controls keep the pill radius', async ({ browser }) => {
  const context = await newSeededContext(browser, baseUrl, { viewport: DESKTOP });
  const page = await openFilterDialog(context, 'EN');
  const radius = await measureSegmentedRadius(page);

  expect(radius.strips.length).toBeGreaterThan(0);
  for (const { strip, options } of radius.strips) {
    expect(strip, 'desktop segmented strip radius').not.toBe(radius.token);
    for (const option of options) expect(option, 'desktop segmented option radius').not.toBe(radius.token);
  }
  await context.close();
});
