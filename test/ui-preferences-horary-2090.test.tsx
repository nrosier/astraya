// @vitest-environment jsdom
/**
 * Preferences carries saved horary judgments (#2090, task 2090-3): the export writes them by default, question text
 * only when the reader ticks the opt-in checkbox (off by default), the preview counts them, and a restore adds them in
 * the same single store.mutate batch as the people. Real store, real engine and the real export and restore code; only
 * the file download is stubbed and the in-app confirmation dialog is answered with its Restore now button.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildFullExport } from '../src/domain/full-export.js';
import {
  horaryJudgmentCreate,
  type HoraryJudgmentRecord,
  type SavedHoraryJudgment,
} from '../src/store/horary-judgments.js';
import { openStore, type Store } from '../src/store/store.js';
import { HORARY_PRACTITIONER_REASONS } from '../src/domain/horary-judgment.js';
import { DEFAULT_EXTENDED_SETTINGS } from '../src/chart/extended-settings.js';
import type { EphemerisProvider } from '../src/ephemeris/types.js';
import { preferencesViewMessages } from '../src/ui/PreferencesView.messages.js';
import { getEngine } from './engine-harness.js';

const hoisted = vi.hoisted(() => ({ provider: undefined as EphemerisProvider | undefined }));
const downloads = vi.hoisted(() => ({ texts: [] as string[] }));

vi.mock('../src/ui/EphemerisProviderContext.js', () => ({
  useEphemerisProvider: () => ({ provider: hoisted.provider, error: undefined }),
}));
vi.mock('../src/ui/download.js', () => ({
  downloadText: (_filename: string, text: string) => {
    downloads.texts.push(text);
  },
  downloadBlob: () => undefined,
}));

const { PreferencesView } = await import('../src/ui/PreferencesView.js');
const { StoreProvider } = await import('../src/ui/store-context.js');

beforeAll(async () => {
  hoisted.provider = await getEngine();
}, 60_000);

const ID_HERE = 'h-abcdefghijklmnop';
const ID_NEW = 'h-bcdefghijklmnopq';
const QUESTION = 'Will the ship return safely?';

const RECORD: HoraryJudgmentRecord = {
  version: 2,
  civil: { year: 2026, month: 11, day: 24, hour: 20, minute: 15, second: 0 },
  coordinates: { latitude: 52.3676, longitude: 4.9041 },
  witness: { offsetMinutes: 60, zone: 'Europe/Amsterdam', tzdbFingerprint: 'tzdb-2026a' },
  placeLabel: 'Amsterdam',
  houseSystem: 'R',
  rulershipScheme: 'traditional',
  summary: {
    querent: { house: 1, rulerKey: 'venus' },
    quesited: { house: 7, rulerKey: 'mars' },
    perfection: { kind: 'translation', thirdBodyKey: 'mercury', timeToPerfectDays: 12.5 },
    reception: { kind: 'oneWay', sameDignityType: false },
    receptionAidsPerfection: false,
    considerations: [{ key: 'moon-void-of-course', applies: true, softened: true }],
    radical: true,
  },
  practitionerInput: [{ key: 'rule-order', reason: HORARY_PRACTITIONER_REASONS['rule-order'] }],
};

let counter = 0;
let store: Store;
let root: Root | undefined;
let container: HTMLElement | undefined;

beforeEach(async () => {
  counter += 1;
  downloads.texts.length = 0;
  store = await openStore({ name: `astraya-preferences-horary-2090-${String(counter)}` });
  await store.mutate(horaryJudgmentCreate(ID_HERE, QUESTION, RECORD));
  window.location.hash = '#/preferences/data';
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root?.render(
      <StoreProvider store={store}>
        <PreferencesView section="data" />
      </StoreProvider>,
    );
  });
});

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  container?.remove();
  window.location.hash = '';
  vi.restoreAllMocks();
});

function card(id: string): HTMLElement {
  const found = container?.querySelector<HTMLElement>(`section[aria-labelledby="${id}"]`);
  if (found === undefined || found === null) throw new Error(`test fixture bug: no card ${id}`);
  return found;
}

function exportButton(): HTMLButtonElement {
  const found = [...card('preferences-card-export').querySelectorAll('button')].find(
    (button) => button.textContent === preferencesViewMessages.en.exportEverything,
  );
  if (found === undefined) throw new Error('test fixture bug: no export button');
  return found;
}

function questionCheckbox(): HTMLInputElement {
  const found = card('preferences-card-export').querySelector<HTMLInputElement>('input[type="checkbox"]');
  if (found === null) throw new Error('test fixture bug: no question checkbox');
  return found;
}

async function clickExport(): Promise<void> {
  await act(async () => {
    exportButton().click();
    // The download arrives after the async export is built; wait for it rather than a fixed timer (#2126).
    await vi.waitFor(() => {
      expect(downloads.texts.length).toBeGreaterThan(0);
    });
  });
}

/** A full export file carrying the judgments the store holds (and any extra ones), as the export writes it. */
async function exportFile(
  judgments: ReadonlyMap<string, SavedHoraryJudgment>,
  includeQuestions: boolean,
): Promise<string> {
  const archive = await buildFullExport({
    people: [],
    provider: await getEngine(),
    appVersion: '0.0.0-test',
    settings: DEFAULT_EXTENDED_SETTINGS,
    rulership: 'modern',
    symbolClass: 'astraya',
    now: new Date('2026-10-04T12:00:00.000Z'),
    horaryJudgments: judgments,
    includeHoraryQuestions: includeQuestions,
  });
  return `${JSON.stringify(archive, null, 2)}\n`;
}

