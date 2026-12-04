// @vitest-environment jsdom
/**
 * `session-context.tsx` against a real `build()` server (same style as
 * `test/sync-engine.test.ts`) and real `openStore()` stores (`fake-indexeddb`,
 * installed globally by `test/setup.ts`) — the adoption prompt's
 * cross-account-bleed guard (#109) and the offline-boot fallback are wiring
 * between real modules, not something a mock of either side could prove.
 *
 * A `Probe` component records the hook's latest value into a module-level
 * variable on every render, read back after `vi.waitFor` settles — simpler
 * than driving `AccountPanel`'s form fields through synthetic DOM events for
 * logic that lives in `session-context.tsx`, not in the form.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { actWaitFor } from './act-wait-for.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance } from 'fastify';
import { build } from '../server/index.ts';
import { hashPassword } from '../server/auth/passwords.ts';
import { openStore } from '../src/store/store.ts';
import { SessionProvider, useSession, useStoreStatus, useSyncEngine } from '../src/ui/session-context.js';
import { OIDC_CALLBACK_PATH } from '../src/ui/oidc-pkce.js';
import {
  accountCacheKey,
  getAccountPreferences,
  resetAccountPreferencesForTests,
  setAccountPreferences,
} from '../src/ui/account-preferences.js';
import { startFakeAuthentik, type FakeAuthentik } from './fake-authentik.ts';
import type { AdoptionPrompt, StoreStatus } from '../src/ui/session-context.js';
import type { AuthUser } from '../src/sync/auth-client.js';
import type { SyncEngine } from '../src/sync/engine.js';

const BOOTSTRAP_TOKEN = 'test-bootstrap-token';
const WAIT = { timeout: 5000 };
const LAST_USER_KEY = 'astraya:lastUserId';

process.env.LOG_LEVEL = 'silent';

let dir: string;
let dbPath: string;
let app: FastifyInstance;
let baseUrl: string;
const realFetch = globalThis.fetch;

interface ProbeApi {
  readonly status: StoreStatus;
  readonly engine: SyncEngine | undefined;
  readonly user: AuthUser | undefined;
  readonly adoption: AdoptionPrompt | undefined;
  readonly signIn: (username: string, password: string, totpCode?: string) => Promise<void>;
  readonly signOut: () => Promise<void>;
  readonly resolveAdoption: (accept: boolean) => Promise<void>;
}

let latest: ProbeApi | undefined;

function Probe(): null {
  const status = useStoreStatus();
  const engine = useSyncEngine();
  const session = useSession();
  latest = { status, engine, ...session };
  return null;
}

function mount(): { container: HTMLElement; root: Root } {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(
      <SessionProvider>
        <Probe />
      </SessionProvider>,
    );
  });
  return { container, root };
}

function unmount(root: Root, container: HTMLElement): void {
  act(() => {
    root.unmount();
  });
  container.remove();
  latest = undefined;
}

/** A persistent cookie jar for the whole test, matching a single browser tab's single origin. */
function installFetch(): void {
  let cookie: string | undefined;
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), baseUrl);
    const headers = new Headers(init?.headers);
    if (cookie !== undefined) headers.set('cookie', cookie);
    const response = await realFetch(url, { ...init, headers });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie !== null) cookie = setCookie.split(';')[0];
    return response;
  };
}

async function deleteAllDatabases(): Promise<void> {
  const databases = await indexedDB.databases();
  await Promise.all(
    databases.map(async (info) => {
      const name = info.name;
      if (name === undefined) return;
      await new Promise<void>((resolve, reject) => {
        const request = indexedDB.deleteDatabase(name);
        request.onsuccess = () => {
          resolve();
        };
        request.onerror = () => {
          reject(request.error ?? new Error(`deleteDatabase(${name}) failed`));
        };
        request.onblocked = () => {
          resolve();
        };
      });
    }),
  );
}

