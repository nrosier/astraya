/**
 * The People toolbar (#2122): the quick filter and the Chart query and Saved searches pills share one dense height on
 * desktop and keep the 44px touch target on a touch device; a filter that matches nobody offers a Clear action.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Locator } from '@playwright/test';
import type { FastifyInstance } from 'fastify';
import { build } from '../server/index.ts';
import { newSeededContext } from './shared-people.ts';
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

async function height(locator: Locator): Promise<number> {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  return box?.height ?? 0;
}

test('the filter and the two pills share one height at 1280x800', async ({ browser }) => {
  test.setTimeout(180_000);
  const context = await newSeededContext(browser, baseUrl, { viewport: { width: 1280, height: 800 } });
  try {
    const page = await context.newPage();
    await gotoAndSettle(page, `${baseUrl}/#/people`);
    const toolbar = page.getByRole('search');
    const heights = [
      await height(toolbar.getByRole('searchbox').or(toolbar.locator('input').first()).first()),
      await height(toolbar.getByRole('button', { name: 'Chart query', exact: true })),
      await height(toolbar.getByRole('button', { name: 'Saved searches', exact: true })),
    ];
    const [first = 0, second = 0, third = 0] = heights;
    expect(Math.abs(first - second)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(first - third)).toBeLessThanOrEqual(0.5);
  } finally {
    await context.close();
  }
});

test('the filter and the two pills are at least 44px on touch at 390x844', async ({ browser }) => {
  test.setTimeout(180_000);
  const context = await newSeededContext(browser, baseUrl, {
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  try {
    const page = await context.newPage();
    await gotoAndSettle(page, `${baseUrl}/#/people`);
    const toolbar = page.getByRole('search');
    expect(await height(toolbar.locator('input').first())).toBeGreaterThanOrEqual(44);
    expect(await height(toolbar.getByRole('button', { name: 'Chart query', exact: true }))).toBeGreaterThanOrEqual(44);
    expect(await height(toolbar.getByRole('button', { name: 'Saved searches', exact: true }))).toBeGreaterThanOrEqual(
      44,
    );
  } finally {
    await context.close();
  }
});

test('a filter that matches nobody offers Clear, which restores the list', async ({ browser }) => {
  test.setTimeout(180_000);
  const context = await newSeededContext(browser, baseUrl, { viewport: { width: 1280, height: 800 } });
  try {
    const page = await context.newPage();
    await gotoAndSettle(page, `${baseUrl}/#/people`);
    const input = page.getByRole('search').locator('input').first();
    const rows = page.locator('ul.people:not(.saved-query-list) a.person');
    // Wait for the seeded list to render before counting it; counting at once can see zero rows.
    await expect(rows.first()).toBeVisible();
    const before = await rows.count();
    expect(before).toBeGreaterThan(0);
    await input.fill('zzzz');
    await expect(rows).toHaveCount(0);
    await page.getByRole('button', { name: 'Clear the filter', exact: true }).click();
    await expect(rows).toHaveCount(before);
    await expect(input).toHaveValue('');
    await expect(input).toBeFocused();
  } finally {
    await context.close();
  }
});
