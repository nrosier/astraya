/**
 * Primary Directions phone order and title targets (#2115): on a phone the controls panel comes first in the DOM (so
 * reading and focus order match the visual order), on desktop it still sits in the right-hand column, and a page title
 * that is a glossary term meets the target floor (44px coarse pointer, 24px otherwise).
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { FastifyInstance } from 'fastify';
import { build } from '../server/index.ts';
import { EINSTEIN, newSeededContext, openSharedPerson } from './shared-people.ts';
import { gotoAndSettle } from './support.ts';

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } as const;
const DESKTOP = { viewport: { width: 1280, height: 800 } } as const;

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

async function openRoute(page: Page, route: string): Promise<void> {
  await openSharedPerson(page, baseUrl, EINSTEIN);
  await page.waitForURL(/#\/people\/[^/]+\//);
  const personId = /#\/people\/([^/]+)\//.exec(page.url())?.[1] ?? '';
  await gotoAndSettle(page, `${baseUrl}/#/people/${personId}/${route}`);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 30_000 });
}

test('on a phone the controls come first in both DOM and layout (#2115)', async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await newSeededContext(browser, baseUrl, PHONE);
  const page = await context.newPage();
  try {
    await openRoute(page, 'timing/primary-directions');
    // A string expression: the e2e project has no DOM lib, and the app's CSP blocks eval-style polling, not evaluate.
    const domFirst = await page.evaluate<boolean>(`(() => {
      const side = document.querySelector('.timing-layout-side');
      const main = document.querySelector('.timing-layout-main');
      if (side === null || main === null) return false;
      return (side.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    })()`);
    expect(domFirst).toBe(true);
    const controls = await page.locator('.timing-controls').boundingBox();
    const card = await page.locator('.timing-layout-main .timing-card').first().boundingBox();
    expect(controls).not.toBeNull();
    expect(card).not.toBeNull();
    expect(controls?.y ?? Infinity).toBeLessThan(card?.y ?? -Infinity);
  } finally {
    await context.close();
  }
});

test('on desktop the controls stay on the right (#2115)', async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await newSeededContext(browser, baseUrl, DESKTOP);
  const page = await context.newPage();
  try {
    await openRoute(page, 'timing/primary-directions');
    const main = await page.locator('.timing-layout-main').boundingBox();
    const side = await page.locator('.timing-layout-side').boundingBox();
    expect(main).not.toBeNull();
    expect(side).not.toBeNull();
    expect(side?.x ?? 0).toBeGreaterThan((main?.x ?? 0) + (main?.width ?? 0) - 1);
  } finally {
    await context.close();
  }
});

for (const pointer of [
  { name: 'touch', min: 44, options: PHONE },
  { name: 'desktop', min: 24, options: DESKTOP },
] as const) {
  test(`title glossary triggers meet the ${String(pointer.min)}px target on a ${pointer.name} pointer (#2115)`, async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const context = await newSeededContext(browser, baseUrl, pointer.options);
    const page = await context.newPage();
    try {
      for (const route of ['timing/transits', 'timing/primary-directions']) {
        await openRoute(page, route);
        const trigger = page.locator('.page-header-term > .primitive-tooltip-trigger').first();
        await expect(trigger).toBeVisible();
        const box = await trigger.boundingBox();
        expect(box?.height ?? 0, route).toBeGreaterThanOrEqual(pointer.min);
      }
    } finally {
      await context.close();
    }
  });
}
