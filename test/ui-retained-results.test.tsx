// @vitest-environment jsdom
/**
 * #2111 — Forecast, Timeline, Profections and Primary Directions keep the last result on screen, marked as updating,
 * while a date or setting change recalculates; a different person always starts from a fresh loading state, and a late
 * result from the earlier person is never shown. Runs against the real ephemeris engine (no mocks of the calculation);
 * a React Profiler records the DOM after every commit, so a frame that drops the result for even one commit fails.
 */
import { act, Profiler } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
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
  const place = { latitude: 41.1833, longitude: -84.7333 };
  const base = {
    displayName: 'Test',
    timeAccuracy: 'exact',
    placeLabel: 'Fort Wayne, IN',
    notes: '',
    missing: [],
    customPoints: [],
  };
  const p1 = {
    ...base,
    id: 'p1',
    moment: {
      civil: { year: 1970, month: 1, day: 1, hour: 0, minute: 0, second: 0 },
      coordinates: place,
      offsetOverrideMinutes: 0,
    },
  };
  const p2 = {
    ...base,
    id: 'p2',
    displayName: 'Partner',
    moment: {
      civil: { year: 1980, month: 6, day: 15, hour: 12, minute: 0, second: 0 },
      coordinates: place,
      offsetOverrideMinutes: 0,
    },
  };
  const state = {
    people: new Map([
      [p1.id, p1],
      [p2.id, p2],
    ]),
    birthNotes: new Map(),
    consultationNotes: new Map(),
  };
  return {
    useStoreState: () => state,
    useStore: () => ({ mutate: () => Promise.resolve() }),
    useOptionalStore: () => undefined,
  };
});

const { ProfectionsView } = await import('../src/ui/ProfectionsView.js');
const { PeriodicTransitView } = await import('../src/ui/PeriodicTransitView.js');
const { TimingTimelineView } = await import('../src/ui/TimingTimelineView.js');
const { PrimaryDirectionsView } = await import('../src/ui/PrimaryDirectionsView.js');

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

interface Frame {
  /** The result content on screen in this commit; empty when there is none. */
  readonly result: string;
  readonly busy: boolean;
  readonly updating: boolean;
  readonly loading: boolean;
  readonly error: boolean;
}

interface Subject {
  readonly name: string;
  readonly View: (props: { personId: string }) => React.JSX.Element;
  /** The result content, as text: table rows, or the cards for the timeline. */
  readonly resultOf: (container: HTMLElement) => string;
}

const text = (container: HTMLElement, selector: string): string =>
  Array.from(container.querySelectorAll(selector))
    .map((el) => el.textContent)
    .join('|');

const subjects: readonly Subject[] = [
  { name: 'ProfectionsView', View: ProfectionsView, resultOf: (c) => text(c, 'tbody tr') },
  { name: 'PeriodicTransitView', View: PeriodicTransitView, resultOf: (c) => text(c, 'tbody tr') },
  { name: 'TimingTimelineView', View: TimingTimelineView, resultOf: (c) => text(c, '.timing-card') },
  { name: 'PrimaryDirectionsView', View: PrimaryDirectionsView, resultOf: (c) => text(c, 'tbody tr') },
];

const isBusy = (container: HTMLElement): boolean => container.querySelector('div[aria-busy="true"]') !== null;

/** Mounts a view for `personId`, recording a frame for every commit once `recording.on` is set. */
function mountRecorded(subject: Subject, personId: string, recording: { on: boolean }, frames: Frame[]) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  mounted = { container, root };
  const onRender = (): void => {
    if (!recording.on) return;
    frames.push({
      result: subject.resultOf(container),
      busy: isBusy(container),
      updating: container.querySelector('[data-kind="updating"]') !== null,
      loading: container.querySelector('[data-kind="loading"]') !== null,
      error: container.querySelector('[data-kind="error"]') !== null,
    });
  };
  const render = (id: string): void => {
    root.render(
      <Profiler id="retained" onRender={onRender}>
        <subject.View personId={id} />
      </Profiler>,
    );
  };
  act(() => {
    render(personId);
  });
  return { container, render, root };
}

