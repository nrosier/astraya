// @vitest-environment jsdom
/**
 * #2087 (task 13, views A): the Transit, Synastry and Progressions aspect tables show the four
 * motion labels on screen. An exact row reads Exact, an indeterminate row reads Indeterminate, and
 * a legacy row with only the `applying` boolean keeps its old label.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import type { AspectRow } from '../src/domain/chart-tables.js';
import { chartViewMessages } from '../src/ui/ChartView.messages.js';
import { contactColumns as transitContactColumns } from '../src/ui/TransitView.js';
import { transitViewMessages } from '../src/ui/TransitView.messages.js';
import { aspectColumns as synastryAspectColumns } from '../src/ui/SynastryView.js';
import { synastryViewMessages } from '../src/ui/SynastryView.messages.js';
import { contactColumns as progressionContactColumns } from '../src/ui/ProgressionsView.js';
import { progressionsViewMessages } from '../src/ui/ProgressionsView.messages.js';
import { SortableTable } from '../src/ui/SortableTable.js';
import type { TableColumn } from '../src/ui/table-sort.js';

let root: Root | undefined;

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  document.body.replaceChildren();
});

function row(overrides: Partial<AspectRow>): AspectRow {
  return {
    bodyAKey: 'sun',
    bodyAName: 'Sun',
    bodyBKey: 'moon',
    bodyBName: 'Moon',
    aspect: 'Trine',
    aspectKey: 'trine',
    angle: 120,
    separation: 120,
    orb: 0,
    applying: true,
    ...overrides,
  };
}

const EXACT: AspectRow = row({ orb: 0, applying: true, motion: 'exact' });
const INDETERMINATE: AspectRow = row({
  orb: 1.5,
  applying: false,
  motion: 'indeterminate',
  bodyBKey: 'saturn',
  bodyBName: 'Saturn',
});
const LEGACY_APPLYING: AspectRow = row({ orb: 1.2, applying: true });
const LEGACY_SEPARATING: AspectRow = row({ orb: 2.6, applying: false, bodyBKey: 'mars', bodyBName: 'Mars' });

function stateColumn(columns: readonly TableColumn<AspectRow>[]): TableColumn<AspectRow> {
  const column = columns.find((candidate) => candidate.key === 'applying');
  if (column === undefined) throw new Error('fixture bug: no state column');
  return column;
}

/** Renders the table and returns the text of each state cell, in row order. */
function renderStates(columns: readonly TableColumn<AspectRow>[], rows: readonly AspectRow[]): string[] {
  const container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root?.render(
      <SortableTable
        caption="Aspects"
        columns={columns}
        rows={rows}
        getRowKey={(item) => item.aspectKey + item.bodyBKey}
      />,
    );
  });
  return [...container.querySelectorAll('.aspect-state')].map((state) => state.textContent ?? '');
}

describe('transit view motion labels (#2087)', () => {
  const columns = transitContactColumns(transitViewMessages.en, 'en');

  it('shows Exact, not Applying or Separating, for an exact row', () => {
    const [text] = renderStates(columns, [EXACT]);
    expect(text).toBe('Exact');
    expect(text).not.toBe('Applying');
    expect(text).not.toBe('Separating');
  });

  it('shows Indeterminate for an indeterminate row', () => {
    expect(renderStates(columns, [INDETERMINATE])).toEqual(['Indeterminate']);
  });

  it('keeps the old label for a legacy boolean-only row', () => {
    expect(renderStates(columns, [LEGACY_APPLYING, LEGACY_SEPARATING])).toEqual(['Applying', 'Separating']);
  });
});

describe('synastry view motion labels (#2087)', () => {
  // The Synastry state cell is plain text (no dot), so the label is read from the column's render.
  const columns = synastryAspectColumns(
    synastryViewMessages.en,
    'en',
    () => '',
    () => 0,
  );

  it('shows Exact, not Applying or Separating, for an exact row', () => {
    const cell = stateColumn(columns).render?.(EXACT);
    expect(cell).toBe('Exact');
    expect(cell).not.toBe('Applying');
    expect(cell).not.toBe('Separating');
  });

  it('shows Indeterminate for an indeterminate row', () => {
    expect(stateColumn(columns).render?.(INDETERMINATE)).toBe('Indeterminate');
  });

  it('keeps the old label for a legacy boolean-only row', () => {
    expect(stateColumn(columns).render?.(LEGACY_APPLYING)).toBe('Applying');
    expect(stateColumn(columns).render?.(LEGACY_SEPARATING)).toBe('Separating');
  });
});

describe('progressions view motion labels (#2087)', () => {
  const columns = progressionContactColumns(progressionsViewMessages.en, 'en');

  it('shows Exact, not Applying or Separating, for an exact row', () => {
    const cell = stateColumn(columns).render?.(EXACT);
    expect(cell).toBe('Exact');
    expect(cell).not.toBe('Applying');
    expect(cell).not.toBe('Separating');
  });

  it('shows Indeterminate for an indeterminate row', () => {
    expect(stateColumn(columns).render?.(INDETERMINATE)).toBe('Indeterminate');
  });

  it('keeps the old label for a legacy boolean-only row', () => {
    expect(stateColumn(columns).render?.(LEGACY_APPLYING)).toBe('Applying');
    expect(stateColumn(columns).render?.(LEGACY_SEPARATING)).toBe('Separating');
  });
});

describe('motion label catalogues (#2087)', () => {
  it('has exact and indeterminate in en and nl for each view, reusing the ChartView wording', () => {
    expect(transitViewMessages.en.exact).toBe(chartViewMessages.en.exact);
    expect(transitViewMessages.en.indeterminate).toBe(chartViewMessages.en.indeterminate);
    expect(transitViewMessages.nl.exact).toBe(chartViewMessages.nl.exact);
    expect(transitViewMessages.nl.indeterminate).toBe(chartViewMessages.nl.indeterminate);
    expect(synastryViewMessages.en.exact).toBe('Exact');
    expect(synastryViewMessages.en.indeterminate).toBe('Indeterminate');
    expect(synastryViewMessages.nl.exact).toBe('Exact');
    expect(synastryViewMessages.nl.indeterminate).toBe('Onbepaald');
    expect(progressionsViewMessages.en.exact).toBe('Exact');
    expect(progressionsViewMessages.en.indeterminate).toBe('Indeterminate');
    expect(progressionsViewMessages.nl.exact).toBe('Exact');
    expect(progressionsViewMessages.nl.indeterminate).toBe('Onbepaald');
  });
});
