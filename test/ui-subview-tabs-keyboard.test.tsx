// @vitest-environment jsdom
/**
 * Keyboard reachability of the sub-views of every multi-view person section (#882, #1175, #2108): the sub-views are
 * plain route links, so every one is in the tab order and its href is the sub-view's unchanged route. Covers Transits & Forecast, Progressions & Directions and Relationship Charts; Tools is checked in
 * ui-tools-layout.test.tsx (#1139).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { parseRoute } from '../src/ui/route.js';
import { PersonSectionLayout } from '../src/ui/SectionLayout.js';
import { sectionTabsFor } from '../src/ui/SectionNav.js';

let mounted: { container: HTMLElement; root: Root } | undefined;

afterEach(() => {
  if (mounted !== undefined) {
    act(() => {
      mounted?.root.unmount();
    });
    mounted.container.remove();
    mounted = undefined;
  }
  window.location.hash = '';
});

async function mount(href: string): Promise<HTMLElement> {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  mounted = { container, root };
  await act(async () => {
    root.render(
      <PersonSectionLayout route={parseRoute(href)}>
        <main />
      </PersonSectionLayout>,
    );
    await Promise.resolve();
  });
  return container;
}

const SECTIONS: readonly { readonly name: string; readonly href: string }[] = [
  { name: 'Transits & Forecast', href: '#/people/p-abcdefghijklmnop/timing/transits' },
  { name: 'Progressions & Directions', href: '#/people/p-abcdefghijklmnop/timing/profections' },
  { name: 'Relationship Charts', href: '#/people/p-abcdefghijklmnop/relationships/synastry' },
];

describe('section sub-view links are keyboard reachable (#882, #1175, #2108)', () => {
  for (const section of SECTIONS) {
    it(`${section.name}: every sub-view link is in tab order with its route href`, async () => {
      const box = await mount(section.href);
      const found = sectionTabsFor(parseRoute(section.href));
      if (found === null) throw new Error('fixture bug: not a section route');
      const links = Array.from(box.querySelectorAll<HTMLAnchorElement>('.tab-row__tabs a'));
      expect(links).toHaveLength(found.tabs.length);
      expect(links.map((link) => link.tabIndex)).toEqual(found.tabs.map(() => 0));
      expect(links.map((link) => link.getAttribute('href'))).toEqual(found.tabs.map((tab) => tab.href));
      expect(box.querySelector('[role="tab"], [role="tablist"]')).toBeNull();
      expect(links.filter((link) => link.getAttribute('aria-current') === 'page')).toHaveLength(1);
    });
  }
});