/** Waits until nothing is busy and a result is on screen (for Primary Directions also its wheel), or gives up after about 60 s. */
async function untilSettled(subject: Subject, container: HTMLElement): Promise<void> {
  for (let i = 0; i < 1200; i++) {
    await act(async () => {
      await new Promise((done) => setTimeout(done, 50));
    });
    const wheelReady = subject.name !== 'PrimaryDirectionsView' || container.querySelector('.chart-wheel') !== null;
    if (!isBusy(container) && subject.resultOf(container) !== '' && wheelReady) return;
  }
}

/** Sets an input's value the way typing does, so React's change handler sees it. */
function typeInto(element: HTMLInputElement | null, value: string): void {
  if (element === null) throw new Error('test fixture bug: missing input');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(element, value);
  element.dispatchEvent(new Event('input', { bubbles: true }));
}

const NEW_DATE = '2031-03-09';

describe('a recalculation keeps the earlier result (#2111)', () => {
  for (const subject of subjects) {
    describe(subject.name, () => {
      it('keeps the result while a new date calculates', async () => {
        const recording = { on: false };
        const frames: Frame[] = [];
        const { container } = mountRecorded(subject, 'p1', recording, frames);
        await untilSettled(subject, container);
        const before = subject.resultOf(container);
        expect(before).not.toBe('');

        recording.on = true;
        act(() => {
          typeInto(container.querySelector<HTMLInputElement>('input[type="date"]'), NEW_DATE);
        });
        await untilSettled(subject, container);
        recording.on = false;

        expect(frames.length).toBeGreaterThan(0);
        for (const frame of frames) expect(frame.result).not.toBe('');
        expect(frames.some((frame) => frame.busy && frame.updating)).toBe(true);
        expect(container.querySelector('[data-kind="updating"]')).toBeNull();
        expect(container.querySelector('[data-kind="error"]')).toBeNull();
        expect(subject.resultOf(container)).not.toBe('');
      }, 120_000);

      it('a person switch starts fresh', async () => {
        const recording = { on: false };
        const frames: Frame[] = [];
        const { container, render } = mountRecorded(subject, 'p1', recording, frames);
        await untilSettled(subject, container);
        expect(subject.resultOf(container)).not.toBe('');

        // No `key`: the view itself must not show the earlier person's result.
        recording.on = true;
        act(() => {
          render('p2');
        });
        recording.on = false;

        const first = frames[0];
        expect(first).toBeDefined();
        expect(first?.loading).toBe(true);
        expect(first?.result).toBe('');
        await untilSettled(subject, container);
      }, 120_000);

      it('a late result never crosses person scope', async () => {
        const recording = { on: false };
        const frames: Frame[] = [];
        const { container, render } = mountRecorded(subject, 'p1', recording, frames);
        // Switch before p1 settles, inside one act.
        act(() => {
          render('p2');
        });
        await untilSettled(subject, container);
        const settled = subject.resultOf(container);
        expect(settled).not.toBe('');
        expect(container.querySelector('[data-kind="error"]')).toBeNull();
        act(() => {
          mounted?.root.unmount();
        });
        container.remove();
        mounted = undefined;

        const fresh = mountRecorded(subject, 'p2', recording, frames);
        await untilSettled(subject, fresh.container);
        expect(settled).toBe(subject.resultOf(fresh.container));
      }, 180_000);
    });
  }

  it('PrimaryDirectionsView keeps the tables when the time key changes', async () => {
    const subject = subjects[3];
    if (subject === undefined) throw new Error('test fixture bug: no primary directions subject');
    const recording = { on: false };
    const frames: Frame[] = [];
    const { container } = mountRecorded(subject, 'p1', recording, frames);
    await untilSettled(subject, container);
    const before = subject.resultOf(container);
    expect(before).not.toBe('');

    // The time key is the radio group named for it; Ptolemy is its second option.
    const ptolemy = container.querySelectorAll<HTMLInputElement>('.timing-key-choice input[type="radio"]')[1];
    if (ptolemy === undefined) throw new Error('test fixture bug: no Ptolemy radio');
    recording.on = true;
    act(() => {
      ptolemy.click();
    });
    await untilSettled(subject, container);
    recording.on = false;

    expect(frames.length).toBeGreaterThan(0);
    for (const frame of frames) expect(frame.result).not.toBe('');
    expect(frames.some((frame) => frame.busy && frame.updating)).toBe(true);
    expect(subject.resultOf(container)).not.toBe(before);
  }, 120_000);
});
