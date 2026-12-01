// @vitest-environment jsdom
/**
 * The shared confirmation dialog (#2121): Cancel and Escape close it without confirming and give focus back to the
 * trigger, confirm calls `onConfirm` once, the confirm button is danger by default and primary on request, and the
 * wording it adds comes in English and Dutch.
 */
import { act, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from '../src/ui/primitives/ConfirmDialog.js';
import { setLocale } from '../src/ui/locale.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let container: HTMLElement | undefined;
const onConfirm = vi.fn();

function Harness({ tone }: { readonly tone?: 'danger' | 'primary' }): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLElement | null>(null);
  return (
    <>
      <button
        type="button"
        id="trigger"
        onClick={(event) => {
          trigger.current = event.currentTarget;
          setOpen(true);
        }}
      >
        Delete it
      </button>
      <ConfirmDialog
        open={open}
        heading="Delete this thing?"
        body="Deleting Thing cannot be undone."
        confirmLabel="Delete for good"
        {...(tone === undefined ? {} : { tone })}
        returnFocusTo={trigger}
        onCancel={() => {
          setOpen(false);
        }}
        onConfirm={() => {
          setOpen(false);
          onConfirm();
        }}
      />
    </>
  );
}

function mount(tone?: 'danger' | 'primary'): void {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root?.render(<Harness {...(tone === undefined ? {} : { tone })} />);
  });
}

function trigger(): HTMLButtonElement {
  const found = container?.querySelector<HTMLButtonElement>('#trigger');
  if (found === null || found === undefined) throw new Error('fixture bug: no trigger');
  return found;
}

function dialog(): HTMLDialogElement {
  const found = container?.querySelector('dialog');
  if (found === null || found === undefined) throw new Error('fixture bug: no dialog');
  return found;
}

function button(name: string): HTMLButtonElement {
  const found = [...dialog().querySelectorAll('button')].find((b) => b.textContent === name);
  if (found === undefined) throw new Error(`fixture bug: no ${name} button`);
  return found;
}

function openIt(): void {
  act(() => {
    trigger().focus();
    trigger().click();
  });
}

beforeEach(() => {
  setLocale('en');
  onConfirm.mockClear();
});

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  container?.remove();
  root = undefined;
  container = undefined;
  setLocale('en');
});

describe('ConfirmDialog (#2121)', () => {
  it('opens with the heading, the body and both buttons', () => {
    mount();
    expect(dialog().hasAttribute('open')).toBe(false);
    openIt();
    expect(dialog().hasAttribute('open')).toBe(true);
    expect(dialog().textContent).toContain('Delete this thing?');
    expect(dialog().textContent).toContain('Deleting Thing cannot be undone.');
    expect(button('Cancel')).toBeDefined();
    expect(button('Delete for good')).toBeDefined();
  });

  it('Cancel closes it, does not confirm and focuses the trigger', () => {
    mount();
    openIt();
    act(() => {
      button('Cancel').click();
    });
    expect(dialog().hasAttribute('open')).toBe(false);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(trigger());
  });

  it('Escape (the cancel event) does the same', () => {
    mount();
    openIt();
    act(() => {
      dialog().dispatchEvent(new Event('cancel', { bubbles: false, cancelable: true }));
    });
    expect(dialog().hasAttribute('open')).toBe(false);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(trigger());
  });

  it('confirm calls onConfirm once', () => {
    mount();
    openIt();
    act(() => {
      button('Delete for good').click();
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(dialog().hasAttribute('open')).toBe(false);
  });

  it('the confirm button is danger by default and primary for tone="primary"', () => {
    mount();
    openIt();
    expect(button('Delete for good').classList.contains('danger')).toBe(true);
    act(() => {
      root?.unmount();
    });
    container?.remove();
    mount('primary');
    openIt();
    expect(button('Delete for good').classList.contains('primitive-button-primary')).toBe(true);
    expect(button('Delete for good').classList.contains('danger')).toBe(false);
  });

  it('says Cancel and the close label in English and in Dutch', () => {
    mount();
    openIt();
    expect(button('Cancel')).toBeDefined();
    expect(dialog().querySelector('[aria-label="Close without changing anything"]')).not.toBeNull();
    act(() => {
      setLocale('nl');
    });
    expect(button('Annuleren')).toBeDefined();
    expect(dialog().querySelector('[aria-label="Sluiten zonder iets te wijzigen"]')).not.toBeNull();
  });
});
