// @vitest-environment jsdom
/**
 * `ReportView`'s corpus error state (#2089): the retry button, and the re-run on a
 * window `online` event. `loadRuntimeCorpus` is replaced with a vi.fn() fake, which
 * is acceptable here because these are UI wiring tests; the real corpus client and
 * its fetch are covered by the corpus-client tests. Mounted with `createRoot` and
 * `act`, in the style of `ui-report-view.test.tsx`.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as CorpusClientModule from '../src/interpretation/corpus-client.js';
import { loadRuntimeCorpus } from '../src/interpretation/corpus-client.js';
import { ReportView } from '../src/ui/ReportView.js';
import { reportViewMessages } from '../src/ui/ReportView.messages.js';
import { setLocale } from '../src/ui/locale.js';
import { bodyByKey } from '../src/astrology/bodies.js';
import type { EssentialDignities } from '../src/astrology/dignities.js';
import type { ChartData } from '../src/domain/chart-compute.js';
import type { BodyId, BodyPosition, Degrees, HousePositions } from '../src/ephemeris/types.js';

process.env.LOG_LEVEL = 'silent';

vi.mock('../src/interpretation/corpus-client.js', async (importOriginal) => {
  const actual = await importOriginal<typeof CorpusClientModule>();
  return { ...actual, loadRuntimeCorpus: vi.fn() };
});

const loadMock = vi.mocked(loadRuntimeCorpus);

function bodyId(key: string): BodyId {
  const body = bodyByKey(key);
  if (body === undefined) throw new Error(`unknown body key "${key}" in test fixture`);
  return body.id;
}

function position(key: string, longitude: Degrees): BodyPosition {
  return {
    body: bodyId(key),
    longitude,
    latitude: 0,
    distance: 1,
    longitudeSpeed: 1,
    latitudeSpeed: 0,
    distanceSpeed: 0,
    retrograde: false,
  };
}

function norm360(degrees: Degrees): Degrees {
  const value = degrees % 360;
  return value < 0 ? value + 360 : value;
}

function equalHouses(ascendant: Degrees): HousePositions {
  const cusps: Degrees[] = [0];
  for (let house = 1; house <= 12; house++) cusps.push(norm360(ascendant + (house - 1) * 30));
  const midheaven = cusps[10];
  if (midheaven === undefined) throw new Error('unreachable: house 10 cusp always exists');
  return {
    cusps,
    ascendant,
    midheaven,
    armc: midheaven,
    vertex: 0,
    equatorialAscendant: ascendant,
    coAscendantKoch: ascendant,
    coAscendantMunkasey: ascendant,
    polarAscendant: ascendant,
    system: 'P',
  };
}

const NO_DIGNITY: EssentialDignities = { ruler: false, exalted: false, detriment: false, fall: false };

function makeChart(): ChartData {
  const positions: BodyPosition[] = [position('sun', 10), position('moon', 100), position('mercury', 40)];
  const dignities = new Map<BodyId, EssentialDignities>(positions.map((p) => [p.body, NO_DIGNITY]));
  return {
    positions,
    houses: equalHouses(0),
    aspects: [],
    dignities,
    sect: 'day',
    partOfFortune: 0,
    partOfSpirit: 0,
  };
}

/** Lets a rejected load settle inside act(), so the error state is committed before assertions. */
async function flush(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('ReportView corpus error state: retry (#2089)', () => {
  let roots: Root[] = [];
  let containers: HTMLElement[] = [];

  async function mount(): Promise<HTMLElement> {
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    roots.push(root);
    containers.push(container);
    act(() => {
      root.render(<ReportView chart={makeChart()} />);
    });
    await flush();
    return container;
  }

  function retryButton(container: HTMLElement): HTMLButtonElement | undefined {
    const label = reportViewMessages.en.retryLoad;
    return [...container.querySelectorAll('button')].find((button) => button.textContent === label);
  }

  beforeEach(() => {
    localStorage.clear();
    setLocale('en');
    roots = [];
    containers = [];
    // First load fails; any later load stays pending so the report body never renders.
    loadMock.mockReset();
    loadMock.mockRejectedValueOnce(new Error('offline fixture'));
    loadMock.mockImplementation(() => new Promise(() => undefined));
  });

  afterEach(() => {
    for (const root of roots) {
      act(() => {
        root.unmount();
      });
    }
    for (const container of containers) container.remove();
  });

  it('shows the retry button when the corpus load fails', async () => {
    const container = await mount();

    expect(container.querySelector('[data-kind="error"]')).not.toBeNull();
    expect(retryButton(container)).toBeDefined();
  });

  it('re-runs the corpus load when the retry button is clicked', async () => {
    const container = await mount();
    expect(loadMock).toHaveBeenCalledTimes(1);

    const button = retryButton(container);
    if (button === undefined) throw new Error('retry button not rendered');
    act(() => {
      button.click();
    });
    await flush();

    expect(loadMock).toHaveBeenCalledTimes(2);
    expect(loadMock).toHaveBeenLastCalledWith('en');
  });

  it('re-runs the corpus load when the window comes back online in the error state', async () => {
    await mount();
    expect(loadMock).toHaveBeenCalledTimes(1);

    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await flush();

    expect(loadMock).toHaveBeenCalledTimes(2);
  });

  it('has the retry label in both English and Dutch', () => {
    expect(reportViewMessages.en.retryLoad).toBeTruthy();
    expect(reportViewMessages.nl.retryLoad).toBeTruthy();
  });
});
