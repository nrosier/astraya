// @vitest-environment jsdom
/**
 * #2191 — on the Draconic, Return, Transit, Overview, Consultation and Report screens the basis "Edit" link follows
 * the person-owned source as the natal chart does (#2120): the person's Extended settings drawer when the person
 * owns the value, Preferences > Astrology when the device defaults apply.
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

const { pageHeaderMessages } = await import('../src/ui/PageHeader.messages.js');
const { routeHref } = await import('../src/ui/route.js');
const { DraconicView } = await import('../src/ui/DraconicView.js');
const { ReturnView } = await import('../src/ui/ReturnView.js');
const { TransitView } = await import('../src/ui/TransitView.js');
const { Overview } = await import('../src/ui/Overview.js');
const { ConsultationView } = await import('../src/ui/ConsultationView.js');
const { ReportScreen } = await import('../src/ui/ReportScreen.js');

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

const personSettingsHref = routeHref({
  kind: 'chart',
  personId: 'p1',
  chartType: 'natal',
  view: 'wheel',
  drawer: 'extended-settings',
});

const screens: readonly (readonly [string, () => React.ReactNode])[] = [
  ['DraconicView', () => <DraconicView personId="p1" />],
  ['ReturnView (solar)', () => <ReturnView personId="p1" kind="solar-return" />],
  ['ReturnView (lunar)', () => <ReturnView personId="p1" kind="lunar-return" />],
  ['TransitView', () => <TransitView personId="p1" />],
  ['Overview', () => <Overview personId="p1" />],
  ['ConsultationView', () => <ConsultationView personId="p1" />],
  ['ReportScreen', () => <ReportScreen personId="p1" />],
];

describe.each(screens)('the %s basis Edit link (#2191)', (_name, render) => {
  it('links to the person settings when the person owns the settings', async () => {
    sources.source = 'person';
    sources.rulershipSource = 'device-default';
    const link = await editLink(render());
    expect(link.getAttribute('href')).toBe(personSettingsHref);
    expect(link.getAttribute('aria-label')).toBe(pageHeaderMessages.en.editBasisPersonLabel);
  });

  it('links to the person settings when only the rulers are the person\'s', async () => {
    sources.source = 'device-default';
    sources.rulershipSource = 'person';
    const link = await editLink(render());
    expect(link.getAttribute('href')).toBe(personSettingsHref);
  });

  it('links to Preferences > Astrology on device defaults', async () => {
    sources.source = 'device-default';
    sources.rulershipSource = 'device-default';
    const link = await editLink(render());
    expect(link.getAttribute('href')).toBe('#/preferences/astrology');
    expect(link.getAttribute('aria-label')).toBe(pageHeaderMessages.en.editBasisLabel);
  });
});
