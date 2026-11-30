// @vitest-environment jsdom
/**
 * #2087: the consultation transit table shows the exact and indeterminate states by their own labels. An exact row
 * reads "Exact", an indeterminate row "Indeterminate"; a legacy row with only the `applying` boolean keeps its old
 * label (saved results keep their label until recalculated). The en and nl catalogues carry both new keys.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { aspectMotionPresentationOf, type AspectMotionLabels } from '../src/ui/aspect-motion.ts';
import { ConsultationTransitTable, type TransitTableRow } from '../src/ui/ConsultationTransitTable.tsx';
import { chartViewMessages } from '../src/ui/ChartView.messages.ts';
import { consultationViewMessages } from '../src/ui/ConsultationView.messages.ts';

let root: Root | undefined;

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  document.body.replaceChildren();
});

const en = chartViewMessages.en;
const labels: AspectMotionLabels = {
  applying: en.applying,
  separating: en.separating,
  exact: en.exact,
  indeterminate: en.indeterminate,
};

/** Renders one row per entry through the consultation table, as ConsultationView does, and returns the state cells' text. */
function renderStates(rows: readonly TransitTableRow[]): string[] {
  const t = consultationViewMessages.en;
  const container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root?.render(
      <ConsultationTransitTable
        caption="Major active transits"
        labels={{
          aspect: t.colAspect,
          orb: t.colOrb,
          state: en.applyingLabel,
          nextExact: t.colNextExact,
          noPass: t.noFurtherPass,
        }}
        rows={rows}
      />,
    );
  });
  return [...container.querySelectorAll('.aspect-state')].map((cell) => cell.textContent ?? '');
}

/** A row as ConsultationView builds it: the label comes from the motion through the shared helper. */
function viewRow(key: string, stored: { applying: boolean; motion?: 'exact' | 'indeterminate' }): TransitTableRow {
  const presentation = aspectMotionPresentationOf(stored, labels);
  return {
    key,
    aspect: `Mars square Venus ${key}`,
    orb: '0°00′',
    state: presentation.label,
    applying: stored.applying,
    ...(stored.motion === undefined ? {} : { motion: stored.motion }),
    nextExact: undefined,
  };
}

describe('consultation motion labels (#2087)', () => {
  it('a: an exact row shows "Exact" and not Applying or Separating', () => {
    const states = renderStates([viewRow('exact', { applying: true, motion: 'exact' })]);
    expect(states).toEqual(['Exact']);
    expect(states.join(' ')).not.toMatch(/Applying|Separating/);
    expect(document.querySelector('.aspect-state--exact')?.textContent).toBe('Exact');
  });

  it('b: an indeterminate row shows "Indeterminate"', () => {
    const states = renderStates([viewRow('indet', { applying: false, motion: 'indeterminate' })]);
    expect(states).toEqual(['Indeterminate']);
    expect(document.querySelector('.aspect-state--indeterminate')?.textContent).toBe('Indeterminate');
  });

  it('c: a legacy boolean-only row keeps its old label unchanged', () => {
    const states = renderStates([viewRow('applying', { applying: true }), viewRow('separating', { applying: false })]);
    expect(states).toEqual(['Applying', 'Separating']);
    expect(document.querySelector('.aspect-state--applying')?.textContent).toBe('Applying');
    expect(document.querySelector('.aspect-state--separating')?.textContent).toBe('Separating');
  });

  it('d: the en and nl keys for exact and indeterminate exist and are non-empty', () => {
    const nl = chartViewMessages.nl;
    for (const message of [en.exact, en.indeterminate, nl.exact, nl.indeterminate]) {
      expect(message.trim().length).toBeGreaterThan(0);
    }
    expect(en.exact).toBe('Exact');
    expect(en.indeterminate).toBe('Indeterminate');
    expect(nl.exact).toBe('Exact');
    expect(nl.indeterminate).toBe('Onbepaald');
  });

  it('the view feeds motion into the rows and the label through the shared helper, not a boolean', () => {
    const view = readFileSync(resolve(process.cwd(), 'src/ui/ConsultationView.tsx'), 'utf8');
    expect(view).toContain('aspectMotionPresentationOf(stored, motionLabels)');
    expect(view).toContain('motion: row.motion');
    expect(view).toContain('motion: contact.motion');
  });
});
