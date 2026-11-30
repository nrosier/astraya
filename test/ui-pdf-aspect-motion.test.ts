// @vitest-environment jsdom
/**
 * The PDF shows the four aspect states (#2087) through the shared code, with no PDF motion logic of
 * its own: the aspect table's State column (`aspectColumns`), the chart-sheet matrix
 * (`renderAspectMatrixSvg`) and the plan builder's aspects table. Assertions that need a real
 * exact aspect go through the Swiss Ephemeris engine (`test/engine-harness.ts`, no mocks); the
 * column and matrix checks on a hand-built fixture say so in their names.
 */
import { describe, expect, it } from 'vitest';
import type { AspectRow } from '../src/domain/chart-tables.js';
import { DEFAULT_RULERSHIP_CHOICE } from '../src/astrology/rulership.js';
import { DEFAULT_EXTENDED_SETTINGS } from '../src/chart/extended-settings.js';
import type { AspectMatrixInput, MatrixBody } from '../src/chart/aspect-matrix.js';
import { renderAspectMatrixSvg } from '../src/chart/aspect-matrix.js';
import type { PanelLayout } from '../src/chart/sheet-geometry.js';
import { EMPTY_SELECTION, type PdfSelection } from '../src/domain/pdf-export-sections.js';
import type { Person } from '../src/domain/person.js';
import { aspectColumns } from '../src/ui/ChartViewAspects.js';
import { buildPdfPlan, type PdfPlanContext } from '../src/ui/pdf-export-plan.js';
import { pdfExportMessages } from '../src/ui/pdf-export.messages.js';
import { chartViewMessages } from '../src/ui/ChartView.messages.js';
import { getEngine } from './engine-harness.js';

const t = chartViewMessages.en;

/** A minimal aspect row: the fields the State column reads, plus the motion under test. */
function rowOf(overrides: Partial<AspectRow>): AspectRow {
  return {
    bodyAKey: 'sun',
    bodyAName: 'Sun',
    bodyBKey: 'moon',
    bodyBName: 'Moon',
    aspect: 'Square',
    aspectKey: 'square',
    angle: 90,
    separation: 90,
    orb: 0,
    applying: false,
    ...overrides,
  };
}

/** The PDF's plain-text State cell for a row: the State column's own `render`, found by its key. */
function stateTextOf(row: AspectRow): string {
  const column = aspectColumns(t, 'en').find((c) => c.key === 'applying');
  const render = column?.render;
  if (render === undefined) throw new Error('expected the State column with a plain-text render');
  return render(row);
}

describe('PDF aspect table State column (#2087, fixture)', () => {
  it('renders an exact row as "Exact" through the column render, and an indeterminate row as "Indeterminate"', () => {
    expect(stateTextOf(rowOf({ motion: 'exact', applying: false }))).toBe('Exact');
    expect(stateTextOf(rowOf({ motion: 'indeterminate', applying: false }))).toBe('Indeterminate');
  });

  it('keeps the old "Applying" label for a legacy row that has only the applying boolean (#2087, owner decision 2)', () => {
    expect(stateTextOf(rowOf({ applying: true }))).toBe('Applying');
    expect(stateTextOf(rowOf({ applying: false }))).toBe('Separating');
  });
});

