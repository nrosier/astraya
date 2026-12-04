// @vitest-environment jsdom
/**
 * The person switcher's popup semantics (#2109): the trigger announces the kind of popup it opens (a
 * dialog), focus moves to the filter on open, and Escape returns focus to the trigger.
 */
import { act } from 'react';
import type { JSX } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseRoute } from '../src/ui/route.js';

const fakeState = vi.hoisted(() => ({
  people: new Map([
    ['p1', { id: 'p1', displayName: 'Ada', moment: undefined }],
    ['p2', { id: 'p2', displayName: 'Grace', moment: undefined }],
  ]),
}));
vi.mock('../src/ui/store-context.js', () => ({
  useStoreState: () => fakeState,
}));

const { PersonSwitcher } = await import('../src/ui/PersonSwitcher.js');
const { useExclusiveOpen } = await import('../src/ui/use-exclusive-open.js');

function Harness(): JSX.Element {
  const dropdown = useExclusiveOpen<string>('test');
  return (
    <PersonSwitcher
      personId="p1"
      name="Ada"
      route={parseRoute('#/')}
      dropdown={dropdown}
      onNavigate={() => undefined}
    />
  );
}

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

describe('PersonSwitcher', () => {
  it("trigger declares a dialog popup that matches the popup's role, focuses the filter on open, and Escape returns focus to the trigger", () => {
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    mounted = { container, root };
    act(() => {
      root.render(<Harness />);
    });
    const trigger = container.querySelector<HTMLButtonElement>('.person-switcher-trigger');
    if (trigger === null) throw new Error('trigger not rendered');
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog');

    act(() => {
      trigger.click();
    });
    const popup = document.getElementById(trigger.getAttribute('aria-controls') ?? '');
    expect(popup?.getAttribute('role')).toBe('dialog');
    expect(document.activeElement).toBe(popup?.querySelector('input'));

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(container.querySelector('.person-switcher-popup')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