/** Bypasses `/api/setup`'s one-admin-only rule, for a second account in the bleed-guard test. */
async function insertUser(username: string, password: string): Promise<string> {
  const id = randomUUID();
  const passwordHash = await hashPassword(password);
  const raw = new DatabaseSync(dbPath);
  raw
    .prepare("INSERT INTO users (id, username, password_hash, role, created_at) VALUES (?, ?, ?, 'user', ?)")
    .run(id, username, passwordHash, new Date().toISOString());
  raw.close();
  return id;
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'astraya-session-context-test-'));
  dbPath = join(dir, 'astraya.db');
  process.env.ASTRAYA_BOOTSTRAP_TOKEN = BOOTSTRAP_TOKEN;
  process.env.ASTRAYA_ENCRYPTION_KEY = randomBytes(32).toString('base64');
  app = await build({ dbPath });
  await app.listen({ port: 0, host: '127.0.0.1' });
  const address = app.server.address();
  if (address === null || typeof address === 'string') throw new Error('server did not bind to a port');
  baseUrl = `http://127.0.0.1:${String(address.port)}`;
  await realFetch(new URL('/api/setup', baseUrl), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: BOOTSTRAP_TOKEN, username: 'alice', password: 'correct-horse-battery' }),
  });
  installFetch();
  localStorage.clear();
  resetAccountPreferencesForTests();
});

afterEach(async () => {
  globalThis.fetch = realFetch;
  await app.close();
  await deleteAllDatabases();
  delete process.env.ASTRAYA_BOOTSTRAP_TOKEN;
  delete process.env.ASTRAYA_ENCRYPTION_KEY;
  rmSync(dir, { recursive: true, force: true });
  localStorage.clear();
});

describe('signed out', () => {
  it('opens the anonymous store with no account and no sync engine', async () => {
    const { container, root } = mount();
    try {
      await actWaitFor(() => {
        expect(latest?.status.kind).toBe('ready');
      }, WAIT);
      expect(latest?.user).toBeUndefined();
      expect(latest?.engine).toBeUndefined();
      expect(latest?.adoption).toBeUndefined();
    } finally {
      unmount(root, container);
    }
  });
});

describe('signing in with no local data', () => {
  it('switches to the account store directly, with no adoption prompt', async () => {
    const { container, root } = mount();
    try {
      await actWaitFor(() => {
        expect(latest?.status.kind).toBe('ready');
      }, WAIT);

      await act(async () => {
        await latest?.signIn('alice', 'correct-horse-battery');
      });

      expect(latest?.adoption).toBeUndefined();
      await actWaitFor(() => {
        expect(latest?.user?.username).toBe('alice');
      }, WAIT);
    } finally {
      unmount(root, container);
    }
  });
});

describe('signIn and the second-step code (#1500)', () => {
  /** Records the JSON body of each login call, then passes it on to the real server. */
  function recordLoginBodies(): string[] {
    const bodies: string[] = [];
    const inner = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      if (typeof input === 'string' && input.endsWith('/api/auth/login') && typeof init?.body === 'string')
        bodies.push(init.body);
      return inner(input, init);
    };
    return bodies;
  }

  it('passes the code through to the login request, and omits it without one', async () => {
    const { container, root } = mount();
    try {
      await actWaitFor(() => {
        expect(latest?.status.kind).toBe('ready');
      }, WAIT);
      const bodies = recordLoginBodies();

      await act(async () => {
        await latest?.signIn('alice', 'correct-horse-battery').catch(() => undefined);
      });
      expect(bodies[0]).toBe('{"username":"alice","password":"correct-horse-battery"}');

      await act(async () => {
        await latest?.signIn('alice', 'correct-horse-battery', '123456').catch(() => undefined);
      });
      const withCode = bodies.find((body) => body.includes('totpCode'));
      expect(JSON.parse(withCode ?? '{}')).toEqual({
        username: 'alice',
        password: 'correct-horse-battery',
        totpCode: '123456',
      });
    } finally {
      unmount(root, container);
    }
  });
});

