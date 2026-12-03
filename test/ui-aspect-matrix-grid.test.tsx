// @vitest-environment jsdom
/**
 * The on-screen aspect matrix grid (#820): its row and column labels, diagonal identifiers in position, the cell
 * selection, no exact-aspect double border (D-820) and no total row, and a tokens-only guard on its CSS block.
 */
import { readFileSync } from 'node:fs';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aspectTone } from '../src/astrology/aspects.js';
import type { AspectMatrixInput } from '../src/chart/aspect-matrix.js';
import { setSymbolClass } from '../src/chart/symbol-class.js';
import { AspectMatrixGrid } from '../src/ui/AspectMatrixGrid.js';

const input: AspectMatrixInput = {
  bodies: [
    { key: 'sun', label: 'Su', name: 'Sun', longitude: 280.37, house: 4 },
    { key: 'moon', label: 'Mo', name: 'Moon', longitude: 193.32, house: 1, retrograde: true },
    { key: 'saturn', label: 'Sa', name: 'Saturn', longitude: 32.05, house: 8 },
    { key: 'asc', label: 'AC', name: 'Ascendant', longitude: 180.55 },
  ],
  aspects: [
    { aKey: 'moon', bKey: 'sun', aspectKey: 'square', orb: 0.2, signedOrb: -0.2, applying: false },
    { aKey: 'saturn', bKey: 'sun', aspectKey: 'trine', orb: 0.5, signedOrb: 0.5, applying: true },
    { aKey: 'asc', bKey: 'moon', aspectKey: 'quintile', orb: 2, signedOrb: 2, applying: true },
  ],
};

const labels = {
  symbol: 'Symbol',
  name: 'Name',
  degree: 'Deg',
  sign: 'Sign',
  minute: 'Min',
  house: 'House',
  retrograde: 'Retrograde',
  orb: 'Orb',
  applying: 'Applying',
  separating: 'Separating',
};

let root: Root | undefined;
let host: HTMLElement | undefined;

afterEach(() => {
  const mounted = root;
  if (mounted !== undefined) {
    act(() => {
      mounted.unmount();
    });
  }
  host?.remove();
  root = undefined;
  host = undefined;
});

function mount(
  onToggle: (key: string) => void = () => undefined,
  selectedKey?: string,
  onShowOnWheel?: (key: string) => void,
): HTMLElement {
  const el = document.createElement('div');
  document.body.append(el);
  host = el;
  root = createRoot(el);
  const mounted = root;
  act(() => {
    mounted.render(
      <AspectMatrixGrid
        input={input}
        label="Aspect matrix"
        labels={labels}
        locale="en"
        describe={(a, b, aspect) => `${a} ${aspect} ${b}`}
        selection={{ selectedKey, onToggle, onShowOnWheel, canSelect: (a, b) => a !== 'asc' && b !== 'asc' }}
      />,
    );
  });
  return el;
}

