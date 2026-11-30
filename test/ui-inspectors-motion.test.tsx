// @vitest-environment jsdom
/**
 * The bi-wheel panel and the selection inspector name an aspect's motion (#2087): an exact aspect
 * reads Exact, an indeterminate one reads Indeterminate, and a saved result with only the old
 * boolean keeps its applying or separating word. The state is always text, never colour alone.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AspectRow } from '../src/domain/chart-tables.js';
import type { BiWheelFacts } from '../src/ui/bi-wheel-selection.js';
import { BiWheelSelectionPanel } from '../src/ui/BiWheelSelectionPanel.js';
import { SelectionInspector, type WheelIsolationFacts } from '../src/ui/SelectionInspector.js';
import { setLocale } from '../src/ui/locale.js';
import { resetWheelCorpusCache } from '../src/ui/wheel-corpus.js';
import type { ChartData } from '../src/domain/chart-compute.js';
import { biWheelSelectionPanelMessages } from '../src/ui/BiWheelSelectionPanel.messages.js';

const chart = {} as ChartData;

let mounted: { container: HTMLElement; root: Root } | undefined;

afterEach(() => {
  vi.unstubAllGlobals();
  if (mounted !== undefined) {
    act(() => {
      mounted?.root.unmount();
    });
    mounted.container.remove();
    mounted = undefined;
  }
  setLocale('en');
  resetWheelCorpusCache();
});

function aspect(overrides: Partial<AspectRow>): AspectRow {
  return {
    bodyAKey: 'venus',
    bodyAName: 'Venus',
    bodyBKey: 'mars',
    bodyBName: 'Mars',
    aspect: 'Sextile',
    aspectKey: 'sextile',
    angle: 60,
    separation: 60,
    orb: 0,
    applying: false,
    ...overrides,
  };
}

async function mountPanel(row: AspectRow, locale: 'en' | 'nl'): Promise<HTMLElement> {
  setLocale(locale);
  const facts: BiWheelFacts = {
    kind: 'aspect',
    row,
    a: { bodyKey: 'venus', ring: 0 },
    b: { bodyKey: 'mars', ring: 1 },
  };
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <BiWheelSelectionPanel
        facts={facts}
        ringLabels={['Natal', 'Transiting']}
        locale={locale}
        onClear={() => undefined}
      />,
    );
    await Promise.resolve();
  });
  mounted = { container, root };
  return container;
}

async function mountInspector(row: AspectRow): Promise<HTMLElement> {
  setLocale('en');
  const facts: WheelIsolationFacts = { heading: 'Sextile', relatedAspects: [row], aspectRow: row };
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <SelectionInspector
        facts={facts}
        selectionKey="aspect:1"
        data={chart}
        focusContext={undefined}
        locale="en"
        onClear={() => undefined}
        derivedChartNote={undefined}
        personId={undefined}
        presetNote={undefined}
      />,
    );
    await Promise.resolve();
  });
  mounted = { container, root };
  return container;
}

describe('bi-wheel panel motion words (#2087)', () => {
  it('shows Exact, not Applying or Separating, for an exact aspect', async () => {
    const container = await mountPanel(aspect({ motion: 'exact', applying: false, orb: 0 }), 'en');
    const text = container.textContent;
    expect(text).toContain('Exact');
    expect(text).not.toContain('applying');
    expect(text).not.toContain('separating');
  });

  it('shows Indeterminate for an indeterminate aspect', async () => {
    const container = await mountPanel(aspect({ motion: 'indeterminate', applying: false, orb: 1.2 }), 'en');
    expect(container.textContent).toContain('Indeterminate');
  });

  it('keeps the old applying word for a legacy boolean-only aspect', async () => {
    const container = await mountPanel(aspect({ applying: true, orb: 1.2 }), 'en');
    expect(container.textContent).toContain('applying');
    expect(container.textContent).not.toContain('Exact');
  });

  it('keeps the old separating word for a legacy boolean-only aspect', async () => {
    const container = await mountPanel(aspect({ applying: false, orb: 1.2 }), 'en');
    expect(container.textContent).toContain('separating');
    expect(container.textContent).not.toContain('Exact');
  });

  it('renders the nl words for exact and indeterminate', async () => {
    const exact = await mountPanel(aspect({ motion: 'exact', orb: 0 }), 'nl');
    expect(exact.textContent).toContain('Exact');
    expect(exact.textContent).not.toContain('toenemend');
    expect(exact.textContent).not.toContain('afnemend');
    act(() => {
      mounted?.root.unmount();
    });
    mounted?.container.remove();
    mounted = undefined;
    const indeterminate = await mountPanel(aspect({ motion: 'indeterminate', orb: 1.2 }), 'nl');
    expect(indeterminate.textContent).toContain('Onbepaald');
    expect(biWheelSelectionPanelMessages.nl.exact).toBe(biWheelSelectionPanelMessages.en.exact);
  });
});

describe('selection inspector motion words (#2087)', () => {
  it('shows Exact, not Applying or Separating, for an exact aspect', async () => {
    const container = await mountInspector(aspect({ motion: 'exact', applying: false, orb: 0 }));
    const text = container.textContent;
    expect(text).toContain('Exact');
    expect(text).not.toContain('Applying');
    expect(text).not.toContain('Separating');
  });

  it('shows Indeterminate for an indeterminate aspect', async () => {
    const container = await mountInspector(aspect({ motion: 'indeterminate', applying: false, orb: 1.2 }));
    expect(container.textContent).toContain('Indeterminate');
  });

  it('keeps the old Applying word for a legacy boolean-only aspect', async () => {
    const container = await mountInspector(aspect({ applying: true, orb: 1.2 }));
    expect(container.textContent).toContain('Applying');
    expect(container.textContent).not.toContain('Exact');
  });
});