describe('adoption on sign-in with existing local data (#109)', () => {
  it('prompts, and adopts the anonymous log into the account on accept', async () => {
    const anonymous = await openStore();
    await anonymous.mutate([{ entity: 'person', entityId: 'p1', field: 'displayName', value: 'Ada' }]);
    anonymous.close();

    const { container, root } = mount();
    try {
      await actWaitFor(() => {
        expect(latest?.status.kind).toBe('ready');
      }, WAIT);

      await act(async () => {
        await latest?.signIn('alice', 'correct-horse-battery');
      });

      await actWaitFor(() => {
        expect(latest?.adoption?.recordCount).toBe(1);
      }, WAIT);
      // Not switched yet — the prompt is shown over the still-anonymous data.
      expect(latest?.user).toBeUndefined();

      await act(async () => {
        await latest?.resolveAdoption(true);
      });

      await actWaitFor(() => {
        expect(latest?.user?.username).toBe('alice');
      }, WAIT);
      expect(latest?.adoption).toBeUndefined();
      expect(latest?.status.kind === 'ready' && latest.status.store.state.people.get('p1')?.displayName).toBe('Ada');

      const reopenedAnonymous = await openStore();
      const decision = await reopenedAnonymous.getAdoptionDecision();
      reopenedAnonymous.close();
      expect(decision).toBe(`user:${String(latest?.user?.id)}`);
    } finally {
      unmount(root, container);
    }
  });

  it('leaves the data on this device on decline, and never prompts again', async () => {
    const anonymous = await openStore();
    await anonymous.mutate([{ entity: 'person', entityId: 'p1', field: 'displayName', value: 'Ada' }]);
    anonymous.close();

    const { container, root } = mount();
    try {
      await actWaitFor(() => {
        expect(latest?.status.kind).toBe('ready');
      }, WAIT);

      await act(async () => {
        await latest?.signIn('alice', 'correct-horse-battery');
      });
      await actWaitFor(() => {
        expect(latest?.adoption?.recordCount).toBe(1);
      }, WAIT);

      await act(async () => {
        await latest?.resolveAdoption(false);
      });

      await actWaitFor(() => {
        expect(latest?.user?.username).toBe('alice');
      }, WAIT);
      expect(latest?.status.kind === 'ready' && latest.status.store.state.people.get('p1')).toBeUndefined();

      const reopenedAnonymous = await openStore();
      const decision = await reopenedAnonymous.getAdoptionDecision();
      reopenedAnonymous.close();
      expect(decision).toBe('declined');
    } finally {
      unmount(root, container);
    }
  });
});

describe('adoption when the relay skips operations (#2093)', () => {
  /** Answers the first `rounds` pushes as if the relay had skipped every op in them, storing none. */
  function skipPushes(rounds: number): void {
    let remaining = rounds;
    const previous = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      if (init?.method === 'POST' && typeof input === 'string' && input.includes('/api/ops') && remaining > 0) {
        remaining -= 1;
        const sent = (
          JSON.parse(typeof init.body === 'string' ? init.body : '{}') as { ops: { hlc: string }[] }
        ).ops.map((op) => op.hlc);
        return new Response(JSON.stringify({ seqs: [], skipped: sent }), { status: 200 });
      }
      return previous(input, init);
    };
  }

  async function adoptWithSkips(rounds: number): Promise<{ quarantined: number; relayOps: number }> {
    const anonymous = await openStore();
    await anonymous.mutate([{ entity: 'person', entityId: 'p1', field: 'displayName', value: 'Ada' }]);
    anonymous.close();
    const { container, root } = mount();
    try {
      await actWaitFor(() => {
        expect(latest?.status.kind).toBe('ready');
      }, WAIT);
      await act(async () => {
        await latest?.signIn('alice', 'correct-horse-battery');
      });
      await actWaitFor(() => {
        expect(latest?.adoption?.recordCount).toBe(1);
      }, WAIT);
      skipPushes(rounds);
      await act(async () => {
        await latest?.resolveAdoption(true);
      });
      await actWaitFor(() => {
        expect(latest?.user?.username).toBe('alice');
      }, WAIT);
      const store = latest?.status.kind === 'ready' ? latest.status.store : undefined;
      const cursor = await store?.getSyncCursor();
      const raw = new DatabaseSync(dbPath, { readOnly: true });
      const row = raw.prepare('SELECT COUNT(*) AS count FROM ops').get() as { count: number };
      raw.close();
      return { quarantined: cursor?.quarantined?.length ?? 0, relayOps: row.count };
    } finally {
      unmount(root, container);
    }
  }

  it('lands the records on the relay when a skip clears on the retry', async () => {
    const result = await adoptWithSkips(1);
    expect(result.relayOps).toBeGreaterThanOrEqual(1);
    expect(result.quarantined).toBe(0);
  });

  it('records a record the relay keeps refusing on the account, so it is reported rather than lost', async () => {
    const result = await adoptWithSkips(2);
    expect(result.quarantined).toBe(1);
  });
});

