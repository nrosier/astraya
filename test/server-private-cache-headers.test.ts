/**
 * #2083: a private API response is not stored by the browser or a shared cache (`private, no-store`); the static asset
 * policy is unchanged; the profile overlay keeps its `no-store`. Real build, `app.inject()`, and a temp database.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { build } from '../server/index.ts';

const BOOTSTRAP_TOKEN = 'test-bootstrap-token';
const PASSWORD = 'correct-horse-battery';
let app: FastifyInstance;
let dir: string;

beforeEach(async () => {
  process.env.LOG_LEVEL = 'silent';
  process.env.ASTRAYA_BOOTSTRAP_TOKEN = BOOTSTRAP_TOKEN;
  dir = mkdtempSync(join(tmpdir(), 'astraya-cache-headers-'));
  app = await build({ dbPath: join(dir, 'astraya.db') });
});

afterEach(async () => {
  await app.close();
  delete process.env.ASTRAYA_BOOTSTRAP_TOKEN;
  rmSync(dir, { recursive: true, force: true });
});

async function signedInCookie(): Promise<string> {
  const setup = await app.inject({
    method: 'POST',
    url: '/api/setup',
    payload: { token: BOOTSTRAP_TOKEN, username: 'admin', password: PASSWORD },
  });
  const cookie = setup.cookies.find((c) => c.name.startsWith('astraya'))?.value ?? setup.cookies[0]?.value;
  if (!cookie) throw new Error('setup did not set a session cookie');
  return cookie;
}

describe('private API responses are not stored (#2083)', () => {
  it('a signed-in success response from a private route is private, no-store', async () => {
    const cookie = await signedInCookie();
    const response = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      cookies: { astraya_session: cookie },
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('private, no-store');
  });

  it('an error response from a private route is private, no-store', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/nope' });
    expect(response.statusCode).toBe(404);
    expect(response.headers['cache-control']).toBe('private, no-store');
  });

  it('the profile overlay keeps its own no-store on a signed-in response', async () => {
    const cookie = await signedInCookie();
    const response = await app.inject({
      method: 'POST',
      url: '/api/profile-overlay/check',
      payload: { date: '2001-02-03', name: 'example' },
      cookies: { astraya_session: cookie },
    });
    expect(response.headers['cache-control']).toBe('no-store');
  });
});

describe('static assets keep their policy (#2083)', () => {
  it('a built asset under /assets/ is immutable', async () => {
    const assetsDir = join(import.meta.dirname, '..', 'dist', 'assets');
    const { existsSync, mkdirSync, writeFileSync, rmSync: rm } = await import('node:fs');
    const created = !existsSync(join(import.meta.dirname, '..', 'dist'));
    mkdirSync(assetsDir, { recursive: true });
    writeFileSync(join(assetsDir, 'probe-2083.js'), 'console.log(1);');
    try {
      const response = await app.inject({ method: 'GET', url: '/assets/probe-2083.js' });
      expect(response.statusCode).toBe(200);
      expect(response.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    } finally {
      rm(join(assetsDir, 'probe-2083.js'), { force: true });
      if (created) rm(join(import.meta.dirname, '..', 'dist'), { recursive: true, force: true });
    }
  });
});
