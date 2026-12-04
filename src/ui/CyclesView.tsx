/**
 * Planetary cycles (#410): the exact aspects between two moving bodies over a span of years,
 * as a table and as a diagram of where each falls on the zodiac. Independent of any person or
 * stored data — it needs only the ephemeris — so it lives outside `Stored`, like `AdminPanel`.
 *
 * The diagram is app-generated from just-computed longitudes, never user-supplied markup, and
 * is hidden from assistive tech: the table beside it carries every value it plots.
 */
/**
 * @module CyclesView
 * @purpose Renders the Planetary Cycles tool screen: exact aspects between two moving bodies over a span of years, as a sortable table and a linked zodiac diagram.
 * @conventions Independent of any person or stored data (ephemeris-only), so it lives outside `Stored`, like AdminPanel; the diagram is app-generated SVG, hidden from assistive tech since the table carries every value it plots. Laid out as a tool page (#1051): the search form and the aspect diagram side by side, the results full width below (`.tool-layout`).
 * @exports CyclesView
 */
import { GlossaryText } from './GlossaryText.js';
import { Radio, type RadioTerm } from './primitives/Radio.js';
import { astroGlossaryMessages, type GlossaryTermId } from './astro-glossary.messages.js';
import { splitGlossaryText } from './glossary-match.js';
import { formatFixed } from './format.js';
import { Button } from './primitives/Button.js';
import { PillSelect } from './primitives/PillSelect.js';
import { Select } from './primitives/Select.js';
import { TextField } from './primitives/TextField.js';
import { useSymbolClass } from './symbol-setting.js';
import { useGlyphVariants } from './glyph-variant-setting.js';
import { useCallback, useEffect, useEffectEvent, useId, useMemo, useRef, useState } from 'react';
import { findMutualAspects, type MutualAspectEvent } from '../astrology/mutual-aspects.js';
import { renderCycleDiagramSvg } from '../chart/cycle-diagram.js';
import { aspectDisplayName, bodyDisplayName, signDisplayName } from './astro-names.messages.js';
import {
  bodyIdOf,
  CYCLE_ASPECT_KEYS,
  CYCLE_BODY_KEYS,
  CYCLE_PRESETS,
  cycleRows,
  filterByMotion,
  type CyclePreset,
  type CycleRow,
  type MotionFilter,
} from './cycles.js';
import { cyclesViewMessages } from './CyclesView.messages.js';
import { useEphemerisProvider } from './EphemerisProviderContext.js';
import { useLocale } from './locale.js';
import { useMessages } from './messages.js';
import { SortableTable, csvExportTable, useCsvExports } from './SortableTable.js';
import { clampEphemerisYear, MAX_EPHEMERIS_YEAR, MIN_EPHEMERIS_YEAR } from './year-range.js';
import type { TableColumn } from './table-sort.js';
import { StatusMessage } from './primitives/StatusMessage.js';
import { PageHeader } from './PageHeader.js';
import { DEFAULT_RULERSHIP_CHOICE } from '../astrology/rulership.js';
import { DEFAULT_EXTENDED_SETTINGS } from '../chart/extended-settings.js';
import { useCalculationBasisLine } from './calculation-basis.js';

interface Params {
  readonly bodyA: string;
  readonly bodyB: string;
  readonly aspect: string;
  readonly motion: MotionFilter;
  readonly fromYear: string;
  readonly toYear: string;
}

type Result =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly rows: readonly CycleRow[]; readonly params: Params }
  | { readonly kind: 'error'; readonly message: string };

function paramsFor(preset: CyclePreset): Params {
  const thisYear = new Date().getUTCFullYear();
  const span =
    'yearsFromNow' in preset.span
      ? { from: thisYear, to: Math.ceil(thisYear + preset.span.yearsFromNow) }
      : preset.span;
  return {
    bodyA: preset.bodyA,
    bodyB: preset.bodyB,
    aspect: preset.aspect,
    motion: preset.motion,
    fromYear: String(span.from),
    toYear: String(span.to),
  };
}

interface MotionOption {
  readonly value: string;
  readonly label: string;
  /** A glossary term the option's label names, shown as a tooltip on that word inside the label (#901, #1867). */
  readonly term?: GlossaryTermId;
}

/**
 * The motion filter (#901): a labelled radio group, not a native select, because a glossary tooltip cannot sit
 * inside a native `<option>`. Each choice is a real radio, so the arrow keys still move through the group. The
 * term's word is found in the label at render time (#1867), so the en and nl strings stay whole.
 */