describe('adoption interrupted inside switchTo (#2093)', () => {
  it('records no decision, asks again, and converges with one copy of each record on the relay', async () => {
    const anonymous = await openStore();
    await anonymous.mutate([{ entity: 'person', entityId: 'p1', field: 'displayName', value: 'Ada' }]);
    anonymous.close();
    const { container, root } = mount();
    try {
      await actWaitFor(() => {
        expect(latest?.status.kind).toBe('ready');
      }, WAIT);
      await act(async () => {
        await latest?.signIn('alice', 'correct-horse-battery');
      });
      await actWaitFor(() => {
        expect(latest?.adoption?.recordCount).toBe(1);
      }, WAIT);

      // The push lands, then opening the account store fails: the switch is interrupted after the relay has the
      // records and before the account store does.
      const open = vi.spyOn(indexedDB, 'open').mockImplementationOnce(() => {
        throw new Error('interrupted');
      });
      await act(async () => {
        await expect(latest?.resolveAdoption(true)).rejects.toThrow('interrupted');
      });
      open.mockRestore();
      expect(latest?.user).toBeUndefined();

      const interrupted = await openStore();
      const decision = await interrupted.getAdoptionDecision();
      interrupted.close();
      expect(decision).toBeUndefined();

      // A second sign-in offers the same records again; accepting converges.
      await act(async () => {
        await latest?.signIn('alice', 'correct-horse-battery');
      });
      await actWaitFor(() => {
        expect(latest?.adoption?.recordCount).toBe(1);
      }, WAIT);
      await act(async () => {
        await latest?.resolveAdoption(true);
      });
      await actWaitFor(() => {
        expect(latest?.user?.username).toBe('alice');
      }, WAIT);
      expect(latest?.status.kind === 'ready' && latest.status.store.state.people.get('p1')?.displayName).toBe('Ada');

      const raw = new DatabaseSync(dbPath, { readOnly: true });
      const row = raw.prepare('SELECT COUNT(*) AS count FROM ops').get() as { count: number };
      raw.close();
      expect(row.count).toBe(1);
    } finally {
      unmount(root, container);
    }
  });
});

describe('the cross-account-bleed guard', () => {
  it('does not offer a second account the first account’s already-claimed data', async () => {
    const anonymous = await openStore();
    await anonymous.mutate([{ entity: 'person', entityId: 'p1', field: 'displayName', value: 'Ada' }]);
    anonymous.close();
    const bobId = await insertUser('bob', 'correct-horse-battery-2');

    const { container, root } = mount();
    try {
      await actWaitFor(() => {
        expect(latest?.status.kind).toBe('ready');
      }, WAIT);

      await act(async () => {
        await latest?.signIn('alice', 'correct-horse-battery');
      });
      await actWaitFor(() => {
        expect(latest?.adoption?.recordCount).toBe(1);
      }, WAIT);
      await act(async () => {
        await latest?.resolveAdoption(true);
      });
      await actWaitFor(() => {
        expect(latest?.user?.username).toBe('alice');
      }, WAIT);

      await act(async () => {
        await latest?.signOut();
      });
      await actWaitFor(() => {
        expect(latest?.user).toBeUndefined();
      }, WAIT);

      await act(async () => {
        await latest?.signIn('bob', 'correct-horse-battery-2');
      });

      // Already decided (claimed by alice) — bob is never prompted and never sees it.
      expect(latest?.adoption).toBeUndefined();
      await actWaitFor(() => {
        expect(latest?.user?.id).toBe(bobId);
      }, WAIT);
      expect(latest?.status.kind === 'ready' && latest.status.store.state.people.get('p1')).toBeUndefined();
    } finally {
      unmount(root, container);
    }
  });
});

