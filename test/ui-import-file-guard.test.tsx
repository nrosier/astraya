// @vitest-environment jsdom
/**
 * Import file guard (#2113): only the file chosen last can be previewed or confirmed, whatever order the reads
 * finish in, and a file over the shared size limit is refused before it is read. Real store and real AAF parsing;
 * the reads are controlled promises, and files are chosen through the real file inputs.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openStore, type Store } from '../src/store/store.js';
import { IMPORT_FILE_MAX_BYTES, importFileTooLargeText } from '../src/ui/import-file-limit.js';
import { importFileLimitMessages } from '../src/ui/import-file-limit.messages.js';
import { personFileActionsMessages } from '../src/ui/PersonFileActions.messages.js';
import { preferencesViewMessages } from '../src/ui/PreferencesView.messages.js';
import { actWaitFor } from './act-wait-for.js';

vi.mock('../src/ui/EphemerisProviderContext.js', () => ({
  useEphemerisProvider: () => ({ provider: undefined, error: undefined }),
}));

const { PersonForm } = await import('../src/ui/PersonForm.js');
const { PreferencesView } = await import('../src/ui/PreferencesView.js');
const { StoreProvider } = await import('../src/ui/store-context.js');

const tFiles = personFileActionsMessages.en;
const tPrefs = preferencesViewMessages.en;
const AAF_FERBER = '#A93:Ferber,Tobias,m,27.9.1970,11:04,Kandel/Pfalz,D\n#B93:*,49n05,8e11,1he,0\n#ZNAM:CET\n';
const AAF_NIEHENKE = '#A93:Niehenke,Peter,m,9.5.1949,22h30,Hamm,D\n#B93:*,51n41,7e49,1he,0\n';
let counter = 0;
let store: Store;
let root: Root | undefined;
let container: HTMLElement | undefined;

interface Deferred {
  readonly promise: Promise<string>;
  readonly resolve: (text: string) => void;
  readonly reject: (error: Error) => void;
}

function deferred(): Deferred {
  let resolve: (text: string) => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  const promise = new Promise<string>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** A file whose read is under the test's control. */
function controlledFile(name: string, read: Deferred): File {
  const file = new File([''], name);
  Object.defineProperty(file, 'text', { value: () => read.promise });
  return file;
}

function oversizeFile(): { readonly file: File; readonly text: ReturnType<typeof vi.fn> } {
  const file = new File([''], 'huge.aaf');
  const text = vi.fn(() => Promise.resolve(''));
  Object.defineProperty(file, 'text', { value: text });
  Object.defineProperty(file, 'size', { value: IMPORT_FILE_MAX_BYTES + 1 });
  return { file, text };
}

function choose(input: HTMLInputElement, file: File): void {
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  act(() => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

/** Lets pending promise callbacks run inside act. */
async function settle(): Promise<void> {
  await act(async () => {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });
  });
}

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  container?.remove();
  window.location.hash = '';
  vi.restoreAllMocks();
});

