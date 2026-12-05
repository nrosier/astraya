// @vitest-environment jsdom
/**
 * A rejected ephemeris provider during the horary motion solve (#2243): the screen still shows the judgment toolkit with
 * the constant-speed estimate and an error note, not a blank section. Real Swiss Ephemeris for the chart itself; only
 * the solver's later position reads are made to reject.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getEngine } from './engine-harness.js';

const engine = await getEngine();
// Only the motion solve rejects (as a failing provider would); the chart cast and the constant-speed judgment are real.
vi.mock('../src/domain/horary-judgment.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  judgeHoraryWithMotion: () => Promise.reject(new Error('provider down')),
}));

vi.mock('../src/ui/EphemerisProviderContext.js', () => ({
  useEphemerisProvider: () => ({ provider: engine, error: undefined }),
}));

const { HoraryView } = await import('../src/ui/HoraryView.js');
const { horaryViewMessages } = await import('../src/ui/HoraryView.messages.js');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const t = horaryViewMessages.en;
let root: Root | undefined;
let container: HTMLElement | undefined;

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  container?.remove();
  root = undefined;
  container = undefined;
});

function setNativeValue(element: HTMLInputElement, value: string): void {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(element, value);
  element.dispatchEvent(new Event('input', { bubbles: true }));
}

function inputByLabel(label: string): HTMLInputElement {
  const found = [...(container?.querySelectorAll('label') ?? [])].find((l) => l.textContent.startsWith(label));
  const target = found?.control ?? found?.querySelector('input') ?? null;
  if (!(target instanceof HTMLInputElement)) throw new Error(`test fixture bug: no input labelled ${label}`);
  return target;
}

async function castChart(): Promise<void> {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(<HoraryView />);
    await Promise.resolve();
  });
  act(() => {
    setNativeValue(inputByLabel(t.dateLabel), '2024-03-08');
    setNativeValue(inputByLabel(t.timeLabel), '12:00');
    setNativeValue(inputByLabel(t.latitudeLabel), '51.5072');
    setNativeValue(inputByLabel(t.longitudeLabel), '-0.1276');
  });
  act(() => {
    [...document.querySelectorAll('button')].find((b) => b.textContent === t.castButton)?.click();
  });
  for (let attempt = 0; attempt < 100 && !document.body.textContent.includes(t.judgmentHeading); attempt += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
  }
}

describe('horary solver failure (#2243)', () => {
  it('shows the estimate and an error note when the provider rejects', async () => {
    await castChart();
    expect(document.body.textContent).toContain(t.judgmentHeading);
    expect(document.body.textContent).toContain(t.solverFailed);
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(t.solverFailed);
  });
});
