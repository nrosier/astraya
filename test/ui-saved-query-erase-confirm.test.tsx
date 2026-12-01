// @vitest-environment jsdom
/**
 * Erasing a saved search for good asks in the shared in-app dialog, not the browser's (#2121): Cancel leaves the
 * query in the Deleted list and gives focus back to the Erase button, and confirming purges it. Real store.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { actWaitFor } from './act-wait-for.js';
import { openStore, type Store } from '../src/store/store.js';
import { SAVED_QUERY_ENTITY, savedQueryCreate } from '../src/store/saved-queries.js';
import { setLocale } from '../src/ui/locale.js';
import { SavedQueries } from '../src/ui/SavedQueries.js';
import { StoreProvider } from '../src/ui/store-context.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const QUERY_ID = 'q-abcdefghijklmnop';
const PARAMETERS = {
  from: '2027-01-01',
  to: '2027-12-31',
  kinds: ['station'],
  stationBody: 'mars',
  ingressBody: 'sun',
  aspectBodyA: 'sun',
  aspectBodyB: 'moon',
  aspectKey: 'conjunction',
} as const;

let counter = 0;
let store: Store;
let root: Root | undefined;
let container: HTMLElement | undefined;

beforeEach(async () => {
  counter += 1;
  localStorage.clear();
  setLocale('en');
  store = await openStore({ name: `astraya-saved-query-erase-confirm-${String(counter)}` });
  await store.mutate(
    savedQueryCreate(QUERY_ID, 'Mars stations 2027', {
      tool: 'event-search',
      version: 1,
      parameters: { ...PARAMETERS, kinds: [...PARAMETERS.kinds] },
    }),
  );
  await store.remove(SAVED_QUERY_ENTITY, QUERY_ID);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <StoreProvider store={store}>
        <SavedQueries
          parameters={{ ...PARAMETERS, kinds: [...PARAMETERS.kinds] }}
          onOpen={() => undefined}
          kindLabels={{ station: 'Station', ingress: 'Ingress', aspect: 'Aspect', lunation: 'Lunation' }}
        />
      </StoreProvider>,
    );
    await Promise.resolve();
  });
});

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  container?.remove();
  root = undefined;
  container = undefined;
  store.close();
  vi.restoreAllMocks();
});

function eraseButton(): HTMLButtonElement {
  const found = container?.querySelector<HTMLButtonElement>(
    'button[aria-label="Erase Mars stations 2027 permanently"]',
  );
  if (found === null || found === undefined) throw new Error('fixture bug: no Erase button');
  return found;
}

function dialogButton(name: string): HTMLButtonElement {
  const found = [...(container?.querySelectorAll('dialog button') ?? [])].find(
    (b): b is HTMLButtonElement => b.textContent === name && b instanceof HTMLButtonElement,
  );
  if (found === undefined) throw new Error(`fixture bug: no ${name} button`);
  return found;
}

describe('saved query erase confirmation (#2121)', () => {
  it('opens the dialog naming the query, and never calls window.confirm', () => {
    const confirm = vi.spyOn(window, 'confirm');
    act(() => {
      eraseButton().click();
    });
    expect(container?.querySelector('dialog')?.textContent).toContain('Erase this saved query?');
    expect(container?.querySelector('dialog')?.textContent).toContain('Mars stations 2027');
    expect(confirm).not.toHaveBeenCalled();
  });

  it('Cancel keeps the query, closes the dialog and focuses the trigger', () => {
    const trigger = eraseButton();
    act(() => {
      trigger.focus();
      trigger.click();
    });
    act(() => {
      dialogButton('Cancel').click();
    });
    expect(container?.querySelector('dialog')?.hasAttribute('open')).toBe(false);
    expect(store.state.deleted.savedQueries.has(QUERY_ID)).toBe(true);
    expect(document.activeElement).toBe(trigger);
  });

  it('confirming erases the query', async () => {
    act(() => {
      eraseButton().click();
    });
    await act(async () => {
      dialogButton('Erase permanently').click();
      await Promise.resolve();
    });
    await actWaitFor(() => {
      expect(store.state.deleted.savedQueries.has(QUERY_ID)).toBe(false);
    });
  });
});
