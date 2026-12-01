// @vitest-environment jsdom
/**
 * The Aspects view's tables (#815): Applying is a dot plus label on screen and plain text everywhere else, the family
 * is plain muted text rather than a Badge, the orb and family columns end-align, the table keeps its six columns, and
 * the formula editor is gone from every chart view.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { AntisciaRow, AspectRow, DeclinationContactRow } from '../src/domain/chart-tables.js';
import { chartViewMessages } from '../src/ui/ChartView.messages.js';
import {
  antisciaColumns,
  aspectColumns,
  declinationColumns,
  filterAspectRowsByContactFilter,
  isContactFilterActive,
} from '../src/ui/ChartViewAspects.js';
import { aspectSelectionKey } from '../src/ui/table-selection.js';
import { SortableTable } from '../src/ui/SortableTable.js';
import { rowsToCsv, rowsToTsv, type TableColumn } from '../src/ui/table-sort.js';

const t = chartViewMessages.en;

const ROWS: readonly AspectRow[] = [
  {
    bodyAKey: 'sun',
    bodyAName: 'Sun',
    bodyBKey: 'moon',
    bodyBName: 'Moon',
    aspect: 'Trine',
    aspectKey: 'trine',
    angle: 120,
    separation: 121.2,
    orb: 1.2,
    applying: true,
  },
  {
    bodyAKey: 'sun',
    bodyAName: 'Sun',
    bodyBKey: 'saturn',
    bodyBName: 'Saturn',
    aspect: 'Square',
    aspectKey: 'square',
    angle: 90,
    separation: 92.6,
    orb: 2.6,
    applying: false,
  },
];

function fixtureBug(): never {
  throw new Error('fixture bug: missing row');
}

let root: Root | undefined;

function mount<T>(
  caption: string,
  columns: readonly TableColumn<T>[],
  rows: readonly T[],
  key: (row: T) => string,
): HTMLElement {
  const container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root?.render(<SortableTable caption={caption} columns={columns} rows={rows} getRowKey={key} />);
  });
  return container;
}

function headersOf(view: HTMLElement): string[] {
  return Array.from(view.querySelectorAll('th')).map(
    (th) => th.querySelector('button, .data-table-label')?.textContent ?? '',
  );
}

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = undefined;
  document.body.innerHTML = '';
});

describe('the aspects table (#815)', () => {
  const columns = aspectColumns(t, 'en');
  const view = (): HTMLElement => mount('Aspects', columns, ROWS, (row) => `${row.bodyAKey}-${row.aspect}`);

  it('keeps the columns Body A, Aspect, Body B, Orb, State, Family in that order', () => {
    expect(headersOf(view())).toEqual(['Body A', 'Aspect', 'Body B', 'Orb', 'State', 'Family']);
  });

  it('puts a hidden aspect mark before each aspect name (#1532)', () => {
    const rows = Array.from(view().querySelectorAll('tbody tr'));
    expect(rows.length).toBe(ROWS.length);
    for (const row of rows) {
      const icon = row.querySelector('svg.aspect-icon');
      expect(icon).not.toBeNull();
      expect(icon?.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('shows Applying and Separating as a dot plus label, differing by modifier class', () => {
    const states = Array.from(view().querySelectorAll('.aspect-state'));
    expect(states.map((state) => state.textContent)).toEqual(['Applying', 'Separating']);
    expect(states[0]?.classList.contains('aspect-state--applying')).toBe(true);
    expect(states[0]?.classList.contains('aspect-state--separating')).toBe(false);
    expect(states[1]?.classList.contains('aspect-state--separating')).toBe(true);
    expect(states[1]?.classList.contains('aspect-state--applying')).toBe(false);
    for (const state of states) {
      expect(state.querySelector('.aspect-state-dot')?.getAttribute('aria-hidden')).toBe('true');
    }
    expect(view().querySelectorAll('td .primitive-badge')).toHaveLength(0);
  });

  it('shows the family as plain muted text, not a Badge', () => {
    const container = view();
    const cells = Array.from(container.querySelectorAll('tbody tr td:last-child'));
    expect(cells.map((cell) => cell.textContent)).toEqual(['H3', 'H4']);
    expect(container.querySelectorAll('td:last-child .primitive-badge')).toHaveLength(0);
    expect(container.querySelectorAll('td:last-child .data-table-muted')).toHaveLength(2);
  });

  it('end-aligns the orb and family columns, header and cells', () => {
    const container = view();
    expect(container.querySelectorAll('th[data-align="end"]')).toHaveLength(2);
    expect(container.querySelectorAll('td[data-align="end"]')).toHaveLength(4);
  });

  it('keeps copy and CSV plain text', () => {
    for (const text of [rowsToTsv(columns, ROWS), rowsToCsv(columns, ROWS)]) {
      expect(text).toContain('Applying');
      expect(text).toContain('Separating');
      expect(text).not.toContain('aspect-state');
      expect(text).toContain('H3');
      expect(text).not.toContain('<');
    }
  });

  it('has a Show button in every row that opens the wheel on that aspect’s two bodies (#815)', () => {
    const shown: string[] = [];
    const withSelection = aspectColumns(t, 'en', {
      selectedKey: undefined,
      onToggle: () => {
        throw new Error('Show must not toggle');
      },
      onShowOnWheel: (key) => shown.push(key),
      selectableBodies: new Set(['sun', 'moon', 'saturn']),
    });
    const container = mount('Aspects', withSelection, ROWS, (row) => `${row.bodyAKey}-${row.aspect}`);
    const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('tbody button'));
    expect(buttons.map((b) => b.textContent)).toEqual(['Show', 'Show']);
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Show Sun Trine Moon on the wheel',
      'Show Sun Square Saturn on the wheel',
    ]);
    act(() => {
      buttons[1]?.click();
    });
    expect(shown).toEqual([aspectSelectionKey(ROWS[1] ?? fixtureBug())]);
  });

  it('keeps the table inside the horizontal scroll frame', () => {
    expect(view().querySelector('.data-table-scroll table')).not.toBeNull();
  });
});

describe('the aspects table follows the wheel and matrix filter (#1333)', () => {
  const keys = (rows: readonly AspectRow[]): string[] => rows.map((row) => row.aspectKey);
  const MIXED: readonly AspectRow[] = [
    ...ROWS,
    { ...(ROWS[0] ?? fixtureBug()), aspect: 'Semisquare', aspectKey: 'semisquare', orb: 1 },
  ];

  it('keeps every row with no filter', () => {
    expect(filterAspectRowsByContactFilter(MIXED, undefined)).toEqual(MIXED);
    expect(keys(filterAspectRowsByContactFilter(MIXED, { families: new Set() }))).toEqual([
      'trine',
      'square',
      'semisquare',
    ]);
  });

  it('keeps only the chosen families, as isContactShown does for the matrix', () => {
    expect(keys(filterAspectRowsByContactFilter(MIXED, { families: new Set(['major']) }))).toEqual(['trine', 'square']);
    expect(keys(filterAspectRowsByContactFilter(MIXED, { families: new Set(['hardMinor']) }))).toEqual(['semisquare']);
  });

  it('drops a contact wider than the orb cap', () => {
    const rows = filterAspectRowsByContactFilter(MIXED, {
      families: new Set(['major']),
      orbCaps: { luminary: 2, planet: 2 },
    });
    expect(keys(rows)).toEqual(['trine']);
  });

  it('follows the instrument bar pills: a tone that is off is not listed, and all three on is no filter (#1532)', () => {
    const quincunx = { ...(ROWS[0] ?? fixtureBug()), aspect: 'Quincunx', aspectKey: 'quincunx', orb: 1 };
    const rows = [...MIXED, quincunx];
    // semisquare is a hard tone (owner decision, 2026-11-13), so Hard off drops it with the square.
    expect(
      keys(filterAspectRowsByContactFilter(rows, { families: new Set(), tones: new Set(['soft', 'minor']) })),
    ).toEqual(['trine', 'quincunx']);
    expect(
      keys(filterAspectRowsByContactFilter(rows, { families: new Set(), tones: new Set(['hard', 'soft']) })),
    ).toEqual(['trine', 'square', 'semisquare']);
    const all = { families: new Set<never>(), tones: new Set(['hard', 'soft', 'minor'] as const) };
    expect(filterAspectRowsByContactFilter(rows, all)).toEqual(rows);
    expect(isContactFilterActive(all)).toBe(false);
    expect(isContactFilterActive({ families: new Set(), tones: new Set(['hard']) })).toBe(true);
  });

  it('drops minor aspects when the preset suppresses them in a natal chart', () => {
    expect(keys(filterAspectRowsByContactFilter(MIXED, { families: new Set(), suppressMinorNatal: true }))).toEqual([
      'trine',
      'square',
    ]);
  });
});

describe('the antiscia and declination tables (#815)', () => {
  it('lists Body, Contact, Kind, Orb with the orb end-aligned', () => {
    const rows: readonly AntisciaRow[] = [
      { bodyKey: 'sun', bodyName: 'Sun', contactKey: 'mars', contactName: 'Mars', kind: 'antiscion', orb: 0.35 },
    ];
    const view = mount('Antiscia', antisciaColumns(t, 'en'), rows, (row) => row.bodyKey);
    expect(headersOf(view)).toEqual(['Body', 'Contact', 'Kind', 'Orb']);
    expect(view.querySelectorAll('th[data-align="end"]')).toHaveLength(1);
  });

  it('lists Body A, Body B, Kind, Orb with the orb end-aligned', () => {
    const rows: readonly DeclinationContactRow[] = [
      { bodyAKey: 'sun', bodyAName: 'Sun', bodyBKey: 'moon', bodyBName: 'Moon', kind: 'parallel', orb: 0.2 },
    ];
    const view = mount('Declinations', declinationColumns(t, 'en'), rows, (row) => row.bodyAKey);
    expect(headersOf(view)).toEqual(['Body A', 'Body B', 'Kind', 'Orb']);
    expect(view.querySelectorAll('th[data-align="end"]')).toHaveLength(1);
  });
});

describe('the formula editor removal (#815)', () => {
  it('leaves no CustomPointEditor in ChartView', () => {
    const chartView = readFileSync(join(import.meta.dirname, '../src/ui/ChartView.tsx'), 'utf8');
    expect(chartView).not.toContain('CustomPointEditor');
  });

  it('words the compare-mode drawer link in both locales', () => {
    expect(chartViewMessages.en.compareFormulaLink).not.toBe('');
    expect(chartViewMessages.nl.compareFormulaLink).not.toBe('');
    expect(chartViewMessages.nl.compareFormulaLink).not.toBe(chartViewMessages.en.compareFormulaLink);
  });
});

describe('the exact and indeterminate states (#2087)', () => {
  const columns = aspectColumns(t, 'en');
  const view = (rows: readonly AspectRow[]): HTMLElement =>
    mount('Aspects', columns, rows, (row) => `${row.bodyAKey}-${row.aspect}-${row.orb}-${String(row.applying)}`);
  const sunMoon = {
    bodyAKey: 'sun',
    bodyAName: 'Sun',
    bodyBKey: 'moon',
    bodyBName: 'Moon',
    aspect: 'Trine',
    aspectKey: 'trine',
    angle: 120,
  };
  // Exact and indeterminate rows carry `motion`; applying and separating rows carry no motion key (#2087 owner decision 3).
  const exactRow: AspectRow = { ...sunMoon, separation: 120, orb: 0, applying: false, motion: 'exact' };
  const indeterminateRow: AspectRow = {
    ...sunMoon,
    separation: 120.4,
    orb: 0.4,
    applying: false,
    motion: 'indeterminate',
  };
  const legacyApplying: AspectRow = { ...sunMoon, separation: 121.2, orb: 1.2, applying: true };
  const legacySeparating: AspectRow = { ...sunMoon, separation: 121.2, orb: 1.2, applying: false };

  it('renders an exact row as the text Exact, not Applying or Separating', () => {
    const states = Array.from(view([exactRow]).querySelectorAll('.aspect-state'));
    expect(states.map((state) => state.textContent)).toEqual(['Exact']);
    expect(states[0]?.classList.contains('aspect-state--exact')).toBe(true);
  });

  it('renders an indeterminate row as the text Indeterminate', () => {
    const states = Array.from(view([indeterminateRow]).querySelectorAll('.aspect-state'));
    expect(states.map((state) => state.textContent)).toEqual(['Indeterminate']);
    expect(states[0]?.classList.contains('aspect-state--indeterminate')).toBe(true);
  });

  it('renders an applying row and a separating row with their old labels', () => {
    const states = Array.from(view([legacyApplying, legacySeparating]).querySelectorAll('.aspect-state'));
    expect(states.map((state) => state.textContent)).toEqual(['Applying', 'Separating']);
    expect(states[0]?.classList.contains('aspect-state--applying')).toBe(true);
    expect(states[1]?.classList.contains('aspect-state--separating')).toBe(true);
  });

  it('renders an applying or separating row that carries its motion with the same labels', () => {
    const applyingWithMotion: AspectRow = { ...legacyApplying, motion: 'applying' };
    const separatingWithMotion: AspectRow = { ...legacySeparating, motion: 'separating' };
    const states = Array.from(view([applyingWithMotion, separatingWithMotion]).querySelectorAll('.aspect-state'));
    expect(states.map((state) => state.textContent)).toEqual(['Applying', 'Separating']);
  });

  it('renders a legacy boolean-only row exactly as before, for true and false', () => {
    const states = Array.from(view([legacyApplying, legacySeparating]).querySelectorAll('.aspect-state'));
    expect(states.map((state) => state.textContent)).toEqual(['Applying', 'Separating']);
    expect(states[0]?.classList.contains('aspect-state--applying')).toBe(true);
    expect(states[1]?.classList.contains('aspect-state--separating')).toBe(true);
  });

  it('keeps the exact and indeterminate labels in plain-text copy', () => {
    const text = rowsToCsv(columns, [exactRow, indeterminateRow]);
    expect(text).toContain('Exact');
    expect(text).toContain('Indeterminate');
    expect(text).not.toContain('aspect-state');
  });

  it('has the exact and indeterminate labels and the four-state tooltip in both catalogues', () => {
    expect(chartViewMessages.en.exact).toBe('Exact');
    expect(chartViewMessages.en.indeterminate).toBe('Indeterminate');
    expect(chartViewMessages.nl.exact).not.toBe('');
    expect(chartViewMessages.nl.indeterminate).not.toBe('');
    expect(chartViewMessages.en.applyingTooltip).toContain('Exact');
    expect(chartViewMessages.nl.applyingTooltip).toContain('Exact');
  });
});
