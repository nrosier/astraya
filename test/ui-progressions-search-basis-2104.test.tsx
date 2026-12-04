// @vitest-environment jsdom
/**
 * #2104: opened from a Chart query hit (`&basis=search`), the Progressions view computes the secondary progression on
 * the person's own settings (here the Whole Sign houses) and says so; otherwise it keeps the zodiac-only basis and states
 * how that differs from a Chart query. The real engine runs; computeSecondaryProgression records the options it is given.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type * as SecondaryProgressionModule from '../src/domain/secondary-progression.js';
import { DEFAULT_EXTENDED_SETTINGS, type ExtendedSettings } from '../src/chart/extended-settings.js';
import { progressionsViewMessages } from '../src/ui/ProgressionsView.messages.js';
import { setLocale } from '../src/ui/locale.js';
import { getEngine } from './engine-harness.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const engine = vi.hoisted(() => ({ provider: undefined as unknown }));
const stored = vi.hoisted(() => ({ person: undefined as unknown }));
const calls = vi.hoisted(() => ({ options: [] as unknown[] }));

vi.mock('../src/ui/EphemerisProviderContext.js', () => ({
  useEphemerisProvider: () => ({ provider: engine.provider, error: undefined }),
}));

vi.mock('../src/ui/store-context.js', () => ({
  useStoreState: () => ({ deleted: { people: new Map() }, people: new Map([['p1', stored.person]]) }),
  useStore: () => ({}),
  useOptionalStore: () => undefined,
}));

vi.mock('../src/domain/secondary-progression.js', async (importOriginal) => {
  const original = await importOriginal<typeof SecondaryProgressionModule>();
  return {
    ...original,
    computeSecondaryProgression: (...args: Parameters<typeof original.computeSecondaryProgression>) => {
      calls.options.push(args[3]);
      return original.computeSecondaryProgression(...args);
    },
  };
});

const MOMENT = {
  civil: { year: 1990, month: 6, day: 15, hour: 14, minute: 30, second: 0 },
  coordinates: { latitude: 38.7478, longitude: -85.0672 },
  offsetOverrideMinutes: -300,
};

let mounted: { container: HTMLElement; root: Root } | undefined;

beforeAll(async () => {
  engine.provider = await getEngine();
}, 60_000);

afterEach(() => {
  if (mounted !== undefined) {
    const { root, container } = mounted;
    act(() => {
      root.unmount();
    });
    container.remove();
    mounted = undefined;
  }
  calls.options.length = 0;
});

async function renderWith(settings: ExtendedSettings, query = ''): Promise<HTMLElement> {
  setLocale('en');
  window.history.replaceState(null, '', `#/people/p1/timing/progressions?date=2026-11-10${query}`);
  stored.person = {
    id: 'p1',
    displayName: 'Test',
    timeAccuracy: 'exact',
    moment: MOMENT,
    calculationSettings: settings,
  };
  const { ProgressionsView } = await import('../src/ui/ProgressionsView.js');
  const container = document.createElement('div');
  document.body.append(container);
  mounted = { container, root: createRoot(container) };
  await act(async () => {
    mounted?.root.render(<ProgressionsView personId="p1" />);
    await Promise.resolve();
  });
  await vi.waitFor(
    () => {
      expect(container.textContent).toContain('MC method:');
    },
    { timeout: 60_000, interval: 200 },
  );
  return container;
}

const WHOLE_SIGN: ExtendedSettings = { ...DEFAULT_EXTENDED_SETTINGS, houseSystem: 'W' };

describe('the Progressions basis notice and search-basis handoff (#2104)', () => {
  const t = progressionsViewMessages.en;

  it('computes on the person settings and shows the search notice with basis=search', async () => {
    const container = await renderWith(WHOLE_SIGN, '&basis=search');
    expect(calls.options[0]).toMatchObject({ mcMethod: 'naibod', houseSystem: 'W' });
    expect(container.textContent).toContain(t.searchBasisNotice('Test'));
    expect(container.textContent).not.toContain(t.basisDifferenceNotice('Test'));
  }, 120_000);

  it('keeps the zodiac-only basis and shows the difference notice without it', async () => {
    const container = await renderWith(WHOLE_SIGN);
    expect(calls.options[0]).not.toHaveProperty('houseSystem');
    expect(container.textContent).toContain(t.basisDifferenceNotice('Test'));
    expect(container.textContent).not.toContain(t.searchBasisNotice('Test'));
  }, 120_000);
});