async function chooseFile(text: string): Promise<void> {
  const input = card('preferences-card-import').querySelector<HTMLInputElement>('input[type="file"]');
  if (input === null) throw new Error('test fixture bug: no file input');
  const file = new File([text], 'export.json', { type: 'application/json' });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });
  });
}

describe('export: saved horary judgments (#2090)', () => {
  it('includes the judgments by default and leaves the question text out, showing the excluded count', async () => {
    await clickExport();
    expect(downloads.texts).toHaveLength(1);
    const parsed = JSON.parse(downloads.texts[0] ?? '') as {
      horary: { judgments: { id: string; question?: string }[]; questionsExcluded?: number };
    };
    expect(parsed.horary.judgments.map((judgment) => judgment.id)).toEqual([ID_HERE]);
    expect(parsed.horary.judgments[0]?.question).toBeUndefined();
    expect(parsed.horary.questionsExcluded).toBe(1);
    expect(downloads.texts[0]).not.toContain(QUESTION);
    expect(container?.textContent).toContain(preferencesViewMessages.en.horaryQuestionsExcluded(1));
  });

  it('includes the question text when the opt-in checkbox is ticked', async () => {
    expect(questionCheckbox().checked).toBe(false);
    act(() => {
      questionCheckbox().click();
    });
    expect(questionCheckbox().checked).toBe(true);
    await clickExport();
    const parsed = JSON.parse(downloads.texts[0] ?? '') as {
      horary: { judgments: { id: string; question?: string }[]; questionsExcluded?: number };
    };
    expect(parsed.horary.judgments[0]?.question).toBe(QUESTION);
    expect(parsed.horary.questionsExcluded).toBeUndefined();
  });
});

describe('restore: saved horary judgments (#2090)', () => {
  it('the preview shows the horary counts, and confirmRestore adds them in one store.mutate call', async () => {
    const text = await exportFile(
      new Map<string, SavedHoraryJudgment>([
        [
          ID_HERE,
          { status: 'ready', id: ID_HERE, question: QUESTION, record: RECORD, savedAt: '0000000000001-0000-node' },
        ],
        [
          ID_NEW,
          { status: 'ready', id: ID_NEW, question: 'Second?', record: RECORD, savedAt: '0000000000002-0000-node' },
        ],
      ]),
      false,
    );
    const mutate = vi.spyOn(store, 'mutate');
    await chooseFile(text);
    expect(container?.textContent).toContain(
      'Saved judgments: 1 new, 1 already here (not changed), 0 deleted here (not brought back), 0 skipped (version 1), 0 skipped (newer version), 0 skipped (changed reason).',
    );

    const apply = [...card('preferences-card-import').querySelectorAll('button')].find(
      (button) => button.textContent === preferencesViewMessages.en.restoreApply,
    );
    if (apply === undefined) throw new Error('test fixture bug: no apply button');
    act(() => {
      apply.click();
    });
    const restoreNow = [...document.querySelectorAll('dialog button')].find(
      (button) => button.textContent === preferencesViewMessages.en.restoreConfirmButton,
    );
    if (restoreNow === undefined) throw new Error('test fixture bug: no Restore now button');
    await act(async () => {
      (restoreNow as HTMLButtonElement).click();
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
    });
    expect(mutate).toHaveBeenCalledTimes(1);
    const [batch] = mutate.mock.calls[0] ?? [[]];
    expect(JSON.stringify(batch)).toContain(ID_NEW);
    expect(JSON.stringify(batch)).not.toContain(ID_HERE);
  });
});

describe('horary export and restore messages, en and nl (#2090)', () => {
  it('pluralises the excluded-question count in both locales', () => {
    const { en, nl } = preferencesViewMessages;
    expect(en.horaryQuestionsExcluded(1)).toContain('1 saved judgment was');
    expect(en.horaryQuestionsExcluded(2)).toContain('2 saved judgments were');
    expect(nl.horaryQuestionsExcluded(1)).toContain('1 opgeslagen oordeel is');
    expect(nl.horaryQuestionsExcluded(2)).toContain('2 opgeslagen oordelen zijn');
  });

  it('pluralises the restore confirmation in both locales', () => {
    const { en, nl } = preferencesViewMessages;
    expect(en.restoreHoraryConfirm(1)).toBe('This will add 1 saved judgment.');
    expect(en.restoreHoraryConfirm(3)).toBe('This will add 3 saved judgments.');
    expect(nl.restoreHoraryConfirm(1)).toBe('Dit voegt 1 opgeslagen oordeel toe.');
    expect(nl.restoreHoraryConfirm(3)).toBe('Dit voegt 3 opgeslagen oordelen toe.');
  });

  it('the unreadable-judgment note uses the singular and plural verb forms in Dutch', () => {
    const { nl } = preferencesViewMessages;
    expect(nl.horaryUnreadableLeftOut(1)).toContain('kon door');
    expect(nl.horaryUnreadableLeftOut(1)).toContain('is weggelaten');
    expect(nl.horaryUnreadableLeftOut(2)).toContain('konden door');
    expect(nl.horaryUnreadableLeftOut(2)).toContain('zijn weggelaten');
  });
});
