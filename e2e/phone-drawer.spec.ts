/**
 * The phone navigation drawer (#2125, owner verdict 2026-12-03) at 390x844: four groups in the owner's order, every row
 * the drawer's width less an 8px inset on each side, at least 44px tall, with the icon in a 20px box and the label in
 * one straight column; the active row is tinted; the version and About links sit at the foot of the drawer; and the
 * desktop rail is unchanged (no group dividers, rows keep their own height).
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import type { FastifyInstance } from 'fastify';
import { build } from '../server/index.ts';
import { EINSTEIN, newSeededContext, openSharedPerson } from './shared-people.ts';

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

interface Row {
  readonly label: string;
  readonly left: number;
  readonly right: number;
  readonly height: number;
  readonly iconWidth: number;
  readonly iconHeight: number;
  readonly iconRight: number;
  readonly labelLeft: number;
  readonly strokeWidth: string;
  readonly display: string;
}

const MEASURE = `(() => {
  const nav = document.querySelector('nav#app-nav');
  const navBox = nav.getBoundingClientRect();
  const navStyle = getComputedStyle(nav);
  const sections = [...nav.querySelectorAll('.app-nav-section')].map((section) =>
    [...section.querySelectorAll('.app-nav-item')].map((item) => item.getAttribute('aria-label')),
  );
  const rows = [...nav.querySelectorAll('.app-nav-item')].map((item) => {
    const box = item.getBoundingClientRect();
    const icon = item.querySelector('.rail-nav-icon').getBoundingClientRect();
    const label = item.querySelector('.rail-nav-label').getBoundingClientRect();
    return {
      label: item.getAttribute('aria-label'),
      left: box.left,
      right: box.right,
      height: box.height,
      iconWidth: icon.width,
      iconHeight: icon.height,
      iconRight: icon.right,
      labelLeft: label.left,
      strokeWidth: getComputedStyle(item.querySelector('svg')).strokeWidth,
      display: getComputedStyle(item).display,
    };
  });
  const footer = nav.querySelector('.sidebar-footer');
  const lastItem = nav.querySelectorAll('.app-nav-item');
  return {
    navLeft: navBox.left,
    navRight: navBox.right,
    paddingLeft: parseFloat(navStyle.paddingLeft),
    sections,
    rows,
    footerTop: footer === null ? null : footer.getBoundingClientRect().top,
    lastRowBottom: lastItem[lastItem.length - 1].getBoundingClientRect().bottom,
    footerText: footer === null ? '' : footer.textContent,
    headerFooterShown: getComputedStyle(document.querySelector('.app-header > .sidebar-footer')).display,
    pill: (() => {
      const pill = document.querySelector('.app-nav-person');
      const style = getComputedStyle(pill);
      return { border: style.borderTopWidth, background: style.backgroundColor, after: getComputedStyle(pill, '::after').content };
    })(),
  };
})()`;

interface Measured {
  readonly navLeft: number;
  readonly navRight: number;
  readonly paddingLeft: number;
  readonly sections: string[][];
  readonly rows: Row[];
  readonly footerTop: number | null;
  readonly lastRowBottom: number;
  readonly footerText: string;
  readonly headerFooterShown: string;
  readonly pill: { border: string; background: string; after: string };
}

test('the phone drawer groups its rows and gives each a full-width 44px target (#2125)', async ({
  browser,
}, testInfo) => {
  test.setTimeout(60_000);
  const context = await newSeededContext(browser, baseUrl);
  const page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  await openSharedPerson(page, baseUrl, EINSTEIN);
  await page.getByRole('banner').getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(page.getByRole('banner').getByRole('link', { name: 'Charts', exact: true })).toBeVisible();

  const m = await page.evaluate<Measured>(MEASURE);
  testInfo.annotations.push({ type: 'drawer', description: JSON.stringify(m) });
  console.log(`drawer ${JSON.stringify(m)}`);

  expect(m.sections).toEqual([
    ['Overview', 'Consultation', 'Charts', 'Interpretation'],
    ['Transits & Forecast', 'Progressions & Directions'],
    ['Relationship Charts', 'Astrocartography'],
    ['Birth record', 'Tools', 'PDF'],
  ]);
  const contentLeft = m.navLeft + m.paddingLeft;
  for (const row of m.rows) {
    expect(row.display, row.label).toBe('flex');
    expect(row.height, `${row.label} height`).toBeGreaterThanOrEqual(44);
    expect(row.iconWidth, row.label).toBe(20);
    expect(row.iconHeight, row.label).toBe(20);
    expect(row.strokeWidth, row.label).toBe('1.5px');
    // The icon box and the label: a 12px gap, so every label starts in one column.
    expect(row.labelLeft - row.iconRight, `${row.label} icon gap`).toBeCloseTo(12, 0);
    expect(row.labelLeft, `${row.label} label column`).toBeCloseTo(m.rows[0]?.labelLeft ?? 0, 0);
    // The row spans the drawer's content width: no narrower than the drawer less its padding.
    expect(row.left, `${row.label} left`).toBeCloseTo(contentLeft, 0);
    expect(row.right, `${row.label} right`).toBeCloseTo(m.navRight - m.paddingLeft, 0);
  }
  // The drawer's own inset is 8px (plus the safe-area inset, 0 here).
  expect(m.paddingLeft).toBe(8);
  // The version and About links close the drawer, below the last row; the header's own copy is hidden.
  expect(m.footerText).toContain('Version');
  expect(m.footerText).toContain('About & Licence');
  expect(m.footerTop).toBeGreaterThan(m.lastRowBottom);
  expect(m.headerFooterShown).toBe('none');
  // The person pill is a control: a bordered surface with a chevron.
  expect(m.pill.border).toBe('1px');
  expect(m.pill.after).not.toBe('none');
  await context.close();
});

test('the desktop rail is unchanged: no group wrappers drawn, the footer stays in the rail (#2125)', async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const context = await newSeededContext(browser, baseUrl);
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 800 });
  await openSharedPerson(page, baseUrl, EINSTEIN);
  const header = page.getByRole('banner');
  await expect(header.getByRole('link', { name: 'Charts', exact: true })).toBeVisible();
  expect(await page.locator('nav#app-nav .app-nav-section').count()).toBe(0);
  expect(await page.locator('nav#app-nav .sidebar-footer').count()).toBe(0);
  await expect(header.locator('.sidebar-footer')).toBeVisible();
  const heights = await header
    .locator('.rail-nav-item .app-nav-item')
    .evaluateAll((items: readonly { getBoundingClientRect: () => { height: number } }[]) =>
      items.map((item) => item.getBoundingClientRect().height),
    );
  for (const height of heights) expect(height).toBeLessThan(44);
  await context.close();
});
