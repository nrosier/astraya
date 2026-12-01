/**
 * Heading sizes follow the heading level (#2118): a bare h1 is the display size, an h2 is --h2-size and an h3
 * is --h3-size, whatever wrapper it sits in. On each route, a hidden probe takes the token's computed size and
 * every visible heading in `main` is compared with it. The `.page-header--return` h1 is one step smaller by
 * design (#1140) and is skipped. A mismatch is a finding to report, not a case to special-case here.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import type { FastifyInstance } from 'fastify';
import { build } from '../server/index.ts';
import { EINSTEIN, newSeededContext, openSharedPerson } from './shared-people.ts';
import { gotoAndSettle } from './support.ts';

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

/** A route below the app root, or below `#/people/:id/` when `person` is true. */
const ROUTES: readonly { readonly name: string; readonly path: string; readonly person: boolean }[] = [
  { name: 'People', path: 'people', person: false },
  { name: 'Preferences appearance', path: 'preferences/appearance', person: false },
  { name: 'Report', path: 'report', person: true },
  { name: 'Transits', path: 'timing/transits', person: true },
  { name: 'Natal matrix', path: 'charts/natal/matrix', person: true },
  { name: 'Astrocartography', path: 'location/astrocartography', person: true },
];

type Level = 'h1' | 'h2' | 'h3';

interface Mismatch {
  readonly text: string;
  readonly classes: string;
  readonly size: string;
  readonly expected: string;
  readonly weight: string;
}

/** Headings in `main` of one level whose computed size (or weight, for h2 and h3) differs from the token's. */
async function mismatches(page: Page, level: Level): Promise<{ count: number; wrong: Mismatch[] }> {
  const token = level === 'h1' ? '--text-display' : level === 'h2' ? '--h2-size' : '--h3-size';
  const checkWeight = level !== 'h1';
  return page.evaluate<{ count: number; wrong: Mismatch[] }>(`(() => {
    const probe = document.createElement('div');
    probe.setAttribute('style', 'position:absolute;visibility:hidden;font-size:var(${token})');
    document.body.appendChild(probe);
    const expected = getComputedStyle(probe).fontSize;
    probe.remove();
    const wrong = [];
    let count = 0;
    for (const el of document.querySelectorAll('main ${level}')) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (el.closest('.page-header--return')) continue;
      count += 1;
      const style = getComputedStyle(el);
      if (style.fontSize !== expected || (${String(checkWeight)} && style.fontWeight !== '600')) {
        wrong.push({
          text: (el.textContent || '').trim().slice(0, 60),
          classes: el.className + ' < ' + (el.parentElement ? el.parentElement.className : ''),
          size: style.fontSize,
          expected,
          weight: style.fontWeight,
        });
      }
    }
    return { count, wrong };
  })()`);
}

test.describe('heading sizes follow the level (#2118)', () => {
  let context: BrowserContext;
  let page: Page;

  test.beforeEach(async ({ browser }) => {
    context = await newSeededContext(browser, baseUrl, { viewport: { width: 1280, height: 800 } });
    page = await context.newPage();
  });

  test.afterEach(async () => {
    await context.close();
  });

  for (const { name, path, person } of ROUTES) {
    test(`${name}: h1 is the display size, h2 and h3 the heading tokens at weight 600`, async () => {
      test.setTimeout(90_000);

      await openSharedPerson(page, baseUrl, EINSTEIN);
      await expect(page).toHaveURL(/#\/people\/[^/]+\//);
      const personId = /#\/people\/([^/?]+)/.exec(page.url())?.[1];
      if (personId === undefined) throw new Error(`no person id in ${page.url()}`);
      const target = person ? `people/${personId}/${path}` : path;
      await gotoAndSettle(page, `${baseUrl}/#/${target}`);
      await expect(page.locator('main h1, main h2').first()).toBeVisible({ timeout: 60_000 });

      let compared = 0;
      for (const level of ['h1', 'h2', 'h3'] as const) {
        const result = await mismatches(page, level);
        expect(result.wrong, `${level} on ${name}`).toEqual([]);
        compared += result.count;
      }
      // Guards against a vacuous pass: the route must have rendered headings to compare.
      expect(compared, `headings compared on ${name}`).toBeGreaterThan(0);
    });
  }
});
