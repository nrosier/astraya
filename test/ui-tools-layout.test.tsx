// @vitest-environment jsdom
/**
 * The Tools frame (#1139, #2108): a "Tools" h1, a row of route links with one link per tool (each href is the tool's
 * unchanged route, aria-current="page" on the open one), the open tool in the section panel, and a labelled Select
 * for narrow screens.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { ToolsLayout } from '../src/ui/ToolsLayout.js';
import { TOOLS } from '../src/ui/tools-nav.js';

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

function mount(): HTMLElement {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  mounted = { container, root };
  act(() => {
    root.render(
      <ToolsLayout active="cycles">
        <h2>Planetary cycles</h2>
      </ToolsLayout>,
    );
  });
  return container;
}

describe('ToolsLayout (#1139, #2108)', () => {
  it('has a Tools h1, one link per tool with one aria-current, and the open tool in the panel', () => {
    const box = mount();
    expect(box.querySelector('h1')?.textContent).toBe('Tools');
    const links = Array.from(box.querySelectorAll<HTMLAnchorElement>('nav[aria-label="Tools subtabs"] a'));
    expect(links).toHaveLength(TOOLS.length);
    expect(box.querySelectorAll('[role="tab"], [role="tablist"]')).toHaveLength(0);
    expect(box.querySelectorAll('nav[aria-label="Tools subtabs"] a[aria-current="page"]')).toHaveLength(1);
    expect(links[0]?.getAttribute('aria-current')).toBe('page');
    expect(box.querySelector('.section-panel h2')?.textContent).toBe('Planetary cycles');
  });

  it("each link's href is the tool's route", () => {
    const box = mount();
    const links = Array.from(box.querySelectorAll<HTMLAnchorElement>('nav[aria-label="Tools subtabs"] a'));
    expect(links.map((link) => link.getAttribute('href'))).toEqual(TOOLS.map((tool) => tool.href));
  });

  it('keeps the labelled Select as the narrow fallback and opens a tool by replacing the route', () => {
    const box = mount();
    const select = box.querySelector<HTMLSelectElement>('.tab-row__fallback select');
    if (select === null) throw new Error('fixture bug: no fallback select');
    expect(select.getAttribute('aria-label') ?? box.querySelector(`label[for="${select.id}"]`)?.textContent).toContain(
      'Tools subtabs',
    );
    const target = TOOLS[1];
    if (target === undefined) throw new Error('fixture bug: one tool');
    act(() => {
      select.value = target.key;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(window.location.hash).toBe(target.href);
  });
});