describe('a rejected session during sync (#106, #314)', () => {
  it('closes the store rather than leaving it open and writable with no user signed in', async () => {
    const { container, root } = mount();
    try {
      await actWaitFor(() => {
        expect(latest?.status.kind).toBe('ready');
      }, WAIT);
      await act(async () => {
        await latest?.signIn('alice', 'correct-horse-battery');
      });
      await actWaitFor(() => {
        expect(latest?.user?.username).toBe('alice');
      }, WAIT);
      const accountStore = latest?.status.kind === 'ready' ? latest.status.store : undefined;
      expect(accountStore).toBeDefined();

      // A write lands in the still-open per-account store before the session dies.
      await act(async () => {
        await accountStore?.mutate([{ entity: 'person', entityId: 'p1', field: 'displayName', value: 'Ada' }]);
      });

      // The server no longer honours this device's session — every subsequent request the
      // engine makes comes back 401, as if the session had expired mid-sync.
      globalThis.fetch = () => Promise.resolve(new Response(null, { status: 401 }));

      await actWaitFor(() => {
        expect(latest?.user).toBeUndefined();
      }, WAIT);
      expect(latest?.engine).toBeUndefined();
      // The store itself is closed, not just orphaned from `user`/`engine` state (#314):
      // leaving it open and writable would mean every screen still reads and writes
      // alice's account with no one signed in — exactly the cross-account data-bleed
      // ADR 0002 calls out as this app's worst failure mode. `'opening'` is the same
      // "no writable store yet" state every screen already renders at boot.
      expect(latest?.status.kind).toBe('opening');

      // Signing back in as the same account reopens that same database (the write
      // persisted to disk before the session died) rather than an empty one.
      installFetch();
      await act(async () => {
        await latest?.signIn('alice', 'correct-horse-battery');
      });
      await actWaitFor(() => {
        expect(latest?.user?.username).toBe('alice');
      }, WAIT);
      expect(latest?.adoption).toBeUndefined();
      expect(latest?.status.kind === 'ready' && latest.status.store.state.people.get('p1')?.displayName).toBe('Ada');
    } finally {
      unmount(root, container);
    }
  });
});

describe('signing out while offline (#335)', () => {
  it('signs out locally even though the server cannot be told', async () => {
    const { container, root } = mount();
    try {
      await actWaitFor(() => {
        expect(latest?.status.kind).toBe('ready');
      }, WAIT);
      await act(async () => {
        await latest?.signIn('alice', 'correct-horse-battery');
      });
      await actWaitFor(() => {
        expect(latest?.user?.username).toBe('alice');
      }, WAIT);
      const accountStore = latest?.status.kind === 'ready' ? latest.status.store : undefined;
      await act(async () => {
        await accountStore?.mutate([{ entity: 'person', entityId: 'p1', field: 'displayName', value: 'Ada' }]);
      });

      // The network goes away between deciding to sign out and doing it. `logout()` throws,
      // and the old code aborted the whole flow on that — leaving the user signed in with
      // their account store open, which is the one outcome they cannot retry their way out of.
      globalThis.fetch = () => Promise.reject(new Error('network unreachable'));
      await act(async () => {
        await latest?.signOut();
      });

      await actWaitFor(() => {
        expect(latest?.user).toBeUndefined();
      }, WAIT);
      expect(latest?.engine).toBeUndefined();
      expect(localStorage.getItem(LAST_USER_KEY)).toBeNull();
      // The anonymous store is open, not the account's — the account's data is not on screen.
      expect(latest?.status.kind === 'ready' && latest.status.store.state.people.get('p1')).toBeUndefined();
    } finally {
      unmount(root, container);
    }
  });

  it('signs out locally when the server answers logout with a non-2xx (#1361)', async () => {
    const { container, root } = mount();
    try {
      await actWaitFor(() => {
        expect(latest?.status.kind).toBe('ready');
      }, WAIT);
      await act(async () => {
        await latest?.signIn('alice', 'correct-horse-battery');
      });
      await actWaitFor(() => {
        expect(latest?.user?.username).toBe('alice');
      }, WAIT);

      // The server is reachable but refuses or fails the sign-out (a proxy 502, a 500). `logout()`
      // rejects with AuthError, and the caller must treat that as "the server was not told".
      globalThis.fetch = () => Promise.resolve(new Response('{"error":"boom"}', { status: 502 }));
      await act(async () => {
        await latest?.signOut();
      });

      await actWaitFor(() => {
        expect(latest?.user).toBeUndefined();
      }, WAIT);
      expect(latest?.engine).toBeUndefined();
      expect(localStorage.getItem(LAST_USER_KEY)).toBeNull();
    } finally {
      unmount(root, container);
    }
  });
});

