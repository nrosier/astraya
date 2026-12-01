// @vitest-environment jsdom
/**
 * #2120 — on the natal chart the basis "Edit" link opens the person's Extended settings drawer when the person owns
 * the value (their own settings or rulers), and keeps Preferences > Astrology when the chart uses device defaults.
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

const sources = vi.hoisted(() => ({
  source: 'person' as 'person' | 'device-default' | 'application-default',
  rulershipSource: 'device-default' as 'person' | 'device-default' | 'application-default',
}));

vi.mock('../src/ui/EphemerisProviderContext.js', () => {
  const provider = {
    julianDayFromUtc: () => new Promise<number>(() => undefined),
    houseSystemName: (code: string) => Promise.resolve(code),
    ayanamsaName: (id: number) => Promise.resolve(String(id)),
  };
  return { useEphemerisProvider: () => ({ provider, error: undefined }) };
});

vi.mock('../src/ui/store-context.js', () => {
  const state = {
    deleted: { people: new Map() },
    consultationNotes: new Map(),
    savedQueries: new Map(),
    chartSearches: new Map(),
    people: new Map([
      [
        'p1',
        {
          id: 'p1',
          displayName: 'Test',
          placeLabel: '',
          notes: '',
          missing: [],
          timeAccuracy: 'exact',
          moment: {
            civil: { year: 1970, month: 1, day: 1, hour: 0, minute: 0, second: 0 },
            coordinates: { latitude: 41.1833, longitude: -84.7333 },
            zoneOverride: 'America/New_York',
          },
        },
      ],
    ]),
  };
  return { useStoreState: () => state, useStore: () => ({ writable: true }), useOptionalStore: () => undefined };
});

vi.mock('../src/ui/person-calculation-settings.js', async () => {
  const { DEFAULT_EXTENDED_SETTINGS } = await import('../src/chart/extended-settings.js');
  const { DEFAULT_RULERSHIP_CHOICE } = await import('../src/astrology/rulership.js');
  return {
    usePersonCalculationSettings: () => ({
      settings: DEFAULT_EXTENDED_SETTINGS,
      rulership: DEFAULT_RULERSHIP_CHOICE,
      unreadable: false,
      source: sources.source,
      rulershipSource: sources.rulershipSource,
      setSettings: () => Promise.resolve(),
    }),
  };
});

const { ChartView } = await import('../src/ui/ChartView.js');
const { pageHeaderMessages } = await import('../src/ui/PageHeader.messages.js');
const { routeHref } = await import('../src/ui/route.js');

async function editLink(node: React.ReactNode): Promise<HTMLAnchorElement> {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(node);
    await Promise.resolve();
  });
  const link = container.querySelector<HTMLAnchorElement>('.page-header-basis-edit');
  if (link === null) throw new Error('no basis Edit link rendered');
  // Read what is needed before unmounting; the element stays valid as a detached node.
  act(() => {
    root.unmount();
  });
  container.remove();
  return link;
}

afterEach(() => {
  sources.source = 'person';
  sources.rulershipSource = 'device-default';
});

describe('the natal chart basis Edit link (#2120)', () => {
  it('natal with person settings links to the person settings', async () => {
    sources.source = 'person';
    const link = await editLink(<ChartView personId="p1" />);
    expect(link.getAttribute('href')).toBe(
      routeHref({ kind: 'chart', personId: 'p1', chartType: 'natal', view: 'wheel', drawer: 'extended-settings' }),
    );
    expect(link.getAttribute('aria-label')).toBe(pageHeaderMessages.en.editBasisPersonLabel);
  });

  it('natal on device defaults links to Preferences > Astrology', async () => {
    sources.source = 'device-default';
    sources.rulershipSource = 'device-default';
    const link = await editLink(<ChartView personId="p1" />);
    expect(link.getAttribute('href')).toBe('#/preferences/astrology');
    expect(link.getAttribute('aria-label')).toBe(pageHeaderMessages.en.editBasisLabel);
  });

  it('compare view keeps the comparison in the link', async () => {
    sources.source = 'person';
    const link = await editLink(<ChartView personId="p1" compareType="draconic" />);
    const href = link.getAttribute('href') ?? '';
    expect(href).toContain('compare=draconic');
    expect(href).toContain('drawer=extended-settings');
  });
});
