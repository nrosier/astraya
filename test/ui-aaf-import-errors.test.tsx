// @vitest-environment jsdom
/**
 * AAF records that cannot be read are reported through the en/nl catalogue with their line number (#2114), on both
 * import surfaces: the birth record's file card and the Preferences restore. Real store and real AAF parsing; the file
 * is chosen through each card's own file input.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NOTE_MAX_CHARACTERS } from '../src/store/notes.js';
import { openStore, type Store } from '../src/store/store.js';
import { setLocale } from '../src/ui/locale.js';

vi.mock('../src/ui/EphemerisProviderContext.js', () => ({
  useEphemerisProvider: () => ({ provider: undefined, error: undefined }),
}));

const { PersonForm } = await import('../src/ui/PersonForm.js');
const { PreferencesView } = await import('../src/ui/PreferencesView.js');
const { StoreProvider } = await import('../src/ui/store-context.js');

const GOOD = '#A93:Ferber,Tobias,m,27.9.1970,11:04,Kandel/Pfalz,D\n#B93:*,49n05,8e11,1he,0\n';
const SHORT_HEADER = '#A93:Ferber,Tobias,m,27.9.1970,11:04\n#B93:*,49n05,8e11,1he,0\n';
const BAD_DATE = '#A93:X,Y,m,1970-09-27,11:04,P,D\n#B93:*,49n05,8e11,1he,0\n';
const LONG_NOTE = `${GOOD}#COM:${'x'.repeat(NOTE_MAX_CHARACTERS + 1)}\n`;
let counter = 0;
let store: Store;
let root: Root | undefined;
let container: HTMLElement | undefined;

beforeEach(async () => {
  counter += 1;
  store = await openStore({ name: `astraya-aaf-import-errors-2114-${String(counter)}` });
  await store.mutate([
    { entity: 'person', entityId: 'ada', field: 'displayName', value: 'Ada Lovelace' },
    { entity: 'person', entityId: 'ada', field: 'timeAccuracy', value: 'recorded' },
    {
      entity: 'person',
      entityId: 'ada',
      field: 'civil',
      value: { year: 1815, month: 12, day: 10, hour: 13, minute: 0, second: 0 },
    },
    { entity: 'person', entityId: 'ada', field: 'coordinates', value: { latitude: 51.5074, longitude: -0.1278 } },
  ]);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  container?.remove();
  window.location.hash = '';
  act(() => {
    setLocale('en');
  });
  vi.restoreAllMocks();
});

function render(node: 'person' | 'preferences'): void {
  window.location.hash = node === 'person' ? '#/people/ada/birth-record' : '#/preferences/data';
  act(() => {
    root?.render(
      <StoreProvider store={store}>
        {node === 'person' ? <PersonForm personId="ada" /> : <PreferencesView section="data" />}
      </StoreProvider>,
    );
  });
}

async function chooseFile(card: HTMLElement, text: string): Promise<void> {
  const input = card.querySelector<HTMLInputElement>('input[type="file"]');
  if (input === null) throw new Error('test fixture bug: no file input');
  const file = new File([text], 'records.aaf', { type: 'text/plain' });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });
  });
}

/** Opens the Import tab of the birth record's file card and passes the file through its input. */
async function importOnBirthRecord(text: string): Promise<string> {
  render('person');
  const card = container?.querySelector<HTMLElement>('.birth-record section.birth-record-card--files');
  if (card === undefined || card === null) throw new Error('test fixture bug: no files card');
  const importTab = [...card.querySelectorAll<HTMLButtonElement>('[role="tab"]')][1];
  if (importTab === undefined) throw new Error('test fixture bug: no Import tab');
  act(() => {
    importTab.click();
  });
  await chooseFile(card, text);
  return card.textContent;
}

describe('AAF import errors are localized with their line (#2114)', () => {
  it('a malformed header is reported in Dutch with its line', async () => {
    act(() => {
      setLocale('nl');
    });
    const text = await importOnBirthRecord(SHORT_HEADER);
    expect(text).toContain('Regel 1:');
    expect(text).toContain('velden; de specificatie vereist er 7');
    expect(text).not.toContain('line 1');
  });

  it('a malformed date is reported in Dutch', async () => {
    act(() => {
      setLocale('nl');
    });
    const text = await importOnBirthRecord(BAD_DATE);
    expect(text).toContain('Regel 1:');
    expect(text).toContain('is niet dag.maand.jaar');
  });

  it('an overlong note is reported in Dutch', async () => {
    act(() => {
      setLocale('nl');
    });
    const text = await importOnBirthRecord(LONG_NOTE);
    expect(text).toContain('notitielimiet');
  });

  it('the same file in English', async () => {
    const text = await importOnBirthRecord(SHORT_HEADER);
    expect(text).toContain('Line 1:');
    expect(text).toContain('the specification requires 7');
  });

  it('PreferencesView restore words it the same way', async () => {
    act(() => {
      setLocale('nl');
    });
    render('preferences');
    const card = container?.querySelector<HTMLElement>('section[aria-labelledby="preferences-card-import"]');
    if (card === undefined || card === null) throw new Error('test fixture bug: no import card');
    await chooseFile(card, `${GOOD}${SHORT_HEADER.replace('Ferber', 'Bad')}`);
    // The restore status sits outside the import card, so read the whole view.
    const text = container?.textContent ?? '';
    expect(text).toContain('Regel 3:');
    expect(text).toContain('velden; de specificatie vereist er 7');
    expect(text).not.toContain('line 3');
  });
});