describe('offline at boot', () => {
  it('falls back to the cached last-known account instead of the anonymous store', async () => {
    const account = await openStore({ name: 'astraya-user-user-xyz' });
    await account.mutate([{ entity: 'person', entityId: 'p1', field: 'displayName', value: 'Cached' }]);
    account.close();
    localStorage.setItem(LAST_USER_KEY, 'user-xyz');
    globalThis.fetch = () => Promise.reject(new Error('network unreachable'));

    const { container, root } = mount();
    try {
      await actWaitFor(() => {
        expect(latest?.status.kind).toBe('ready');
      }, WAIT);
      expect(latest?.status.kind === 'ready' && latest.status.store.state.people.get('p1')?.displayName).toBe('Cached');
      expect(latest?.engine).toBeUndefined();
    } finally {
      unmount(root, container);
    }
  });

  it('falls back to the anonymous store when there is no cached account', async () => {
    globalThis.fetch = () => Promise.reject(new Error('network unreachable'));

    const { container, root } = mount();
    try {
      await actWaitFor(() => {
        expect(latest?.status.kind).toBe('ready');
      }, WAIT);
      expect(latest?.user).toBeUndefined();
      expect(latest?.engine).toBeUndefined();
    } finally {
      unmount(root, container);
    }
  });
});