function MotionFilterGroup({
  label,
  value,
  options,
  onChange,
}: {
  readonly label: string;
  readonly value: string;
  readonly options: readonly MotionOption[];
  readonly onChange: (value: string) => void;
}): React.JSX.Element {
  const name = useId();
  const [locale] = useLocale();
  const glossary = useMessages(astroGlossaryMessages);
  const termFor = (option: MotionOption): RadioTerm | undefined => {
    if (option.term === undefined) return undefined;
    const segment = splitGlossaryText(option.label, locale).find(
      (part) => part.kind === 'term' && part.id === option.term,
    );
    return segment === undefined ? undefined : { word: segment.text, definition: glossary[option.term].definition };
  };
  return (
    <fieldset className="primitive-choice-field">
      <legend className="primitive-field-label">{label}</legend>
      <div className="primitive-choice-group" role="radiogroup" aria-label={label}>
        {options.map((option) => (
          <Radio
            key={option.value}
            name={name}
            label={option.label}
            checked={value === option.value}
            onChange={() => {
              onChange(option.value);
            }}
            term={termFor(option)}
          />
        ))}
      </div>
    </fieldset>
  );
}

export function CyclesView(): React.JSX.Element {
  const t = useMessages(cyclesViewMessages);
  const basisLine = useCalculationBasisLine(DEFAULT_EXTENDED_SETTINGS, DEFAULT_RULERSHIP_CHOICE);
  const [symbolClass] = useSymbolClass();
  // The wheel's markup is cached on these, so a change of symbol form redraws it.
  const [variants] = useGlyphVariants();
  const [locale] = useLocale();
  const { provider } = useEphemerisProvider();
  const first = CYCLE_PRESETS[0];
  const [presetKey, setPresetKey] = useState<string>(first?.key ?? 'custom');
  const [params, setParams] = useState<Params>(
    first === undefined
      ? {
          bodyA: 'jupiter',
          bodyB: 'saturn',
          aspect: 'conjunction',
          motion: 'all',
          fromYear: String(MIN_EPHEMERIS_YEAR),
          toYear: '2200',
        }
      : paramsFor(first),
  );
  const [validation, setValidation] = useState<string>();
  const [result, setResult] = useState<Result>({ kind: 'idle' });
  const runId = useRef(0);
  // The event shared by the diagram and the table (#418): a point and its row name the same exact aspect.
  const [selectedId, setSelectedId] = useState<string>();
  const tableRef = useRef<HTMLDivElement>(null);
  // Where a selection came from: only one made on the diagram scrolls the table to its row.
  const selectionFrom = useRef<'diagram' | 'table'>('table');

  const select = (id: string | undefined, from: 'diagram' | 'table'): void => {
    selectionFrom.current = from;
    setSelectedId((current) => (id === undefined || current === id ? undefined : id));
  };

  const run = (next: Params): void => {
    if (provider === undefined) return;
    setValidation(undefined);
    const idA = bodyIdOf(next.bodyA);
    const idB = bodyIdOf(next.bodyB);
    const from = clampEphemerisYear(next.fromYear);
    const to = clampEphemerisYear(next.toYear);
    if (idA === undefined || idB === undefined || next.bodyA === next.bodyB) {
      setValidation(t.needsTwoBodies);
      return;
    }
    if (from === undefined || to === undefined) {
      setValidation(t.badYear(MIN_EPHEMERIS_YEAR, MAX_EPHEMERIS_YEAR));
      return;
    }
    if (to < from) {
      setValidation(t.yearsReversed);
      return;
    }
    const id = ++runId.current;
    setResult({ kind: 'loading' });
    void (async () => {
      try {
        const fromJd = await provider.julianDayFromUtc(from, 1, 1, 0, 0, 0);
        const toJd = await provider.julianDayFromUtc(to + 1, 1, 1, 0, 0, 0);
        const events: readonly MutualAspectEvent[] = await findMutualAspects(provider, idA, idB, fromJd, toJd, {
          aspectKeys: [next.aspect],
          bodyKeys: [next.bodyA, next.bodyB],
        });
        if (id !== runId.current) return;
        setResult({
          kind: 'ready',
          rows: cycleRows(filterByMotion(events, next.motion)),
          params: { ...next, fromYear: String(from), toYear: String(to) },
        });
      } catch (error) {
        if (id === runId.current) {
          setResult({ kind: 'error', message: error instanceof Error ? error.message : String(error) });
        }
      }
    })();
  };

  // The first preset is searched as soon as the ephemeris is ready, so the screen opens on a result.
  const started = useRef(false);
  const searchOnOpen = useEffectEvent(() => {
    run(params);
  });
  useEffect(() => {
    if (provider === undefined || started.current) return;
    started.current = true;
    searchOnOpen();
  }, [provider]);

  const choosePreset = (key: string): void => {
    setPresetKey(key);
    const preset = CYCLE_PRESETS.find((candidate) => candidate.key === key);
    if (preset === undefined) return;
    const next = paramsFor(preset);
    setParams(next);
    run(next);
  };

  const edit = (patch: Partial<Params>): void => {
    setPresetKey('custom');
    setParams((current) => ({ ...current, ...patch }));
  };

  const nameOf = useCallback((key: string): string => bodyDisplayName(key, locale), [locale]);

  // A new result is a new set of events: nothing stays selected from the last one.
  useEffect(() => {
    setSelectedId(undefined);
  }, [result]);

  // Selecting a point on the diagram brings its row into view (smoothly, unless the reader asked for less motion).
  useEffect(() => {
    if (selectedId === undefined || selectionFrom.current !== 'diagram') return;
    const row = Array.from(tableRef.current?.querySelectorAll('[data-row-key]') ?? []).find(
      (candidate) => candidate.getAttribute('data-row-key') === selectedId,
    );
    const reduceMotion =
      typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    row?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest' });
  }, [selectedId]);

  const stepOf = useMemo(
    () => new Map((result.kind === 'ready' ? result.rows : []).map((row, index) => [String(row.jd), index + 1])),
    [result],
  );

  const columns = useMemo<readonly TableColumn<CycleRow>[]>(
    () => [
      {
        key: 'step',
        label: t.stepColumn,
        valueOf: (row) => stepOf.get(String(row.jd)) ?? 0,
        // A real button, so the keyboard reaches the link to the diagram too (the diagram itself is not announced).
        renderCell: (row) => {
          const step = stepOf.get(String(row.jd)) ?? 0;
          return (
            <Button
              type="button"
              variant="quiet"
              aria-pressed={selectedId === String(row.jd)}
              aria-label={t.showStep(step)}
              onClick={() => {
                select(String(row.jd), 'table');
              }}
            >
              {step}
            </Button>
          );
        },
      },
      { key: 'date', label: t.dateColumn, valueOf: (row) => row.jd, render: (row) => row.date, align: 'start' },
      {
        key: 'aspect',
        label: t.aspectColumn,
        labelHelp: 'aspect',
        valueOf: (row) => row.aspectKey,
        render: (row) => aspectDisplayName(row.aspectKey, locale),
      },
      {
        key: 'position',
        label: t.positionColumn,
        valueOf: (row) => row.longitude,
        render: (row) => `${signDisplayName(row.signName, locale)} ${row.position}`,
      },
      {
        key: 'retrograde',
        label: t.retrogradeColumn,
        valueOf: (row) => Number(row.retrogradeA) + Number(row.retrogradeB),
        render: (row) => {
          if (result.kind !== 'ready') return t.none;
          const names = [
            row.retrogradeA ? nameOf(result.params.bodyA) : undefined,
            row.retrogradeB ? nameOf(result.params.bodyB) : undefined,
          ].filter((name): name is string => name !== undefined);
          return names.length === 0 ? t.none : names.join(', ');
        },
      },
      {
        key: 'since',
        label: t.sinceColumn,
        align: 'end',
        valueOf: (row) => row.yearsSincePrevious ?? '',
        render: (row) => (row.yearsSincePrevious === undefined ? t.none : formatFixed(row.yearsSincePrevious, 2)),
      },
    ],
    [t, locale, result, stepOf, selectedId, nameOf],
  );

  const diagram = useMemo(
    () =>
      result.kind === 'ready' && result.rows.length > 0
        ? renderCycleDiagramSvg(
            result.rows.map((row, index) => ({
              longitude: row.longitude,
              label: String(index + 1),
              id: String(row.jd),
            })),
            380,
            selectedId,
          )
        : undefined,
    // oxlint-disable-next-line react/exhaustive-deps -- the wheel renderers read the glyph settings from module state, so these are cache keys, not inputs the callback reads.
    [result, selectedId, symbolClass, variants],
  );

  // The exact-aspects table's CSV, in source order, offered in the page header (#887).
  useCsvExports(
    result.kind === 'ready' && result.rows.length > 0
      ? [
          csvExportTable(
            'cycles',
            t.tableCaption,
            `cycles-${result.params.bodyA}-${result.params.bodyB}-${result.params.aspect}.csv`,
            columns,
            result.rows,
          ),
        ]
      : undefined,
  );

  return (
    <main className="shell">
      <PageHeader title={t.heading} titleTerm="cycle" basis={basisLine} basisEditHref={null} headingLevel={2} />
      <p className="hint">
        <GlossaryText text={t.hint} />
      </p>

      <div className="tool-layout">
        <section className="tool-card tool-form" aria-labelledby="cycles-search-heading">
          <h2 id="cycles-search-heading">{t.searchHeading}</h2>
          <div className="tool-pill-row">
            <PillSelect
              label={t.presetLabel}
              value={presetKey}
              options={[
                { value: 'custom', label: t.presetCustom },
                ...CYCLE_PRESETS.map((preset) => ({ value: preset.key, label: t.presets[preset.key] ?? preset.key })),
              ]}
              onChange={choosePreset}
            />
            <PillSelect
              label={t.bodyALabel}
              value={params.bodyA}
              options={CYCLE_BODY_KEYS.map((key) => ({ value: key, label: nameOf(key) }))}
              onChange={(value) => {
                edit({ bodyA: value });
              }}
            />
            <PillSelect
              label={t.bodyBLabel}
              value={params.bodyB}
              options={CYCLE_BODY_KEYS.map((key) => ({ value: key, label: nameOf(key) }))}
              onChange={(value) => {
                edit({ bodyB: value });
              }}
            />
          </div>
          <Select
            label={t.aspectLabel}
            value={params.aspect}
            options={CYCLE_ASPECT_KEYS.map((key) => ({ value: key, label: aspectDisplayName(key, locale) }))}
            onChange={(value) => {
              edit({ aspect: value });
            }}
          />
          <MotionFilterGroup
            label={t.motionLabel}
            value={params.motion}
            options={[
              { value: 'all', label: t.motionAll },
              { value: 'retrograde', label: t.motionRetrograde, term: 'retrograde' },
              { value: 'direct', label: t.motionDirect },
            ]}
            onChange={(value) => {
              edit({ motion: value as MotionFilter });
            }}
          />
          <div className="tool-field-row">
            <TextField
              label={t.fromYearLabel}
              inputMode="numeric"
              value={params.fromYear}
              onChange={(value) => {
                edit({ fromYear: value });
              }}
            />
            <TextField
              label={t.toYearLabel}
              inputMode="numeric"
              value={params.toYear}
              onChange={(value) => {
                edit({ toYear: value });
              }}
            />
          </div>
          {validation !== undefined && <StatusMessage kind="error">{validation}</StatusMessage>}
          <div className="tool-actions">
            <Button
              variant="primary"
              disabled={provider === undefined}
              busy={result.kind === 'loading'}
              busyLabel={t.finding}
              onClick={() => {
                run(params);
              }}
            >
              {t.findButton}
            </Button>
          </div>
        </section>

        <aside className="tool-card tool-panel" aria-labelledby="cycles-diagram-heading">
          <h2 id="cycles-diagram-heading">{t.diagramHeading}</h2>
          {/* The panel shows the current result: busy while the cycles search runs. */}
          <div className="tool-panel-body" aria-busy={result.kind === 'loading'}>
            {result.kind === 'loading' && <p className="hint">{t.finding}</p>}
            {result.kind === 'ready' && result.rows.length === 0 && (
              <p className="hint">
                <GlossaryText text={t.noEvents} />
              </p>
            )}
            {result.kind === 'ready' && result.rows.length > 0 && (
              <p className="tool-panel-figure">
                <GlossaryText
                  text={t.summary(
                    result.rows.length,
                    nameOf(result.params.bodyA),
                    nameOf(result.params.bodyB),
                    Number(result.params.fromYear),
                    Number(result.params.toYear),
                  )}
                />
              </p>
            )}
            {result.kind === 'ready' && diagram !== undefined && (
              <figure className="cycle-figure">
                {/* Hidden from assistive technology: the table, with a step button on every row, is the
                      accessible way to the same selection. A click on a point selects it; on the empty
                      diagram, or on the selected point again, it clears. */}
                <div
                  className="cycle-diagram-interactive"
                  aria-hidden="true"
                  dangerouslySetInnerHTML={{ __html: diagram }}
                  onClick={(event) => {
                    const target = event.target;
                    const point = target instanceof Element ? target.closest('[data-cycle-id]') : null;
                    select(point?.getAttribute('data-cycle-id') ?? undefined, 'diagram');
                  }}
                />
                <figcaption className="hint">
                  <GlossaryText text={t.diagramCaption} /> {t.selectionHint}
                </figcaption>
              </figure>
            )}
          </div>
        </aside>
      </div>

      {result.kind === 'error' && <StatusMessage kind="error">{t.error(result.message)}</StatusMessage>}

      {/* The result region: busy while the cycles search runs, as the Astrocartography map is. */}
      <div aria-busy={result.kind === 'loading'}>
        {result.kind === 'ready' && result.rows.length > 0 && (
          <>
            <StatusMessage kind="success">
              {selectedId === undefined ? '' : t.stepSelected(stepOf.get(selectedId) ?? 0, result.rows.length)}
            </StatusMessage>
            <div ref={tableRef}>
              <SortableTable
                caption={t.tableCaption}
                columns={columns}
                rows={result.rows}
                getRowKey={(row) => String(row.jd)}
                downloadFilename={`cycles-${result.params.bodyA}-${result.params.bodyB}-${result.params.aspect}.csv`}
                selectedRowKey={selectedId}
              />
            </div>
          </>
        )}
      </div>
    </main>
  );
}
