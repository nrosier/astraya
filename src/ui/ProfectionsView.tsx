/**
 * Annual and monthly profections for one person (#168), computed as of a chosen date.
 *
 * Profections rotate the natal Ascendant, so — same as `ChartView.tsx`'s houses/angles
 * tables — this whole screen is meaningless for a person whose birth time is unknown and
 * is gated the same way (`showHouses` there, `personReady` here).
 *
 * "As of" defaults to today because that is the question profections are usually asked to
 * answer ("whose year is it right now"), but any date works — including one before birth,
 * which comes back as a negative age rather than an error (`computeProfections`'s own doc
 * comment). The date input is a plain civil date at noon local, converted through the same
 * `julianDayFromUtc` the engine uses everywhere else a picked date becomes a Julian day.
 */
/**
 * @module ProfectionsView
 * @purpose Annual and monthly profections screen for one person, as of a chosen date, with Lord of the Year/Month and profected-house meanings.
 * @conventions Gated the same way as ChartView.tsx's houses/angles tables for unknown birth time; uses ProfectionsView.messages.ts for en/nl text via useMessages(); a recalculation keeps the earlier result, marked updating (#2111).
 * @exports ProfectionsView; toRow, columns, ProfectionRow (reused by pdf-export-plan.ts)
 */
import { DateField } from './primitives/DateField.js';
import { signDegreeColumn } from './position-column.js';
import { Tooltip } from './primitives/Tooltip.js';
import { Button } from './primitives/Button.js';
import { GlossaryText } from './GlossaryText.js';
import { personHref } from './route.js';
import { useEffect, useMemo, useState } from 'react';
import { resolvePlacementText } from '../interpretation/compose.js';
import { useEphemerisProvider } from './EphemerisProviderContext.js';
import { bodyById } from '../astrology/bodies.js';
import { degreeParts } from '../domain/chart-tables.js';
import { deriveExportFilename } from '../domain/export-filename.js';
import { computeProfections, type ProfectedPeriod, type ProfectionData } from '../domain/profections.js';
import { bodyDisplayName } from './astro-names.messages.js';
import { formatCivilDate, formatFixed, todayInputValue } from './format.js';
import { useLocale } from './locale.js';
import { useMessages } from './messages.js';
import { RulershipSetting } from './RulershipSetting.js';
import { usePersonCalculationSettings } from './person-calculation-settings.js';
import { PersonNotFound } from './PersonNotFound.js';
import { profectionsViewMessages } from './ProfectionsView.messages.js';
import { SortableTable, csvExportTable, useCsvExports } from './SortableTable.js';
import { useStoreState } from './store-context.js';
import type { TableColumn } from './table-sort.js';
import type { CorpusEntry, Locale } from '../interpretation/schema.js';
import { ordinal } from './placement-label.js';
import { wheelCorpus } from './wheel-corpus.js';
import { useUserCorpusLayer } from './user-corpus-layer.js';
import { StatusMessage } from './primitives/StatusMessage.js';
import { useStableMoment } from './use-stable-moment.js';
import { PageHeader } from './PageHeader.js';
import { useCalculationBasisLine } from './calculation-basis.js';
import { DEFAULT_EXTENDED_SETTINGS } from '../chart/extended-settings.js';

type Load =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly personId: string; readonly data: ProfectionData }
  | { readonly kind: 'error'; readonly personId: string; readonly message: string };

/** Module scope, so the derived value keeps one identity and an effect that lists `load` does not rerun each render. */
const LOADING: Load = { kind: 'loading' };

export interface ProfectionRow {
  readonly period: string;
  /** Ecliptic longitude, for the merged Position column's sort. */
  readonly longitude: number;
  readonly sign: string;
  readonly degree: number;
  readonly minute: number;
  readonly second: number;
  readonly ruler: string;
  readonly rulerKey: string;
  /** The second lord, under Both (#426). */
  readonly coRulerKey?: string;
}

export function toRow(period: string, profected: ProfectedPeriod): ProfectionRow {
  const parts = degreeParts(profected.longitude);
  const ruler = bodyById(profected.ruler);
  const coRuler = profected.coRuler === undefined ? undefined : bodyById(profected.coRuler);
  return {
    period,
    longitude: profected.longitude,
    ...parts,
    ruler: ruler?.name ?? String(profected.ruler),
    rulerKey: ruler?.key ?? String(profected.ruler),
    ...(coRuler === undefined ? {} : { coRulerKey: coRuler.key }),
  };
}

