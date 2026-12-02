/**
 * Table header alignment (#2124, guidelines §8): a column header lines up with its data. The right edge of the
 * label over an end-aligned column meets the right edge of the first body cell's text, and a centred column's
 * header is centred over its cell. Measured on the Placements table at 1280x800 and 390x844.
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

interface Offsets {
  readonly label: string;
  readonly align: string;
  /** Header label right edge minus the first body cell's text right edge. */
  readonly rightOffset: number;
  /** Header label centre minus the first body cell's text centre. */
  readonly centreOffset: number;
  readonly hasHelp: boolean;
}

/** Measures one header of the Placements table against the first body cell of its column. */
async function measure(page: Page, label: string): Promise<Offsets> {
  // A string, not a function: the e2e project has no DOM lib.
  return page.evaluate<Offsets>(`((name) => {
    const table = [...document.querySelectorAll('.data-table')].find((t) =>
      [...t.querySelectorAll('thead th')].some((th) => th.textContent.trim().startsWith('Deg')),
    );
    if (table === undefined) throw new Error('no Positions table');
    const heads = [...table.querySelectorAll('thead th')];
    const index = heads.findIndex((th) => th.textContent.replace(/[▲▼?\\s]/g, '') === name);
    const th = heads[index];
    const cell = table.querySelector('tbody tr')?.children[index];
    if (th === undefined || cell === undefined) throw new Error('no column ' + name);
    th.scrollIntoView({ inline: 'center', block: 'nearest' });
    const labelElement = th.querySelector('.data-table-head-cell > button, .data-table-label') ?? th;
    const textRect = (el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getBoundingClientRect();
    };
    const head = textRect(labelElement);
    const body = textRect(cell);
    return {
      label: name,
      align: th.getAttribute('data-align') ?? '',
      rightOffset: head.right - body.right,
      centreOffset: head.left + head.width / 2 - (body.left + body.width / 2),
      hasHelp: th.querySelector('.data-table-help') !== null,
    };
  })(${JSON.stringify(label)})`);
}

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  test(`Placements headers line up with their values at ${String(viewport.width)}x${String(viewport.height)} (#2124)`, async ({
    browser,
  }, testInfo) => {
    test.setTimeout(60_000);
    const context = await newSeededContext(browser, baseUrl);
    const page = await context.newPage();
    // Navigation is a drawer on a phone, so the chart is opened at desktop width and then resized.
    await page.setViewportSize({ width: 1280, height: 800 });
    await openSharedPerson(page, baseUrl, EINSTEIN);
    await openNatalChart(page, 'Placements');
    await expect(page.locator('.data-table').first()).toBeVisible();
    await page.setViewportSize(viewport);

    const results: Offsets[] = [];
    for (const name of ['Deg', 'Min', 'Sec', 'House', 'Symbol']) results.push(await measure(page, name));
    testInfo.annotations.push({ type: 'offsets', description: JSON.stringify(results) });
    console.log(`offsets ${String(viewport.width)}: ${JSON.stringify(results)}`);

    for (const r of results) {
      if (r.label === 'Symbol') {
        expect(r.align).toBe('center');
        expect(Math.abs(r.centreOffset)).toBeLessThanOrEqual(1);
      } else {
        expect(r.align).toBe('end');
        expect(Math.abs(r.rightOffset)).toBeLessThanOrEqual(r.hasHelp ? 24 : 1);
      }
    }
    await context.close();
  });
}
