// @vitest-environment jsdom
/**
 * #2112 — a screen that throws while rendering shows a localized recovery screen in the content area, the
 * rail stays usable, and opening another route recovers. The real App is mounted; only the lazy person-screens
 * chunk, the calculation engine and the store gate are stubbed (no network).
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { actWaitFor } from './act-wait-for.js';
import type * as SessionContext from '../src/ui/session-context.js';
import { boundAccountStore, resetAccountPreferencesForTests } from '../src/ui/account-preferences.js';
import { getLocale, setLocale } from '../src/ui/locale.js';
import { routeErrorBoundaryMessages } from '../src/ui/RouteErrorBoundary.messages.js';

vi.mock('../src/ui/EphemerisProviderContext.js', () => ({
  EphemerisProviderProvider: ({ children }: { children: React.ReactNode }) => children,
  useEphemerisProvider: () => ({ provider: undefined, error: undefined }),
}));

vi.mock('../src/ui/session-context.js', async (importOriginal) => ({
  ...(await importOriginal<typeof SessionContext>()),
  useStoreStatus: () => ({ kind: 'ready', store: undefined }),
}));

vi.mock('../src/ui/person-screens.js', () => ({
  TimingTimelineView: () => {
    throw new Error('boom');
  },
  ProfectionsView: ({ personId }: { personId: string }) => (
    <main data-testid="profections-stub">
      <h1>Profections</h1>
      {personId}
    </main>
  ),
}));

const PERSON = 'p-abcdefghijklmnop';
const { App } = await import('../src/ui/App.js');

async function mountFailing(): Promise<{ container: HTMLElement; cleanup: () => void }> {
  window.location.hash = `#/people/${PERSON}/timing/timeline`;
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(<App />);
  });
  await actWaitFor(
    () => {
      const texts = [...container.querySelectorAll('[role="alert"]')].map((a) => a.textContent ?? '');
      expect(texts.join(' | ')).toContain(routeErrorBoundaryMessages.en.explanation);
    },
    { timeout: 5000 },
  );
  return {
    container,
    cleanup: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

function expectRecoverySurface(container: HTMLElement, strings: typeof routeErrorBoundaryMessages.en): void {
  const main = container.querySelector('main.shell:not(.shell--loading)');
  expect(main?.querySelector('h1')?.textContent).toBe(strings.heading);
  const buttons = [...container.querySelectorAll('button')].filter((b) => b.textContent === strings.reload);
  expect(buttons).toHaveLength(1);
  expect(container.querySelector('a[href="#/people"].quiet')?.textContent).toBe(strings.toPeople);
  const header = container.querySelector('header.app-header');
  expect(header).not.toBeNull();
  expect(header?.querySelector('a[href^="#/"]')).not.toBeNull();
  expect(main?.contains(header)).toBe(false);
}

describe('route error boundary (#2112)', () => {
  afterEach(() => {
    resetAccountPreferencesForTests();
    vi.restoreAllMocks();
  });

  it('a screen that throws shows the recovery screen and keeps the rail', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { container, cleanup } = await mountFailing();
    try {
      expectRecoverySurface(container, routeErrorBoundaryMessages.en);
    } finally {
      cleanup();
    }
  });

  it('opening another route recovers', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { container, cleanup } = await mountFailing();
    try {
      act(() => {
        window.location.hash = `#/people/${PERSON}/timing/profections`;
      });
      await actWaitFor(
        () => {
          expect(container.querySelector('[data-testid="profections-stub"]')).not.toBeNull();
        },
        { timeout: 5000 },
      );
      const alerts = [...container.querySelectorAll('[role="alert"]')].filter((a) =>
        (a.textContent ?? '').includes(routeErrorBoundaryMessages.en.explanation),
      );
      expect(alerts).toHaveLength(0);
    } finally {
      cleanup();
    }
  });

  it('shows the Dutch recovery screen in nl', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    resetAccountPreferencesForTests();
    const { container, cleanup } = await mountFailing();
    try {
      // The real SessionProvider opens its store asynchronously and binding it replaces the page-only preferences
      // wholesale (account-preferences.ts, bindAccountPreferences), so a language set before the bind is discarded.
      // Wait for the bind, then set the language through the same path the app uses.
      await actWaitFor(
        () => {
          expect(boundAccountStore()).toBeDefined();
        },
        { timeout: 8000 },
      );
      act(() => {
        setLocale('nl');
      });
      await actWaitFor(
        () => {
          expect(getLocale()).toBe('nl');
          expect(container.querySelector('main.shell h1')?.textContent).toBe(routeErrorBoundaryMessages.nl.heading);
        },
        { timeout: 8000 },
      );
      expectRecoverySurface(container, routeErrorBoundaryMessages.nl);
    } finally {
      cleanup();
    }
  });
});
