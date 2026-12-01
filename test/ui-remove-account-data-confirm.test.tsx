// @vitest-environment jsdom
/**
 * Removing a signed-out account's data from this device asks in the shared in-app dialog, not the browser's (#2121):
 * Cancel removes nothing and gives focus back to the button that opened it, and confirming removes the data.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const removeAccountData = vi.hoisted(() => vi.fn<(userId: string) => Promise<void>>());
vi.mock('../src/ui/session-context.tsx', () => ({
  useSession: () => ({
    user: undefined,
    adoption: undefined,
    signIn: vi.fn(),
    setup: vi.fn(),
    signOut: vi.fn(),
    resolveAdoption: vi.fn(),
  }),
  useSyncEngine: () => undefined,
  useSessionUserOrUndefined: () => undefined,
  removeAccountData,
}));

import { RemoveAccountData } from '../src/ui/AccountPanel.js';
import { setLocale } from '../src/ui/locale.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const onRemoved = vi.fn();
let root: Root | undefined;
let container: HTMLElement | undefined;

beforeEach(() => {
  setLocale('en');
  removeAccountData.mockReset();
  removeAccountData.mockResolvedValue(undefined);
  onRemoved.mockReset();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root?.render(<RemoveAccountData userId="u-1" onRemoved={onRemoved} />);
  });
});

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  container?.remove();
  root = undefined;
  container = undefined;
  vi.restoreAllMocks();
});

function trigger(): HTMLButtonElement {
  const found = [...(container?.querySelectorAll('.actions button') ?? [])].find(
    (b): b is HTMLButtonElement => b instanceof HTMLButtonElement,
  );
  if (found === undefined) throw new Error('fixture bug: no trigger');
  return found;
}

function dialogButton(name: string): HTMLButtonElement {
  const found = [...(container?.querySelectorAll('dialog button') ?? [])].find(
    (b): b is HTMLButtonElement => b.textContent === name && b instanceof HTMLButtonElement,
  );
  if (found === undefined) throw new Error(`fixture bug: no ${name} button`);
  return found;
}

describe('remove account data confirmation (#2121)', () => {
  it('opens the dialog and never calls window.confirm', () => {
    const confirm = vi.spyOn(window, 'confirm');
    act(() => {
      trigger().click();
    });
    expect(container?.querySelector('dialog')?.textContent).toContain('Remove this account’s data from this device?');
    expect(confirm).not.toHaveBeenCalled();
    expect(removeAccountData).not.toHaveBeenCalled();
  });

  it('Cancel removes nothing, closes the dialog and focuses the trigger', () => {
    const opener = trigger();
    act(() => {
      opener.focus();
      opener.click();
    });
    act(() => {
      dialogButton('Cancel').click();
    });
    expect(container?.querySelector('dialog')?.hasAttribute('open')).toBe(false);
    expect(removeAccountData).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(opener);
  });

  it('confirming removes the data once', async () => {
    act(() => {
      trigger().click();
    });
    await act(async () => {
      dialogButton('Remove it from this device').click();
      await Promise.resolve();
    });
    expect(removeAccountData).toHaveBeenCalledTimes(1);
    expect(removeAccountData).toHaveBeenCalledWith('u-1');
    expect(onRemoved).toHaveBeenCalledTimes(1);
  });
});