describe('birth record import (#2113)', () => {
  beforeEach(async () => {
    counter += 1;
    store = await openStore({ name: `astraya-import-file-guard-person-${String(counter)}` });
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
    window.location.hash = '#/people/ada/birth-record';
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    act(() => {
      root?.render(
        <StoreProvider store={store}>
          <PersonForm personId="ada" />
        </StoreProvider>,
      );
    });
  });

  function card(): HTMLElement {
    const found = container?.querySelector<HTMLElement>('.birth-record section.birth-record-card--files');
    if (found === undefined || found === null) throw new Error('test fixture bug: no files card');
    return found;
  }

  function fileInput(): HTMLInputElement {
    const importTab = [...card().querySelectorAll<HTMLButtonElement>('[role="tab"]')][1];
    if (importTab === undefined) throw new Error('test fixture bug: no Import tab');
    act(() => {
      importTab.click();
    });
    const input = card().querySelector<HTMLInputElement>('input[type="file"]');
    if (input === null) throw new Error('test fixture bug: no file input');
    return input;
  }

  it('only the last file can be confirmed, whatever order the reads finish', async () => {
    const input = fileInput();
    const first = deferred();
    const second = deferred();
    choose(input, controlledFile('first.aaf', first));
    choose(input, controlledFile('second.aaf', second));
    second.resolve(AAF_FERBER);
    await settle();
    await actWaitFor(() => {
      expect(card().textContent).toContain(tFiles.fromFile('second.aaf'));
    });
    first.resolve(AAF_NIEHENKE);
    await settle();

    expect(card().textContent).toContain(tFiles.fromFile('second.aaf'));
    expect(card().textContent).not.toContain('first.aaf');
    expect(card().textContent).not.toContain('1949');
    expect(card().textContent).toContain('1970');

    const confirm = [...card().querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent === tFiles.confirm,
    );
    if (confirm === undefined) throw new Error('test fixture bug: no confirm button');
    // The store notifies its listeners once the write is durable and the state is replaced (#2126).
    const committed = new Promise<void>((resolve) => {
      const unsubscribe = store.subscribe(() => {
        unsubscribe();
        resolve();
      });
    });
    await act(async () => {
      confirm.click();
      await committed;
    });
    expect(store.state.people.get('ada')?.moment?.civil.year).toBe(1970);
  });

  it('a late failure of the earlier file leaves the later preview', async () => {
    const input = fileInput();
    const first = deferred();
    const second = deferred();
    choose(input, controlledFile('first.aaf', first));
    choose(input, controlledFile('second.aaf', second));
    second.resolve(AAF_FERBER);
    await settle();
    first.reject(new Error('read failed'));
    await settle();

    expect(card().querySelector('[data-kind="error"]')).toBeNull();
    expect(card().textContent).toContain(tFiles.fromFile('second.aaf'));
  });

  it('an oversize file is refused before it is read', async () => {
    const input = fileInput();
    const { file, text } = oversizeFile();
    choose(input, file);
    await settle();

    expect(card().textContent).toContain(importFileTooLargeText(file, 'en'));
    expect(text).not.toHaveBeenCalled();
    expect(card().textContent).not.toContain(tFiles.changesHeading);
  });
});

describe('Preferences restore (#2113)', () => {
  beforeEach(async () => {
    counter += 1;
    store = await openStore({ name: `astraya-import-file-guard-restore-${String(counter)}` });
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

  function importCard(): HTMLElement {
    const found = container?.querySelector<HTMLElement>('section[aria-labelledby="preferences-card-import"]');
    if (found === undefined || found === null) throw new Error('test fixture bug: no import card');
    return found;
  }

  function restoreInput(): HTMLInputElement {
    const input = importCard().querySelector<HTMLInputElement>('input[type="file"]');
    if (input === null) throw new Error('test fixture bug: no file input');
    return input;
  }

  it('only the last file is staged', async () => {
    const input = restoreInput();
    const first = deferred();
    const second = deferred();
    choose(input, controlledFile('first.aaf', first));
    choose(input, controlledFile('second.aaf', second));
    second.resolve(AAF_FERBER);
    await settle();
    first.resolve(AAF_NIEHENKE);
    await settle();

    const text = importCard().textContent;
    expect(text).toContain(tPrefs.restoreFromFileName('second.aaf'));
    expect(text).toContain(tPrefs.restoreStaged(1, 0, 0, 0));
    expect(text).not.toContain('Niehenke');
  });

  it('an oversize file is refused', async () => {
    const input = restoreInput();
    const { file, text } = oversizeFile();
    choose(input, file);
    await settle();

    expect(container?.textContent).toContain(importFileTooLargeText(file, 'en'));
    expect(text).not.toHaveBeenCalled();
    expect(importCard().textContent).not.toContain(tPrefs.restoreApply);
  });
});

describe('size limit message', () => {
  it('has a Dutch message', () => {
    expect(importFileLimitMessages.nl.tooLarge('60', '50')).toContain('geïmporteerd');
    expect(importFileTooLargeText({ size: IMPORT_FILE_MAX_BYTES }, 'nl')).toBeUndefined();
  });
});