export function columns(t: typeof profectionsViewMessages.en, locale: Locale): readonly TableColumn<ProfectionRow>[] {
  return [
    { key: 'period', label: t.periodLabel, valueOf: (row) => row.period },
    signDegreeColumn<ProfectionRow>(t.positionLabel, locale),
    {
      key: 'ruler',
      label: t.lordLabel,
      valueOf: (row) => row.ruler,
      render: (row) =>
        bodyDisplayName(row.rulerKey, locale) +
        (row.coRulerKey === undefined ? '' : ` + ${bodyDisplayName(row.coRulerKey, locale)}`),
    },
  ];
}

export function ProfectionsView({ personId }: { personId: string }): React.JSX.Element {
  const state = useStoreState();
  const person = state.people.get(personId);
  const personMoment = useStableMoment(person?.moment);
  const t = useMessages(profectionsViewMessages);
  const [locale] = useLocale();
  const userLayer = useUserCorpusLayer(locale);
  const [asOf, setAsOf] = useState(todayInputValue);
  const { provider } = useEphemerisProvider();
  const { rulership, setRulership, settings: personSettings } = usePersonCalculationSettings(personId);
  // Profections count whole-sign houses from the Ascendant's sign, use the engine zodiac and the person's rulers, and no orbs.
  const basisLine = useCalculationBasisLine(DEFAULT_EXTENDED_SETTINGS, rulership, undefined, {
    houses: 'whole-sign',
    orbs: false,
  });
  const [loadState, setLoad] = useState<Load>(LOADING);
  // A result from another person is never shown: it reads as loading, whatever the parent's `key` does (#2111).
  const load: Load = loadState.kind !== 'loading' && loadState.personId !== personId ? LOADING : loadState;
  const [refreshing, setRefreshing] = useState(false);
  // The reviewed text of each profected house (#427): the mechanical sentence until it arrives.
  const [corpus, setCorpus] = useState<readonly CorpusEntry[]>([]);
  useEffect(() => {
    let cancelled = false;
    wheelCorpus(locale, userLayer).then(
      (loaded) => {
        if (!cancelled) setCorpus(loaded);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [locale, userLayer]);

  const targetDate = useMemo(() => {
    const [year, month, day] = asOf.split('-').map(Number);
    return year !== undefined && month !== undefined && day !== undefined ? { year, month, day } : undefined;
  }, [asOf]);

  useEffect(() => {
    if (personMoment === undefined || provider === undefined || targetDate === undefined) return undefined;
    const moment = personMoment;
    const effect = { cancelled: false };
    setRefreshing(true);

    void (async () => {
      try {
        // Noon, not midnight: a date picker names a day, not a moment, and noon keeps the
        // civil day intact under any timezone offset the target's own calculation might
        // apply — midnight on a date near a DST/offset boundary can round to the day before.
        const targetJd = await provider.julianDayFromUtc(targetDate.year, targetDate.month, targetDate.day, 12, 0, 0);
        const data = await computeProfections(moment, targetJd, provider, {
          rulership,
          ...(personSettings.polarMc === undefined ? {} : { polarMc: personSettings.polarMc }),
        });
        if (!effect.cancelled) {
          setLoad({ kind: 'ready', personId, data });
          setRefreshing(false);
        }
      } catch (error) {
        if (!effect.cancelled) {
          setLoad({ kind: 'error', personId, message: error instanceof Error ? error.message : String(error) });
          setRefreshing(false);
        }
      }
    })();

    return () => {
      effect.cancelled = true;
    };
  }, [personId, personMoment, provider, targetDate, rulership, personSettings.polarMc]);

  const rows =
    load.kind === 'ready' ? [toRow(t.yearPeriod, load.data.year), toRow(t.monthPeriod, load.data.month)] : undefined;
  // The profections table's CSV, in source order, offered in the page header (#887).
  useCsvExports(
    person?.moment !== undefined && person.timeAccuracy !== 'unknown' && rows !== undefined
      ? [
          csvExportTable(
            'profections',
            t.profectionsCaption,
            deriveExportFilename(person.displayName, 'profections', 'csv'),
            columns(t, locale),
            rows,
          ),
        ]
      : undefined,
  );

  if (person === undefined) {
    return <PersonNotFound />;
  }

  if (person.moment === undefined) {
    return (
      <main className="shell">
        <PageHeader headingLevel={2} title={t.profectionsFallback} titleTerm="profection" />
        <p>
          <GlossaryText text={t.notCompleteProfections(person.displayName || t.thisPerson)} />{' '}
          <a href={personHref(personId)}>{t.personPageLink}</a>.
        </p>
      </main>
    );
  }

  if (person.timeAccuracy === 'unknown') {
    return (
      <main className="shell">
        <PageHeader headingLevel={2} title={t.profectionsFallback} titleTerm="profection" />
        <p>
          <GlossaryText text={t.needsKnownTime(person.displayName || t.thisPerson)} />
        </p>
      </main>
    );
  }

  return (
    <main className="shell">
      <PageHeader
        headingLevel={2}
        title={person.displayName ? t.heading(person.displayName) : t.profectionsFallback}
        titleTerm="profection"
        titleAside={
          <Tooltip text={t.hint} label={t.hintInfoLabel} className="primitive-tooltip-icon">
            ?
          </Tooltip>
        }
        basis={basisLine}
      >
        {/* The as-of date, Now and Export sit in the heading row, to the right (#1236, owner review 2026-11-07). */}
        <DateField label={t.asOfLabel} value={asOf} onChange={setAsOf} />
        <Button
          onClick={() => {
            setAsOf(todayInputValue());
          }}
        >
          {t.nowLabel}
        </Button>
      </PageHeader>

      <div className="timing-layout">
        <div className="timing-layout-main">
          {/* The result region: busy while the profections (re)calculate, as the Astrocartography map is. */}
          <div className="timing-stack" aria-busy={load.kind === 'loading' || refreshing}>
            {refreshing && load.kind === 'ready' && <StatusMessage kind="updating">{t.updating}</StatusMessage>}
            {load.kind === 'loading' && <StatusMessage kind="loading">{t.calculating}</StatusMessage>}

            {load.kind === 'error' && <StatusMessage kind="error">{t.error(load.message)}</StatusMessage>}

            {load.kind === 'ready' && (
              <>
                <section className="timing-card profection-age" aria-labelledby="profection-age-heading">
                  <h2 id="profection-age-heading">{t.ageHeading}</h2>
                  <p>
                    <span className="profection-age-label">{t.ageLabel}</span>{' '}
                    <strong data-testid="profection-age">
                      {formatFixed(load.data.age, 2)}
                      {load.data.age < 0 ? ` ${t.beforeBirth}` : ''}
                    </strong>
                  </p>
                  <p>
                    <span className="profection-age-label">{t.birthDateLabel}</span>{' '}
                    <strong data-testid="profection-birth-date">{formatCivilDate(person.moment.civil, locale)}</strong>
                  </p>
                </section>
                {rows !== undefined && (
                  <section className="timing-card">
                    <SortableTable
                      caption={t.profectionsCaption}
                      captionTerm="profection"
                      columns={columns(t, locale)}
                      rows={rows}
                      getRowKey={(row) => row.period}
                      downloadFilename={deriveExportFilename(person.displayName, 'profections', 'csv')}
                    />
                  </section>
                )}
                <section className="timing-card profection-meanings" aria-labelledby="profection-meanings-heading">
                  <h2 id="profection-meanings-heading">{t.meaningHeading}</h2>
                  {[
                    { period: t.yearPeriod, house: load.data.year.house },
                    { period: t.monthPeriod, house: load.data.month.house },
                  ].map(({ period, house }) => (
                    <div key={period}>
                      <h3 className="timing-card-subheading">{t.periodHouse(period, ordinal(house, locale))}</h3>
                      <p>{resolvePlacementText({ category: 'profected-house', house }, locale, corpus)}</p>
                    </div>
                  ))}
                </section>
              </>
            )}
          </div>
        </div>
        <div className="timing-layout-side">
          <section className="timing-controls" aria-label={t.rulersHeading}>
            <RulershipSetting value={rulership} onChange={setRulership} />
            <p className="hint">
              {t.rulersInfoLabel}{' '}
              <Tooltip
                text={
                  rulership === 'traditional'
                    ? t.rulersTraditional
                    : rulership === 'modern'
                      ? t.rulersModern
                      : t.rulersBoth
                }
                label={t.rulersInfoLabel}
                className="primitive-tooltip-icon"
              >
                ?
              </Tooltip>
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