describe('the OIDC callback path (#75)', () => {
  const CLIENT_ID = 'astraya-test-client';
  let fakeAuthentik: FakeAuthentik;

  // Rebuilds `app` with OIDC configured, on the same on-disk db the outer
  // `beforeEach` already ran `/api/setup` against — so 'alice' is a real local
  // account throughout, letting these tests also prove a JIT-provisioned OIDC
  // identity is a distinct account from it.
  beforeEach(async () => {
    await app.close();
    fakeAuthentik = await startFakeAuthentik(CLIENT_ID);
    process.env.ASTRAYA_OIDC_ISSUER = fakeAuthentik.baseUrl;
    process.env.ASTRAYA_OIDC_CLIENT_ID = CLIENT_ID;
    process.env.ASTRAYA_PUBLIC_URL = 'http://localhost:8080';
    app = await build({ dbPath });
    await app.listen({ port: 0, host: '127.0.0.1' });
    const address = app.server.address();
    if (address === null || typeof address === 'string') throw new Error('server did not bind to a port');
    baseUrl = `http://127.0.0.1:${String(address.port)}`;
    installFetch();
  });

  afterEach(async () => {
    await fakeAuthentik.close();
    delete process.env.ASTRAYA_OIDC_ISSUER;
    delete process.env.ASTRAYA_OIDC_CLIENT_ID;
    delete process.env.ASTRAYA_PUBLIC_URL;
  });

  /** Stashes the pending PKCE state `oidc-pkce.ts` expects, and navigates (without a real
   * page load — jsdom has no navigation) to the callback path with a matching `code`/`state`. */
  function arriveAtCallback(code: string, state: string, pendingState: string, nonce: string): void {
    sessionStorage.setItem(
      'astraya:oidcPending',
      JSON.stringify({ state: pendingState, codeVerifier: 'verifier-1', nonce }),
    );
    window.history.pushState(null, '', `${OIDC_CALLBACK_PATH}?code=${code}&state=${state}`);
  }

  it('drives switchTo the same way password sign-in does, including the adoption prompt', async () => {
    const anonymous = await openStore();
    await anonymous.mutate([{ entity: 'person', entityId: 'p1', field: 'displayName', value: 'Ada' }]);
    anonymous.close();

    const idToken = await fakeAuthentik.mintIdToken({
      sub: 'authentik-subject-1',
      nonce: 'nonce-1',
      preferred_username: 'carol',
    });
    fakeAuthentik.registerCode('code-1', { idToken });
    arriveAtCallback('code-1', 'state-1', 'state-1', 'nonce-1');

    const { container, root } = mount();
    try {
      await actWaitFor(() => {
        expect(latest?.adoption?.recordCount).toBe(1);
      }, WAIT);
      // Not switched yet — same as a password sign-in, the prompt is shown over the
      // still-anonymous data.
      expect(latest?.user).toBeUndefined();
      // The one-time code is out of the URL/history regardless of outcome, so a reload
      // can never resubmit it.
      expect(window.location.pathname).toBe('/');

      await act(async () => {
        await latest?.resolveAdoption(true);
      });

      await actWaitFor(() => {
        expect(latest?.user?.username).toBe('carol');
      }, WAIT);
      expect(latest?.status.kind === 'ready' && latest.status.store.state.people.get('p1')?.displayName).toBe('Ada');
    } finally {
      unmount(root, container);
    }
  });

  it('rejects a PKCE state mismatch client-side, with no network call and a normal signed-out boot', async () => {
    const idToken = await fakeAuthentik.mintIdToken({
      sub: 'authentik-subject-2',
      nonce: 'nonce-2',
      preferred_username: 'dave',
    });
    fakeAuthentik.registerCode('code-2', { idToken });
    // The `state` on the URL does not match what was stashed before the redirect —
    // e.g. a forged or stale callback URL.
    arriveAtCallback('code-2', 'attacker-state', 'real-state', 'nonce-2');

    const calls: string[] = [];
    const wrapped = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      calls.push(input instanceof Request ? input.url : String(input));
      return wrapped(input, init);
    };

    const { container, root } = mount();
    try {
      await actWaitFor(() => {
        expect(latest?.status.kind).toBe('ready');
      }, WAIT);
      expect(latest?.user).toBeUndefined();
      expect(latest?.adoption).toBeUndefined();
      expect(calls.some((url) => url.includes('/api/auth/oidc/callback'))).toBe(false);
      expect(window.location.pathname).toBe('/');
    } finally {
      unmount(root, container);
    }
  });

  it('boots normally on a corrupt pending entry rather than white-screening (#334)', async () => {
    // `sessionStorage` is shared with the whole origin and survives a reload, so this value
    // can be truncated or another build's. An unguarded `JSON.parse` of it rejected the mount
    // effect before any `setStatus`, leaving `{ kind: 'opening' }` — a permanently blank
    // screen — rather than a failed sign-in.
    for (const raw of ['{not json', 'null', '"a string"', '{}', '{"state":1,"codeVerifier":2,"nonce":3}', '[]']) {
      sessionStorage.setItem('astraya:oidcPending', raw);
      window.history.pushState(null, '', `${OIDC_CALLBACK_PATH}?code=code-3&state=state-3`);

      const { container, root } = mount();
      try {
        await actWaitFor(() => {
          expect(latest?.status.kind, raw).toBe('ready');
        }, WAIT);
        expect(latest?.user).toBeUndefined();
        // Consumed either way, so a reload can never resubmit the one-time code.
        expect(sessionStorage.getItem('astraya:oidcPending')).toBeNull();
        expect(window.location.pathname).toBe('/');
      } finally {
        unmount(root, container);
      }
    }
  });

  it('preserves a hash already set before the callback resolves, rather than dropping it (#372)', async () => {
    // Simulates `HomeRedirect`'s own mount effect having already turned an empty hash into
    // `#/people` in the same commit, before `SessionProvider`'s effect (which calls
    // `consumeOidcCallback`) runs — real ordering the two of them race in `App.tsx`, not
    // reproduced here since this file mounts `SessionProvider` alone. Overwriting the URL with
    // just the base path used to erase this silently (`history.replaceState` fires no
    // `hashchange`), leaving the app stuck on `HomeRedirect`'s screen until a manual reload.
    const idToken = await fakeAuthentik.mintIdToken({
      sub: 'authentik-subject-4',
      nonce: 'nonce-4',
      preferred_username: 'erin',
    });
    fakeAuthentik.registerCode('code-4', { idToken });
    arriveAtCallback('code-4', 'state-4', 'state-4', 'nonce-4');
    window.location.hash = '#/people';

    const { container, root } = mount();
    try {
      await actWaitFor(() => {
        expect(latest?.user?.username).toBe('erin');
      }, WAIT);
      expect(window.location.pathname).toBe('/');
      expect(window.location.hash).toBe('#/people');
    } finally {
      unmount(root, container);
    }
  });
});

