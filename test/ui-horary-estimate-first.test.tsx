// @vitest-environment jsdom
/**
 * The horary screen shows the constant-speed estimate, labelled estimated, while the motion solve is still pending
 * (#2246), and replaces it with the solved judgment when the solve ends. Real Swiss Ephemeris for the chart and the
 * estimate; only the solve is held open by the test.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getEngine } from './engine-harness.js';

const engine = await getEngine();
const pending = vi.hoisted(() => ({ release: undefined as ((value: unknown) => void) | undefined }));
vi.mock('../src/domain/horary-judgment.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  judgeHoraryWithMotion: () =>
    new Promise((resolve) => {
      pending.release = resolve;
    }),
}));

vi.mock('../src/ui/EphemerisProviderContext.js', () => ({
  useEphemerisProvider: () => ({ provider: engine, error: undefined }),
}));

const { HoraryView } = await import('../src/ui/HoraryView.js');
const { horaryViewMessages } = await import('../src/ui/HoraryView.messages.js');
const { judgeHorary } = await import('../src/domain/horary-judgment.js');
const { computeHoraryChart } = await import('../src/domain/horary.js');
const { formatFixed } = await import('../src/ui/format.js');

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
  pending.release = undefined;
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

async function castChart(date: string, time: string): Promise<void> {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(<HoraryView />);
    await Promise.resolve();
  });
  act(() => {
    setNativeValue(inputByLabel(t.dateLabel), date);
    setNativeValue(inputByLabel(t.timeLabel), time);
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

describe('horary estimate first (#2246)', () => {
  it('shows the estimated label before the solve completes', async () => {
    // Pick a moment whose constant-speed judgment carries the estimated label, so the pin is not vacuous.
    let found: { date: string; time: string } | undefined;
    let estimateDays = 0;
    for (let day = 1; day <= 28 && found === undefined; day += 1) {
      const chart = await computeHoraryChart(
        {
          civil: { year: 2024, month: 3, day, hour: 12, minute: 0, second: 0 },
          coordinates: { latitude: 51.5072, longitude: -0.1276 },
          zoneOverride: 'Europe/London',
        },
        engine,
      );
      const estimate = judgeHorary(chart.data, 7, { isVoidOfCourse: chart.voidOfCourse.isVoid });
      if (estimate.perfection.timeToPerfectDays !== undefined) {
        estimateDays = estimate.perfection.timeToPerfectDays;
        found = { date: `2024-03-${String(day).padStart(2, '0')}`, time: '12:00' };
      }
    }
    expect(found).toBeDefined();
    if (found === undefined) return;

    await castChart(found.date, found.time);
    // The solve is still pending: the estimate is already on the screen, labelled estimated.
    expect(pending.release).toBeDefined();
    expect(document.body.textContent).toContain(t.judgmentHeading);
    const estimatedTiming = t.timing(formatFixed(estimateDays, 1));
    expect(document.body.textContent).toContain(estimatedTiming);
    expect(document.body.textContent).not.toContain(t.timingSolved(formatFixed(estimateDays, 1)));
  });
});
