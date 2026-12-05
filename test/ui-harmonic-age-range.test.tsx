// @vitest-environment jsdom
/**
 * #2250 — an age date before the first supported ephemeris date gets its own catalogued message (en and nl) in the
 * same error slot as the other date refusals, and never reaches the engine. Runs against the real ephemeris engine.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { setLocale } from '../src/ui/locale.js';
import type { EphemerisProvider } from '../src/ephemeris/types.js';
import { getEngine } from './engine-harness.js';

let engine: EphemerisProvider;

beforeAll(async () => {
  engine = await getEngine();
}, 60_000);

vi.mock('../src/ui/EphemerisProviderContext.js', () => ({
  useEphemerisProvider: () => ({ provider: engine, error: undefined }),
}));

vi.mock('../src/ui/store-context.js', () => {
  const person = {
    id: 'p1',
    displayName: 'Test',
    timeAccuracy: 'exact',
    moment: {
      civil: { year: 1879, month: 3, day: 14, hour: 11, minute: 30, second: 0 },
      coordinates: { latitude: 48.4, longitude: 9.99 },
      offsetOverrideMinutes: 0,
    },
    placeLabel: 'Ulm',
    notes: '',
    missing: [],
    customPoints: [],
  };
  const state = { people: new Map([[person.id, person]]) };
  return {
    useStoreState: () => state,
    useStore: () => ({ mutate: () => Promise.resolve() }),
    useOptionalStore: () => undefined,
  };
});

const { HarmonicView } = await import('../src/ui/HarmonicView.js');

let mounted: { container: HTMLElement; root: Root } | undefined;

afterEach(() => {
  if (mounted !== undefined) {
    act(() => {
      mounted?.root.unmount();
    });
    mounted.container.remove();
    mounted = undefined;
  }
});

async function settle(container: HTMLElement): Promise<void> {
  for (let i = 0; i < 600; i++) {
    const regions = Array.from(container.querySelectorAll('div[aria-busy]')).map((el) => el.getAttribute('aria-busy'));
    if (regions.length > 0 && !regions.includes('true')) break;
    await act(async () => {
      await new Promise((done) => setTimeout(done, 50));
    });
  }
}

function setValue(element: HTMLInputElement | HTMLSelectElement, value: string, event: string): void {
  const proto = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(element, value);
  element.dispatchEvent(new Event(event, { bubbles: true }));
}

async function mountAge(value: string): Promise<HTMLElement> {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  mounted = { container, root };
  act(() => {
    root.render(<HarmonicView personId="p1" />);
  });
  await settle(container);
  const select = container.querySelector<HTMLSelectElement>('select option[value="age"]')?.closest('select');
  if (select === null || select === undefined) throw new Error('no Divisional chart select with an age option');
  act(() => {
    setValue(select, value, 'change');
  });
  await settle(container);
  return container;
}

/** A refused date renders no busy region, so `settle` would wait out its whole budget: give effects a few ticks instead. */
async function flush(): Promise<void> {
  for (let i = 0; i < 20; i++) {
    await act(async () => {
      await new Promise((done) => setTimeout(done, 50));
    });
  }
}

function typeDate(container: HTMLElement, value: string): void {
  const date = container.querySelector<HTMLInputElement>('input[type="date"]');
  if (date === null) throw new Error('no date input');
  act(() => {
    setValue(date, value, 'input');
  });
}

function errors(container: HTMLElement): string {
  return Array.from(container.querySelectorAll('[role="alert"], [data-kind="error"], .status-message'))
    .map((el) => el.textContent)
    .join(' | ');
}

afterEach(() => {
  act(() => {
    setLocale('en');
  });
  vi.restoreAllMocks();
});

describe('harmonic age date before the ephemeris range (#2250)', () => {
  it('shows the English range message and does not call the engine for that date', async () => {
    const container = await mountAge('age');
    const spy = vi.spyOn(engine, 'julianDayFromUtc');
    typeDate(container, '1799-12-31');
    await flush();
    expect(container.textContent).toContain(
      'Choose a date on or after 1800-01-03, the earliest date the ephemeris covers.',
    );
    expect(container.textContent).not.toContain('outside the shipped ephemeris range');
    expect(spy).not.toHaveBeenCalled();
    expect(container.querySelector('[data-testid="harmonic-age-readout"]')).toBeNull();
  });

  it('shows the Dutch range message for the same date', async () => {
    setLocale('nl');
    const container = await mountAge('age');
    typeDate(container, '1799-12-31');
    await flush();
    expect(container.textContent).toContain(
      'Kies een datum op of na 1800-01-03, de vroegste datum die de efemeriden dekken.',
    );
    expect(errors(container)).not.toContain('Choose a date');
  });

  it('still shows the before-birth message for an in-range date before birth', async () => {
    const container = await mountAge('age');
    typeDate(container, '1850-01-01');
    await flush();
    expect(container.textContent).toContain('on or after birth');
    expect(container.textContent).not.toContain('the earliest date the ephemeris covers');
  });
});
