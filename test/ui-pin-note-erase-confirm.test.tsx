// @vitest-environment jsdom
/**
 * Erasing a pin's note for good asks in the shared in-app dialog, not the browser's (#2121): Cancel keeps the note and
 * gives focus back to the Erase button, and confirming erases it. Real store.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { actWaitFor } from './act-wait-for.js';
import { derivedPinId, newId } from '../src/domain/id.js';
import { annotationRevision } from '../src/store/annotations.js';
import { pinCreate, pinIdentity, pinTargetOf } from '../src/store/pins.js';
import { openStore, type Store } from '../src/store/store.js';
import { PinnedEvents } from '../src/ui/EventPins.js';
import { setLocale } from '../src/ui/locale.js';
import { StoreProvider } from '../src/ui/store-context.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TARGET = pinTargetOf({ kind: 'lunation', jd: 2461466, label: 'New Moon' });

let counter = 0;
let store: Store;
let root: Root | undefined;
let container: HTMLElement | undefined;
let pinId = '';

beforeEach(async () => {
  counter += 1;
  localStorage.clear();
  setLocale('en');
  store = await openStore({ name: `astraya-pin-note-erase-confirm-${String(counter)}` });
  pinId = await derivedPinId(pinIdentity(TARGET));
  await store.mutate(pinCreate(pinId, TARGET));
  await store.mutate([annotationRevision(pinId, newId('r'), 'A note to erase.', [])]);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <StoreProvider store={store}>
        <PinnedEvents />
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
  const found = container?.querySelector<HTMLButtonElement>('button[aria-label="Erase the note on New Moon"]');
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

describe('pin note erase confirmation (#2121)', () => {
  it('opens the dialog naming the event, and never calls window.confirm', () => {
    const confirm = vi.spyOn(window, 'confirm');
    act(() => {
      eraseButton().click();
    });
    expect(container?.querySelector('dialog')?.textContent).toContain('Erase this note?');
    expect(container?.querySelector('dialog')?.textContent).toContain('cannot be undone');
    expect(confirm).not.toHaveBeenCalled();
  });

  it('Cancel keeps the note, closes the dialog and focuses the trigger', () => {
    const trigger = eraseButton();
    act(() => {
      trigger.focus();
      trigger.click();
    });
    act(() => {
      dialogButton('Cancel').click();
    });
    expect(container?.querySelector('dialog')?.hasAttribute('open')).toBe(false);
    expect(store.state.annotations.get(pinId)?.content).toBe('A note to erase.');
    expect(document.activeElement).toBe(trigger);
  });

  it('confirming erases the note', async () => {
    act(() => {
      eraseButton().click();
    });
    await act(async () => {
      dialogButton('Erase the note').click();
      await Promise.resolve();
    });
    await actWaitFor(() => {
      expect(store.state.annotations.get(pinId)).toBeUndefined();
    });
  });
});