describe('AspectMatrixGrid (#820)', () => {
  it('has the Icon, Name, Degree, Sign, Minute and House columns, then one column per body', () => {
    const el = mount();
    const headers = [...el.querySelectorAll('[role="columnheader"]')].map((th) => th.textContent);
    expect(headers.slice(0, 6)).toEqual(['Symbol', 'Name', 'Deg', 'Sign', 'Min', 'House']);
    expect(headers).toHaveLength(6 + 4);
    expect(el.querySelectorAll('[role="rowgroup"]:last-child > [role="row"]')).toHaveLength(4);
    // Sun 280.37 = 10 Capricorn 22'; its row reads degree and minute in their columns.
    const sunRow = el.querySelectorAll('[role="rowgroup"]:last-child > [role="row"]')[0];
    expect(sunRow?.querySelectorAll('[role="cell"]')[1]?.textContent).toBe('10°');
    expect(sunRow?.querySelectorAll('[role="cell"]')[3]?.textContent).toBe("22'");
    expect(sunRow?.querySelectorAll('[role="cell"]')[4]?.textContent).toBe('4');
    expect(el.querySelectorAll('.mgrid-col-name').length).toBe(5);
    expect(el.querySelectorAll('.mgrid-col-house').length).toBe(5);
  });

  it('puts each body identifier on the diagonal and nothing above it', () => {
    const el = mount();
    el.querySelectorAll('[role="rowgroup"]:last-child > [role="row"]').forEach((row, index) => {
      const cells = [...row.querySelectorAll('[role="cell"]')].slice(5);
      expect(cells).toHaveLength(4);
      cells.forEach((cell, column) => {
        if (column === index) expect(cell.classList.contains('mgrid-diag')).toBe(true);
        else expect(cell.classList.contains('mgrid-diag')).toBe(false);
        if (column > index) expect(cell.classList.contains('mgrid-empty')).toBe(true);
      });
    });
    // The angle is text (no glyph): it names itself on the diagonal.
    expect(el.querySelectorAll('.mgrid-diag')[3]?.textContent).toBe('AC');
  });

  it('takes each aspect cell tone from aspectTone and shows signed orb plus a or s', () => {
    const el = mount();
    const square = el.querySelector('[aria-label="moon square sun, Orb 0°12′, Separating"]');
    expect(square?.closest('[role="cell"]')?.getAttribute('data-tone')).toBe(aspectTone('square'));
    expect(square?.textContent).toBe('-0s');
    const trine = el.querySelector('[aria-label="saturn trine sun, Orb 0°30′, Applying"]');
    expect(trine?.closest('[role="cell"]')?.getAttribute('data-tone')).toBe(aspectTone('trine'));
    expect(trine?.textContent).toBe('1a');
    expect(
      [...el.querySelectorAll('[role="cell"][data-tone]')]
        .find((cell) => cell.textContent.includes('asc quintile moon, Orb 2°00′, Applying'))
        ?.getAttribute('data-tone'),
    ).toBe(aspectTone('quintile'));
  });

  it('selects a pair on click and marks the selected one; unselectable pairs are not buttons', () => {
    const onToggle = vi.fn();
    const el = mount(onToggle, 'aspect:moon@0|sun@0');
    const button = el.querySelector('button[aria-label="moon square sun, Orb 0°12′, Separating"]');
    expect(button?.getAttribute('aria-pressed')).toBe('true');
    act(() => {
      button?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onToggle).toHaveBeenCalledWith('aspect:moon@0|sun@0');
    expect(el.querySelector('button[aria-label="asc quintile moon, Orb 2°00′, Applying"]')).toBeNull();
    expect(el.querySelector('[role="img"]')).toBeNull();
    expect(el.textContent).toContain('asc quintile moon, Orb 2°00′, Applying');
  });

  it('opens the Wheel view on the pair when a cell is clicked and the view can switch (#898)', () => {
    const onToggle = vi.fn();
    const onShowOnWheel = vi.fn();
    const el = mount(onToggle, undefined, onShowOnWheel);
    act(() => {
      el.querySelector('button[aria-label="moon square sun, Orb 0°12′, Separating"]')?.dispatchEvent(
        new MouseEvent('click', { bubbles: true }),
      );
    });
    expect(onShowOnWheel).toHaveBeenCalledWith('aspect:moon@0|sun@0');
    expect(onToggle).not.toHaveBeenCalled();
    expect(el.querySelector('button[aria-label="asc quintile moon, Orb 2°00′, Applying"]')).toBeNull();
  });

  it('the frame is a labelled, focusable region', () => {
    const frame = mount().querySelector('.mgrid-scroll');
    expect(frame?.getAttribute('role')).toBe('region');
    expect(frame?.getAttribute('tabindex')).toBe('0');
    expect(frame?.getAttribute('aria-label')).toBe('Aspect matrix');
    expect(frame?.classList.contains('data-table-scroll')).toBe(true);
  });

  it('a 22-body input renders 22 rows and one name per populated cell', () => {
    const keys = Array.from({ length: 22 }, (_, i) => `body${String(i)}`);
    const big: AspectMatrixInput = {
      bodies: keys.map((key, i) => ({
        key,
        label: `B${String(i)}`,
        name: `Body ${String(i)}`,
        longitude: i * 15,
        house: 1,
      })),
      aspects: keys.slice(1).map((key, i) => ({
        aKey: key,
        bKey: 'body0',
        aspectKey: 'trine',
        orb: 1 + i / 100,
        signedOrb: 1,
        applying: i % 2 === 0,
      })),
    };
    const el = document.createElement('div');
    document.body.append(el);
    host = el;
    root = createRoot(el);
    const mounted = root;
    act(() => {
      mounted.render(
        <AspectMatrixGrid
          input={big}
          label="Aspect matrix"
          labels={labels}
          locale="en"
          describe={(a, b, aspect) => `${a} ${aspect} ${b}`}
        />,
      );
    });
    expect(el.querySelectorAll('[role="rowgroup"]:last-child > [role="row"]')).toHaveLength(22);
    const cells = [...el.querySelectorAll('.mgrid-aspect')];
    expect(cells).toHaveLength(21);
    for (const cell of cells) expect(cell.textContent).toMatch(/Orb \d+°\d{2}′, (Applying|Separating)/);
  });

  it('draws no exact-aspect double border and no total row (D-820)', () => {
    const el = mount();
    expect(el.innerHTML).not.toMatch(/tight|exact|double/i);
    expect(el.querySelectorAll('[role="rowgroup"]')).toHaveLength(2);
    expect(el.textContent).not.toMatch(/total/i);
  });

  it('shows no duplicate body header list above the matrix: the names are screen-reader-only (#900)', () => {
    const el = mount();
    const visibleHeaders = [...el.querySelectorAll('[role="columnheader"]')].filter(
      (th) => th.querySelector('.sr-only') === null,
    );
    expect(visibleHeaders).toHaveLength(0);
    const srOnly = [...el.querySelectorAll('[role="columnheader"] .sr-only')].map((s) => s.textContent);
    expect(srOnly).toEqual(expect.arrayContaining(['Name', 'Sun', 'Moon', 'Saturn', 'Ascendant']));
    // The row labels still name each body.
    expect(el.querySelectorAll('[role="rowheader"] .sr-only').length).toBe(4);
  });

  it('draws the text symbol at the AC/MC size token and no SVG text node (#900)', () => {
    setSymbolClass('text');
    try {
      const el = mount();
      const textSymbol = el.querySelector('.mgrid-symbol-text');
      expect(textSymbol?.tagName.toLowerCase()).toBe('span');
      expect(textSymbol?.textContent).toBe('SUN');
      expect(el.querySelector('svg text')).toBeNull();
      const css = readFileSync('src/ui/app.css', 'utf8');
      const rule = /\.mgrid-symbol-text \{[^}]*\}/.exec(css)?.[0] ?? '';
      expect(rule).toMatch(/font-size:\s*var\(--text-xs\)/);
      // The angle labels inherit the same token from `.mgrid`.
      const grid = /\.mgrid \{[^}]*\}/.exec(css)?.[0] ?? '';
      expect(grid).toMatch(/font-size:\s*var\(--text-xs\)/);
      expect(rule).not.toMatch(/font-size:\s*(\d|\.)/);
    } finally {
      // Inside act: the mounted grid re-renders on the symbol-class change (#1802).
      act(() => {
        setSymbolClass('drawn');
      });
    }
  });

  it('keeps its CSS to standard tokens: no colour literals, shadows, monospace family or tight border', () => {
    const css = readFileSync('src/ui/app.css', 'utf8');
    const start = css.indexOf('/* The on-screen aspect matrix (#820)');
    expect(start).toBeGreaterThan(-1);
    // Only the matrix block: the PillSelect section after it (#1545) legitimately uses the popover shadow token.
    const end = css.indexOf(' * The PillSelect primitive (#1545');
    // The Techniques popover rule also sits in this span and takes the popover shadow token (#1600 WP6), so it is cut out.
    const block = css
      .slice(start, end > start ? end : undefined)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\n\.timing-popover \{[^}]*\}/, '');
    expect(block).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(block).not.toMatch(/\brgba?\(|\bhsla?\(/);
    expect(block).not.toMatch(/box-shadow:(?!\s*none)/);
    expect(block).not.toMatch(/monospace/i);
    expect(block).not.toMatch(/double|tight/);
    expect(block).toMatch(/var\(--line\)/);
    expect(block).toMatch(/font-variant-numeric:\s*tabular-nums/);
  });

  it('colours the matrix cells by tone from the chart aspect tone stylesheet', () => {
    const tones = readFileSync('src/ui/chart-aspect-tones.css', 'utf8');
    expect(tones).toMatch(/\.mgrid \[data-tone='soft'\] \{[^}]*var\(--aspect-soft\)/);
    expect(tones).toMatch(/\.mgrid \[data-tone='hard'\] \{[^}]*var\(--aspect-hard\)/);
    expect(tones).toMatch(/\.mgrid \[data-tone='minor'\] \{[^}]*var\(--aspect-minor\)/);
  });
});
