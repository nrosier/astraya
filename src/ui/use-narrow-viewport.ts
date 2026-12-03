/**
 * Whether the viewport is at the shared phone breakpoint (#826: 40rem = 640px, inclusive), read as a React value so a
 * component can place its controls differently at that width, the same boundary the stylesheet's `(max-width: 40rem)`
 * rules use.
 */
/**
 * @module ui/use-narrow-viewport
 * @purpose Reports whether the viewport is 40rem (640px) or narrower, live, so chart page actions can move between the PageHeader and the tab row's Chart actions sheet (#976, #817). Also reports whether the header navigation is the folding drawer (below 64rem, #2125).
 * @conventions Uses `matchMedia` through `useSyncExternalStore`; without `matchMedia` (jsdom, some test hosts) it reports wide. The query string is the one the stylesheet uses, so the two stay in step.
 * @exports useNarrowViewport, useDrawerViewport
 */
import { useSyncExternalStore } from 'react';

const NARROW_QUERY = '(max-width: 40rem)';
// The header navigation folds into a drawer under the header below 64rem (`app.css`, `(max-width: 63.99rem)`).
const DRAWER_QUERY = '(max-width: 63.99rem)';

function subscribeTo(query: string): (onChange: () => void) => () => void {
  return (onChange) => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => undefined;
    const list = window.matchMedia(query);
    list.addEventListener('change', onChange);
    return () => {
      list.removeEventListener('change', onChange);
    };
  };
}

function matches(query: string): () => boolean {
  return () =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
}

const subscribeNarrow = subscribeTo(NARROW_QUERY);
const isNarrow = matches(NARROW_QUERY);
const subscribeDrawer = subscribeTo(DRAWER_QUERY);
const isDrawer = matches(DRAWER_QUERY);

export function useNarrowViewport(): boolean {
  return useSyncExternalStore(subscribeNarrow, isNarrow, () => false);
}

/** True when the header navigation is the phone drawer (below 64rem); the desktop rail otherwise (#2125). */
export function useDrawerViewport(): boolean {
  return useSyncExternalStore(subscribeDrawer, isDrawer, () => false);
}
