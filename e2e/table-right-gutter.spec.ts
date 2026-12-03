/**
 * Right gutter on end-aligned table columns (#2124, owner decision 2026-12-03): every end-aligned (right-aligned) column
 * keeps a gutter after its values that matches the cell's left padding, and the resize handle stays out of the value
 * area. Measured on the Placements, Aspects and Profections tables at 1280x800 and 390x844: for each end-aligned column
 * the gap between the right edge of the first body cell's text and the right edge of its cell, and between the right
 * edge of the header label and its cell.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { FastifyInstance } from 'fastify';
import { build } from '../server/index.ts';
import { EINSTEIN, newSeededContext, openSharedPerson } from './shared-people.ts';
import { openNatalChart } from './support.ts';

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

interface Gap {
  readonly label: string;
  /** Right edge of the first body cell's text to the right edge of that cell. */
  readonly valueGap: number;
  /** Right edge of the header label to the right edge of the header cell. */
  readonly headGap: number;
  /** The cell's left padding, for comparison. */
  readonly leftPadding: number;
  /** Width of the resize handle's overlap on the value area: handle left edge minus the value's right edge (>= 0 means clear). */
  readonly handleClearance: number | null;
}

/** Every end-aligned column of the first table with a header containing `marker`. */
async function measureEndColumns(page: Page, marker: string): Promise<Gap[]> {
  // A string, not a function: the e2e project has no DOM lib.
  return page.evaluate<Gap[]>(`((marker) => {
    const table = [...document.querySelectorAll('.data-table')].find((t) =>
      [...t.querySelectorAll('thead th')].some((th) => th.textContent.trim().startsWith(marker)),
    );
    if (table === undefined) throw new Error('no table with a ' + marker + ' column');
    const textRight = (el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getBoundingClientRect().right;
    };
    const heads = [...table.querySelectorAll('thead th')];
    const row = table.querySelector('tbody tr');
    const out = [];
    heads.forEach((th, index) => {
      if (th.getAttribute('data-align') !== 'end') return;
      const cell = row?.children[index];
      if (cell === undefined) return;
      th.scrollIntoView({ inline: 'center', block: 'nearest' });
      const label = th.querySelector('.data-table-head-cell > button, .data-table-label') ?? th;
      const valueRight = textRight(cell);
      const handle = th.querySelector('.data-table-resize');
      const handleStyle = handle === null ? null : getComputedStyle(handle);
      const handleLeft =
        handle !== null && handleStyle !== null && handleStyle.display !== 'none'
          ? handle.getBoundingClientRect().left
          : null;
      out.push({
        label: th.textContent.replace(/[▲▼?\\s]/g, ''),
        valueGap: cell.getBoundingClientRect().right - valueRight,
        headGap: th.getBoundingClientRect().right - textRight(label),
        leftPadding: parseFloat(getComputedStyle(cell).paddingLeft),
        handleClearance: handleLeft === null ? null : handleLeft - valueRight,
      });
    });
    return out;
  })(${JSON.stringify(marker)})`);
}

const TABLES: readonly {
  readonly name: string;
  readonly marker: string;
  readonly open: (page: Page) => Promise<void>;
}[] = [
  {
    name: 'Placements',
    marker: 'Deg',
    open: async (page) => {
      await openNatalChart(page, 'Placements');
    },
  },
  {
    name: 'Aspects',
    marker: 'Orb',
    open: async (page) => {
      await openNatalChart(page, 'Aspects');
    },
  },
  {
    name: 'Profections',
    marker: 'Period',
    open: async (page) => {
      await page.getByRole('link', { name: 'Progressions & Directions', exact: true }).click();
      await page.locator('nav.section-tabs').getByRole('link', { name: 'Profections', exact: true }).click();
    },
  },
];

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  for (const table of TABLES) {
    test(`${table.name}: end-aligned values keep a right gutter at ${String(viewport.width)}x${String(viewport.height)} (#2124)`, async ({
      browser,
    }, testInfo) => {
      test.setTimeout(60_000);
      const context = await newSeededContext(browser, baseUrl);
      const page = await context.newPage();
      // Navigation is a drawer on a phone, so the table is opened at desktop width and then resized.
      await page.setViewportSize({ width: 1280, height: 800 });
      await openSharedPerson(page, baseUrl, EINSTEIN);
      await table.open(page);
      await expect(page.locator('.data-table').first()).toBeVisible();
      await page.setViewportSize(viewport);

      const gaps = await measureEndColumns(page, table.marker);
      testInfo.annotations.push({ type: 'gaps', description: JSON.stringify(gaps) });
      console.log(`gaps ${table.name} ${String(viewport.width)}: ${JSON.stringify(gaps)}`);
      expect(gaps.length).toBeGreaterThan(0);
      for (const gap of gaps) {
        // The gutter after a value is at least the left padding of its cell (1px for sub-pixel rounding).
        expect(gap.valueGap, `${gap.label} value gutter`).toBeGreaterThanOrEqual(gap.leftPadding - 1);
        expect(gap.headGap, `${gap.label} header gutter`).toBeGreaterThanOrEqual(gap.leftPadding - 1);
        // The resize handle (a fine pointer only) never covers the value area.
        if (gap.handleClearance !== null) {
          expect(gap.handleClearance, `${gap.label} handle clearance`).toBeGreaterThanOrEqual(-1);
        }
      }
      await context.close();
    });
  }
}