describe('renderAspectMatrixSvg motion letters (#2087, fixture)', () => {
  const LAYOUT: PanelLayout = { x: 0, y: 0, width: 400 };
  const BODIES: readonly MatrixBody[] = [
    { key: 'sun', label: 'Sun', name: 'Sun', longitude: 280.37, house: 4 },
    { key: 'moon', label: 'Moon', name: 'Moon', longitude: 193.32, house: 1 },
  ];
  const matrixWith = (motion: AspectMatrixInput['aspects'][number]['motion']): string => {
    const input: AspectMatrixInput = {
      bodies: BODIES,
      aspects: [
        {
          aKey: 'sun',
          bKey: 'moon',
          aspectKey: 'square',
          orb: 0,
          signedOrb: 0,
          applying: false,
          ...(motion === undefined ? {} : { motion }),
        },
      ],
    };
    return renderAspectMatrixSvg(input, LAYOUT).markup;
  };

  it('draws an exact cell as "x" with the chart-aspect-exact class', () => {
    const markup = matrixWith('exact');
    expect(markup).toContain('chart-matrix-direction chart-aspect-exact">x<');
    expect(markup).toContain('chart-aspect-glyph chart-aspect-glyph-square chart-aspect-exact');
  });

  it('draws an indeterminate cell as "?" with the chart-aspect-indeterminate class', () => {
    const markup = matrixWith('indeterminate');
    expect(markup).toContain('chart-matrix-direction chart-aspect-indeterminate">?<');
    expect(markup).not.toContain('chart-aspect-exact');
  });
});

describe('PDF aspects table from the real plan builder (#2087, engine)', () => {
  // Ada Lovelace, the fixture the PDF plan tests use. A custom point whose formula is just `sun`
  // sits on the Sun's own longitude, so the engine's separation is exactly 0: a real exact conjunction.
  const ADA: Person = {
    id: 'p-ada-motion',
    displayName: 'Ada Lovelace',
    moment: {
      civil: { year: 1815, month: 12, day: 10, hour: 7, minute: 45, second: 0 },
      coordinates: { latitude: 51.5072, longitude: -0.1276 },
      offsetOverrideMinutes: 0,
    },
    placeLabel: 'London, UK',
    timeAccuracy: 'recorded',
    notes: '',
    missing: [],
    customPoints: [{ id: 'sun-echo', name: 'Sun echo', formula: 'sun' }],
  };

  const corpusFetch: typeof fetch = async () => new Response(JSON.stringify({ entries: [] }));

  async function aspectsTableOf(locale: 'en' | 'nl') {
    const provider = await getEngine();
    const selection: PdfSelection = {
      personId: ADA.id,
      ...EMPTY_SELECTION,
      charts: [{ type: 'natal', wheel: false, tables: ['aspects'] }],
    };
    const context: PdfPlanContext = {
      person: ADA,
      provider,
      settings: DEFAULT_EXTENDED_SETTINGS,
      rulership: DEFAULT_RULERSHIP_CHOICE,
      locale,
      corpusFetch,
    };
    const plan = await buildPdfPlan(selection, context, chartViewMessages[locale], pdfExportMessages[locale]);
    expect(plan.errors).toHaveLength(0);
    const [section] = plan.sections;
    if (section?.kind !== 'chart') throw new Error('expected a chart section');
    const table = section.tables.find((candidate) => candidate.caption === chartViewMessages[locale].aspectsCaption);
    if (table === undefined) throw new Error('expected the Aspects table');
    const stateIndex = table.head.indexOf(chartViewMessages[locale].applyingLabel);
    expect(stateIndex).toBeGreaterThanOrEqual(0);
    return { body: table.body, stateIndex };
  }

  it('shows "Exact" in the State column for the exact Sun conjunction', async () => {
    const { body, stateIndex } = await aspectsTableOf('en');
    const states = body.map((row) => row[stateIndex]);
    expect(states).toContain('Exact');
  }, 60_000);

  it('shows only the old Applying or Separating labels for the other aspects, which carry no motion key', async () => {
    const { body, stateIndex } = await aspectsTableOf('en');
    const exactRows = body.filter((row) => row[stateIndex] === 'Exact');
    expect(exactRows.length).toBeGreaterThan(0);
    const others = body.filter((row) => row[stateIndex] !== 'Exact');
    expect(others.length).toBeGreaterThan(0);
    for (const row of others) expect(['Applying', 'Separating']).toContain(row[stateIndex]);
  }, 60_000);

  it('shows the Dutch exact label in the nl table (#2087, locale parity)', async () => {
    const { body, stateIndex } = await aspectsTableOf('nl');
    expect(body.map((row) => row[stateIndex])).toContain(chartViewMessages.nl.exact);
  }, 60_000);
});
