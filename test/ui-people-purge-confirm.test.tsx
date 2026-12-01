// @vitest-environment jsdom
/**
 * Permanently deleting a person asks in the shared in-app dialog, not the browser's (#2121): Cancel leaves the person
 * in the Deleted list and gives focus back to the button that opened it, and confirming purges them. Real store.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { actWaitFor } from './act-wait-for.js';
import { openStore, type Store } from '../src/store/store.js';
import { People } from '../src/ui/People.js';
import { setLocale } from '../src/ui/locale.js';
import { StoreProvider } from '../src/ui/store-context.js';

vi.mock('../src/ui/EphemerisProviderContext.js', () => ({
  useEphemerisProvider: () => ({ provider: undefined, error: undefined }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let counter = 0;
let store: Store;
let root: Root | undefined;
let container: HTMLElement | undefined;
let personId = '';

beforeEach(async () => {
  counter += 1;
  localStorage.clear();
  setLocale('en');
  window.location.hash = '#/people';
  store = await openStore({ name: `astraya-people-purge-confirm-${String(counter)}` });
  await store.mutate([{ entity: 'person', entityId: 'p-abcdefghijklmnop', field: 'displayName', value: 'Ada Test' }]);
  personId = 'p-abcdefghijklmnop';
  await store.remove('person', personId);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <StoreProvider store={store}>
        <People />
      </StoreProvider>,
    );
    await Promise.resolve();
  });
  await act(async () => {
    await import('../src/ui/ChartSearchPanel.js');
    await new Promise((resolve) => setTimeout(resolve, 0));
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

function purgeButton(): HTMLButtonElement {
  const found = [...(container?.querySelectorAll('.deleted button') ?? [])].find(
    (b): b is HTMLButtonElement => b.textContent === 'Delete permanently' && b instanceof HTMLButtonElement,
  );
  if (found === undefined) throw new Error('fixture bug: no Delete permanently button');
  return found;
}

function dialogButton(name: string): HTMLButtonElement {
  const found = [...(container?.querySelectorAll('dialog button') ?? [])].find(
    (b): b is HTMLButtonElement => b.textContent === name && b instanceof HTMLButtonElement,
  );
  if (found === undefined) throw new Error(`fixture bug: no ${name} button`);
  return found;
}

describe('permanent person delete confirmation (#2121)', () => {
  it('opens the dialog naming the person, and never calls window.confirm', () => {
    const confirm = vi.spyOn(window, 'confirm');
    act(() => {
      purgeButton().focus();
      purgeButton().click();
    });
    expect(container?.querySelector('dialog')?.textContent).toContain('Delete this person permanently?');
    expect(container?.querySelector('dialog')?.textContent).toContain('Ada Test');
    expect(confirm).not.toHaveBeenCalled();
  });

  it('Cancel keeps the person, closes the dialog and focuses the trigger', () => {
    const trigger = purgeButton();
    act(() => {
      trigger.focus();
      trigger.click();
    });
    act(() => {
      dialogButton('Cancel').click();
    });
    expect(container?.querySelector('dialog')?.hasAttribute('open')).toBe(false);
    expect(store.state.deleted.people.has(personId)).toBe(true);
    expect(document.activeElement).toBe(trigger);
  });

  it('confirming purges the person', async () => {
    act(() => {
      purgeButton().click();
    });
    await act(async () => {
      dialogButton('Delete permanently').click();
      await Promise.resolve();
    });
    await actWaitFor(() => {
      expect(store.state.deleted.people.has(personId)).toBe(false);
    });
  });
});