describe('the account preferences across sign-in and sign-out (#1066)', () => {
  const ready = async (): Promise<void> => {
    await actWaitFor(() => {
      expect(latest?.status.kind).toBe('ready');
    }, WAIT);
  };
  const openStoreNow = () => (latest?.status.kind === 'ready' ? latest.status.store : undefined);

  it('keeps preferences out of adoption, and offers them to the account through the reconcile state', async () => {
    const { container, root } = mount();
    try {
      await ready();
      await act(async () => {
        await setAccountPreferences({ locale: 'nl' });
      });
      expect(openStoreNow()?.state.account.locale?.value).toBe('nl');

      await act(async () => {
        await latest?.signIn('alice', 'correct-horse-battery');
      });
      // The only local record is a preference, so there is nothing to adopt.
      expect(latest?.adoption).toBeUndefined();
      await actWaitFor(() => {
        expect(latest?.user?.username).toBe('alice');
      }, WAIT);
      const account = openStoreNow();
      expect(account?.dbName).toMatch(/^astraya-user-/);
      // Not copied into the account's log; held as a candidate until the account's first sync.
      expect(account?.state.account.locale).toBeUndefined();
      expect((await account?.getAccountReconcile())?.pending?.locale?.value).toBe('nl');
      // The screens follow the account store's own (empty) register, not the signed-out one.
      expect(getAccountPreferences().locale).toBe('en');
    } finally {
      unmount(root, container);
    }
  });

  it('on sign-out forgets the account’s cache and shows the signed-out store’s own values (decision Q2)', async () => {
    const { container, root } = mount();
    try {
      await ready();
      await act(async () => {
        await latest?.signIn('alice', 'correct-horse-battery');
      });
      await actWaitFor(() => {
        expect(latest?.user?.username).toBe('alice');
      }, WAIT);
      const accountDb = openStoreNow()?.dbName ?? '';
      await act(async () => {
        await setAccountPreferences({ locale: 'nl', defaultRulership: 'traditional' });
      });
      expect(localStorage.getItem(accountCacheKey(accountDb))).not.toBeNull();

      await act(async () => {
        await latest?.signOut();
      });
      await actWaitFor(() => {
        expect(openStoreNow()?.dbName).toBe('astraya');
      }, WAIT);
      expect(localStorage.getItem(accountCacheKey(accountDb))).toBeNull();
      expect(getAccountPreferences().locale).toBe('en');
      expect(getAccountPreferences().defaultRulership).toBe('modern');
      expect(openStoreNow()?.state.account).toEqual({});
    } finally {
      unmount(root, container);
    }
  });

  it('never lets one account’s preferences reach the next account on the same browser (test 6)', async () => {
    await insertUser('bob', 'correct-horse-battery-2');
    const { container, root } = mount();
    try {
      await ready();
      await act(async () => {
        await latest?.signIn('alice', 'correct-horse-battery');
      });
      await actWaitFor(() => {
        expect(latest?.user?.username).toBe('alice');
      }, WAIT);
      await act(async () => {
        await setAccountPreferences({ locale: 'nl', defaultRulership: 'both' });
      });
      await act(async () => {
        await latest?.signOut();
      });
      await actWaitFor(() => {
        expect(openStoreNow()?.dbName).toBe('astraya');
      }, WAIT);

      await act(async () => {
        await latest?.signIn('bob', 'correct-horse-battery-2');
      });
      await actWaitFor(() => {
        expect(latest?.user?.username).toBe('bob');
      }, WAIT);
      const bob = openStoreNow();
      expect(bob?.state.account).toEqual({});
      expect(await bob?.getAccountReconcile()).toEqual({});
      expect(localStorage.getItem(accountCacheKey(bob?.dbName ?? ''))).toBeNull();
      expect(getAccountPreferences().locale).toBe('en');
      expect(getAccountPreferences().defaultRulership).toBe('modern');
    } finally {
      unmount(root, container);
    }
  });
});
