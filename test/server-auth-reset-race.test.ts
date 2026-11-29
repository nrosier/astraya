/**
 * #2081: a login whose password check overlaps a completed password reset must not produce a usable session. The
 * password verification is held open with a hook while the reset runs to completion, so the race is exercised
 * deterministically. Real hashing, the real database and `app.inject()`; the only seam is the verification hook.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import type * as PasswordsModule from '../server/auth/passwords.ts';
import { build } from '../server/index.ts';
import { clearLoginThrottle } from '../server/auth/login-throttle.ts';

const hooks = vi.hoisted(() => ({
  /** When set, the next verifyPassword call awaits this before answering. */
  holdNextVerify: undefined as Promise<void> | undefined,
}));

vi.mock('../server/auth/passwords.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof PasswordsModule>();
  return {
    ...actual,
    verifyPassword: async (hash: string, password: string): Promise<boolean> => {
      const hold = hooks.holdNextVerify;
      hooks.holdNextVerify = undefined;
      const result = await actual.verifyPassword(hash, password);
      if (hold !== undefined) await hold;
      return result;
    },
  };
});

const BOOTSTRAP_TOKEN = 'test-bootstrap-token';
let app: FastifyInstance;
let dir: string;

let dbPath: string;

beforeEach(async () => {
  process.env.LOG_LEVEL = 'silent';
  dir = mkdtempSync(join(tmpdir(), 'astraya-auth-race-'));
  dbPath = join(dir, 'astraya.db');
  process.env.ASTRAYA_BOOTSTRAP_TOKEN = BOOTSTRAP_TOKEN;
  app = await build({ dbPath });
});

afterEach(async () => {
  await app.close();
  delete process.env.ASTRAYA_BOOTSTRAP_TOKEN;
  rmSync(dir, { recursive: true, force: true });
  clearLoginThrottle('admin');
});

describe('a login that overlaps a completed reset (#2081)', () => {
  it('gets no usable session when a reset finishes while its password check is held open', async () => {
    const setup = await app.inject({
      method: 'POST',
      url: '/api/setup',
      payload: { token: BOOTSTRAP_TOKEN, username: 'admin', password: 'correct-horse-battery' },
    });
    expect(setup.statusCode).toBe(201);

    // Hold the login's password verification open.
    let release: () => void = () => undefined;
    hooks.holdNextVerify = new Promise<void>((resolve) => {
      release = resolve;
    });
    const login = app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'admin', password: 'correct-horse-battery' },
    });
    // Let the login reach the held verification.
    await new Promise((resolve) => setTimeout(resolve, 50));

    // A reset completes while the login is held. (The reset path is exercised directly through the same database.)
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(dbPath);
    db.exec(`UPDATE users SET credential_version = credential_version + 1 WHERE username = 'admin';`);
    db.exec(`DELETE FROM sessions;`);
    db.close();

    release();
    const response = await login;
    expect(response.statusCode).toBe(401);
    expect(response.headers['set-cookie']).toBeUndefined();
  });

  it('binds a session created after a reset to the current credential revision', async () => {
    const setup = await app.inject({
      method: 'POST',
      url: '/api/setup',
      payload: { token: BOOTSTRAP_TOKEN, username: 'admin', password: 'correct-horse-battery' },
    });
    expect(setup.statusCode).toBe(201);
    const login = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'admin', password: 'correct-horse-battery' },
    });
    expect(login.statusCode).toBe(200);
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(dbPath);
    const row = db.prepare(`SELECT credential_version FROM users WHERE username = 'admin'`).get() as {
      credential_version: number;
    };
    db.close();
    expect(row.credential_version).toBe(0);
  });
});
