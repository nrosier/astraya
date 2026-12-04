/**
 * Daily/weekly/monthly/yearly transit forecast for a saved person (#207).
 *
 * Structured like `TransitView.tsx`: same "as of" date input (defaulting to today), same
 * worker-ephemeris lifecycle, same person-not-found / incomplete-moment / unknown-time-accuracy
 * gating — every tier here casts against the natal chart's own houses, so an unknown birth time
 * makes the whole screen as meaningless as it makes `TransitView.tsx` itself.
 *
 * The "as of" date drives all four tiers at once: it is both the daily anchor, the first day of
 * the weekly window, and (via its calendar month/year) the monthly window and the yearly tier's
 * solar-return year — `computePeriodicTransitForecast`'s own doc explains why deriving calendar-
 * month bounds is left to the caller rather than the domain layer.
 *
 * Forecast text (the issue's own title, and its "text since #55/#56 haven't landed" checklist
 * item) comes from `interpretation/compose.ts`'s `composeFallbackText`: every row below carries
 * a plain mechanically-composed sentence via the new `transit-aspect` `CorpusPlacement`
 * category, the same fallback guarantee #59 already gives every other category so a report is
 * never blank. No locale corpus content has been written for `transit-aspect` yet — that
 * is unbounded prose-authoring work for #55/#56, not this issue — so every sentence here is that
 * fallback, not `ReportView.tsx`'s full report pipeline. The structured columns stay alongside
 * the sentence for sorting and CSV export, the same as `TransitView.tsx`'s contacts table.
 */
/**
 * @module PeriodicTransitView
 * @purpose Daily/weekly/monthly/yearly transit forecast screen for a saved person, including solar/lunar and other planetary returns.
 * @conventions Follows TransitView.tsx's person-not-found/incomplete-moment/unknown-time gating; uses PeriodicTransitView.messages.ts for en/nl text via useMessages(); a recalculation keeps the earlier result, marked updating (#2111).
 * @exports PeriodicTransitView, bodyName, formatUtc, localizedSignName, signHouseLabel, contactRows, contactColumns, exactEventRows, exactEventColumns, stationRows, stationColumns
 */
import { DateField } from './primitives/DateField.js';
import { GlossaryText } from './GlossaryText.js';
import { personHref } from './route.js';
import { Select } from './primitives/Select.js';
import { useEffect, useMemo, useState } from 'react';
import { useEphemerisProvider } from './EphemerisProviderContext.js';
import type { Aspect } from '../astrology/aspects.js';
import { bodyByKey, bodyById } from '../astrology/bodies.js';
import { SIGNS } from '../astrology/signs.js';
import { bodyDisplayName, signDisplayName } from './astro-names.messages.js';
import { deriveExportFilename } from '../domain/export-filename.js';
import {
  computePeriodicTransitForecast,
  type PeriodicTransitForecast,
  type PeriodicTransitPeriods,
} from '../domain/periodic-transit.js';
import { computePlanetaryReturn, type PlanetaryReturnData } from '../domain/planetary-return.js';
import { composeFallbackText } from '../interpretation/compose.js';
import type { StationEvent } from '../astrology/stations.js';
import type { TransitAspectEvent } from '../astrology/transit-events.js';
import { civilFromJulianDay } from '../time/julian.js';
import { formatOrb, todayInputValue } from './format.js';
import { useMessages } from './messages.js';
import { usePersonCalculationSettings } from './person-calculation-settings.js';
import {
  chartRulerKeysOf,
  filterTransits,
  rankTransits,
  type TransitRuleContext,
} from '../astrology/transit-importance.js';
import { housesAreDefined } from '../domain/chart-compute.js';
import {
  EVERY_BODY_KEY,
  TransitFilterButton,
  TransitFilterStatus,
  TransitHeadingInfo,
  useTransitFilter,
} from './TransitFilterPanel.js';
import { Tabs, tabPanelProps } from './primitives/Tabs.js';
import { useLocale } from './locale.js';
import { periodicTransitViewMessages } from './PeriodicTransitView.messages.js';
import { PersonNotFound } from './PersonNotFound.js';
import { SortableTable, csvExportTable, useCsvExports, type CsvExportTable } from './SortableTable.js';
import { useStoreState } from './store-context.js';
import type { TableColumn } from './table-sort.js';
import type { BodyId, JulianDayUT } from '../ephemeris/types.js';
import type { CorpusPlacement, Locale } from '../interpretation/schema.js';
import { StatusMessage } from './primitives/StatusMessage.js';
import { useStableMoment } from './use-stable-moment.js';
import { PageHeader } from './PageHeader.js';
import { useCalculationBasisLine } from './calculation-basis.js';
import { DEFAULT_EXTENDED_SETTINGS } from '../chart/extended-settings.js';

type Load =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly personId: string; readonly data: PeriodicTransitForecast }
  | { readonly kind: 'error'; readonly personId: string; readonly message: string };

/** Module scope, so the derived value keeps one identity and an effect that lists `load` does not rerun each render. */
const LOADING: Load = { kind: 'loading' };

/**
 * The outer/social/personal planets a practitioner actually asks about for a return — unlike
 * solar/lunar, which already have their own always-on tiers above. Independent `Load` and effect
 * from the combined forecast above: this is the only tier driven by a user pick rather than
 * always-on, and that pick has to drive its own fetch rather than the combined one.
 */
const RETURN_BODY_KEYS = ['jupiter', 'saturn', 'mars', 'venus', 'mercury'] as const;
type ReturnBodyKey = (typeof RETURN_BODY_KEYS)[number];

type PlanetaryReturnLoad =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly data: PlanetaryReturnData }
  | { readonly kind: 'error'; readonly message: string };

/**
 * UTC civil date and time, to the minute — every timestamp here is a computed UT moment, not a
 * local one. Exported for `pdf-export-plan.ts` (#441): reused as-is for the PDF export's Forecast section.
 */
export function formatUtc(jd: JulianDayUT): string {
  const civil = civilFromJulianDay(jd);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${String(civil.year)}-${pad(civil.month)}-${pad(civil.day)} ${pad(civil.hour)}:${pad(civil.minute)} UT`;
}

function bodyKey(body: BodyId): string {
  return bodyById(body)?.key ?? String(body);
}

/** Exported for `pdf-export-plan.ts` (#441): reused as-is for the PDF export's Forecast section. */
export function bodyName(body: BodyId, locale: Locale): string {
  return bodyDisplayName(bodyKey(body), locale);
}

/** The `transit-aspect` fallback sentence (see file doc) for one transiting/natal pair. `composeFallbackText` already composes this mechanically in either locale — no corpus content needed. */
function transitAspectSentence(transiting: BodyId, natal: BodyId, aspectKey: string, locale: Locale): string {
  const placement: CorpusPlacement = {
    category: 'transit-aspect',
    aspect: aspectKey,
    transiting: bodyKey(transiting),
    natal: bodyKey(natal),
  };
  return composeFallbackText(placement, locale);
}

interface ContactRow {
  readonly key: string;
  readonly sentence: string;
  readonly transiting: string;
  readonly aspect: string;
  readonly natal: string;
  readonly orb: number;
  readonly applying: boolean;
}

/** Exported for `pdf-export-plan.ts` (#441): reused as-is for the PDF export's Forecast section. */
export function contactRows(aspects: readonly Aspect[], locale: Locale): readonly ContactRow[] {
  return aspects.map((aspect, index) => ({
    key: `${String(aspect.bodyA)}-${aspect.aspect.key}-${String(aspect.bodyB)}-${String(index)}`,
    sentence: transitAspectSentence(aspect.bodyA, aspect.bodyB, aspect.aspect.key, locale),
    transiting: bodyName(aspect.bodyA, locale),
    aspect: aspect.aspect.name,
    natal: bodyName(aspect.bodyB, locale),
    orb: aspect.orb,
    applying: aspect.applying,
  }));
}

/** Exported for `pdf-export-plan.ts` (#441): reused as-is for the PDF export's Forecast section. */
export function contactColumns(t: typeof periodicTransitViewMessages.en): readonly TableColumn<ContactRow>[] {
  return [
    { key: 'sentence', label: t.forecastLabel, valueOf: (row) => row.sentence },
    {
      key: 'orb',
      label: t.orbLabel,
      valueOf: (row) => row.orb,
      render: (row) => formatOrb(row.orb),
      align: 'end',
    },
    {
      key: 'applying',
      label: t.applyingLabel,
      valueOf: (row) => row.applying,
      render: (row) => (row.applying ? t.applying : t.separating),
    },
  ];
}

interface ExactEventRow {
  readonly key: string;
  readonly jd: JulianDayUT;
  readonly date: string;
  readonly sentence: string;
  readonly retrograde: boolean;
}

interface StationRow {
  readonly key: string;
  readonly jd: JulianDayUT;
  readonly date: string;
  readonly body: string;
  readonly direction: string;
}

/** Exported for `pdf-export-plan.ts` (#441): reused as-is for the PDF export's Forecast section. */
export function exactEventRows(
  events: readonly TransitAspectEvent[],
  t: typeof periodicTransitViewMessages.en,
  locale: Locale,
): readonly ExactEventRow[] {
  return events.map((event, index) => ({
    key: `${String(event.jd)}-${String(event.transitingBody)}-${String(event.natalBody)}-${String(index)}`,
    jd: event.jd,
    date: formatUtc(event.jd),
    sentence:
      transitAspectSentence(event.transitingBody, event.natalBody, event.aspect.key, locale) +
      (event.retrograde ? ` ${t.retrograde}` : ''),
    retrograde: event.retrograde,
  }));
}

/** Exported for `pdf-export-plan.ts` (#441): reused as-is for the PDF export's Forecast section. */
export function exactEventColumns(t: typeof periodicTransitViewMessages.en): readonly TableColumn<ExactEventRow>[] {
  return [
    {
      key: 'jd',
      label: t.exactLabel,
      valueOf: (row) => row.jd,
      render: (row) => row.date,
      align: 'start',
      wrapText: true,
    },
    { key: 'sentence', label: t.forecastLabel, valueOf: (row) => row.sentence },
  ];
}

/** Exported for `pdf-export-plan.ts` (#441): reused as-is for the PDF export's Forecast section. */
export function stationRows(
  stations: readonly StationEvent[],
  t: typeof periodicTransitViewMessages.en,
  locale: Locale,
): readonly StationRow[] {
  return stations.map((station, index) => ({
    key: `${String(station.jd)}-${String(station.body)}-${String(index)}`,
    jd: station.jd,
    date: formatUtc(station.jd),
    body: bodyName(station.body, locale),
    direction: station.direction === 'retrograde' ? t.turnsRetrograde : t.turnsDirect,
  }));
}

/** Exported for `pdf-export-plan.ts` (#441): reused as-is for the PDF export's Forecast section. */
export function stationColumns(t: typeof periodicTransitViewMessages.en): readonly TableColumn<StationRow>[] {
  return [
    { key: 'jd', label: t.exactLabel, valueOf: (row) => row.jd, render: (row) => row.date },
    { key: 'body', label: t.bodyLabel, valueOf: (row) => row.body },
    { key: 'direction', label: t.directionLabel, valueOf: (row) => row.direction },
  ];
}

/** Exported for `pdf-export-plan.ts` (#441): reused as-is for the PDF export's Forecast section. */
export function localizedSignName(sign: number, locale: Locale, t: typeof periodicTransitViewMessages.en): string {
  const name = SIGNS[sign]?.name;
  return name !== undefined ? signDisplayName(name, locale) : t.signFallback(String(sign));
}

/** Exported for `pdf-export-plan.ts` (#441): reused as-is for the PDF export's Forecast section. */
export function signHouseLabel(
  sign: number,
  house: number,
  locale: Locale,
  t: typeof periodicTransitViewMessages.en,
): string {
  return `${localizedSignName(sign, locale, t)}${t.houseSuffix(house)}`;
}

/** The periods the Forecast page offers as tabs (#1227): five, one more than the usual two to four (guidelines §5). */
const FORECAST_PERIODS = ['daily', 'weekly', 'monthly', 'yearly', 'returns'] as const;
type ForecastPeriod = (typeof FORECAST_PERIODS)[number];

function periodLabel(t: typeof periodicTransitViewMessages.en, key: ForecastPeriod): string {
  return {
    daily: t.dailyHeading,
    weekly: t.weeklyHeading,
    monthly: t.monthlyHeading,
    yearly: t.yearlyHeading,
    returns: t.planetaryReturnHeading,
  }[key];
}

export function PeriodicTransitView({ personId }: { personId: string }): React.JSX.Element {
  const state = useStoreState();
  const person = state.people.get(personId);
  const personMoment = useStableMoment(person?.moment);
  const t = useMessages(periodicTransitViewMessages);
  const [locale] = useLocale();
  const [asOf, setAsOf] = useState(todayInputValue);
  // One period shows at a time (#1227): the tab row replaces the stack of five sections.
  const [period, setPeriod] = useState<ForecastPeriod>('daily');
  const { provider } = useEphemerisProvider();
  const [loadState, setLoad] = useState<Load>(LOADING);
  // A result from another person is never shown: it reads as loading, whatever the parent's `key` does (#2111).
  const load: Load = loadState.kind !== 'loading' && loadState.personId !== personId ? LOADING : loadState;
  const [refreshing, setRefreshing] = useState(false);
  const { rulership, settings: personSettings } = usePersonCalculationSettings(personId);
  // The forecast is calculated with the engine defaults; the person's rulers only pick the chart rulers it flags.
  const basisLine = useCalculationBasisLine(DEFAULT_EXTENDED_SETTINGS, rulership);
  const natal = load.kind === 'ready' ? load.data.natal : undefined;
  const rules = useMemo<TransitRuleContext>(
    () => ({
      everyBodyKey: EVERY_BODY_KEY,
      context: 'yearly',
      chartRulerKeys:
        natal !== undefined && housesAreDefined(natal.houses)
          ? chartRulerKeysOf(natal.houses.ascendant, rulership)
          : undefined,
    }),
    [natal, rulership],
  );
  const [filter, setFilter, applyFilterForThisViewOnly] = useTransitFilter(rules);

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
        // Noon for the daily anchor, same reasoning as TransitView.tsx: a date picker names a
        // day, not a moment. The monthly window is the calendar month the "as of" date falls
        // in, from its first midnight to the first midnight of the following month.
        const dayJd = await provider.julianDayFromUtc(targetDate.year, targetDate.month, targetDate.day, 12, 0, 0);
        const nextMonth = targetDate.month === 12 ? 1 : targetDate.month + 1;
        const nextMonthYear = targetDate.month === 12 ? targetDate.year + 1 : targetDate.year;
        const [monthFromJd, monthToJd] = await Promise.all([
          provider.julianDayFromUtc(targetDate.year, targetDate.month, 1, 0, 0, 0),
          provider.julianDayFromUtc(nextMonthYear, nextMonth, 1, 0, 0, 0),
        ]);
        const periods: PeriodicTransitPeriods = { dayJd, monthFromJd, monthToJd, year: targetDate.year };
        const data = await computePeriodicTransitForecast(moment, periods, provider, {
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
  }, [personId, personMoment, provider, targetDate, personSettings.polarMc]);

  const [returnBodyKey, setReturnBodyKey] = useState<ReturnBodyKey>('jupiter');
  const [returnLoad, setReturnLoad] = useState<PlanetaryReturnLoad>({ kind: 'idle' });

  useEffect(() => {
    if (personMoment === undefined || provider === undefined || targetDate === undefined) {
      setReturnLoad({ kind: 'idle' });
      return undefined;
    }
    const moment = personMoment;
    const body = bodyByKey(returnBodyKey);
    if (body === undefined) {
      setReturnLoad({ kind: 'idle' });
      return undefined;
    }
    const effect = { cancelled: false };
    setReturnLoad({ kind: 'loading' });

    void (async () => {
      try {
        const searchFromJd = await provider.julianDayFromUtc(
          targetDate.year,
          targetDate.month,
          targetDate.day,
          12,
          0,
          0,
        );
        const data = await computePlanetaryReturn(moment, body.id, searchFromJd, provider, {
          ...(personSettings.polarMc === undefined ? {} : { polarMc: personSettings.polarMc }),
        });
        if (!effect.cancelled) setReturnLoad({ kind: 'ready', data });
      } catch (error) {
        if (!effect.cancelled)
          setReturnLoad({ kind: 'error', message: error instanceof Error ? error.message : String(error) });
      }
    })();

    return () => {
      effect.cancelled = true;
    };
  }, [personMoment, provider, targetDate, returnBodyKey, personSettings.polarMc]);

  const data = load.kind === 'ready' ? load.data : undefined;
  const returnAscendantSign = data !== undefined ? Math.floor((data.yearly.solarReturn.houses.cusps[1] ?? 0) / 30) : 0;
  const demibirthdayAscendantSign =
    data !== undefined ? Math.floor((data.yearly.demibirthday.houses.cusps[1] ?? 0) / 30) : 0;
  const progressedLunarReturnAscendantSign =
    data !== undefined ? Math.floor((data.monthly.progressedLunarReturn.houses.cusps[1] ?? 0) / 30) : 0;
  const returnData = returnLoad.kind === 'ready' ? returnLoad.data : undefined;
  // The return and progressed-return contacts share one filter and count. The daily Moon's own
  // aspects are left out: that section is about the Moon, which the default rules treat as background.
  const shownOf = (contacts: readonly Aspect[]): readonly Aspect[] =>
    rankTransits(filterTransits(contacts, filter), filter, rules.chartRulerKeys);
  const filteredContactLists: readonly (readonly Aspect[])[] =
    data === undefined
      ? []
      : [
          ...data.weekly.lunarReturns.returns.map((lunarReturn) => lunarReturn.contacts),
          data.monthly.progressedLunarReturn.contacts,
          data.yearly.solarReturn.contacts,
          data.yearly.demibirthday.contacts,
          ...(returnData === undefined ? [] : [returnData.contacts]),
        ];
  const contactsTotal = filteredContactLists.reduce((sum, list) => sum + list.length, 0);
  const contactsShown = filteredContactLists.reduce((sum, list) => sum + shownOf(list).length, 0);
  const planetaryReturnAscendantSign =
    returnData !== undefined ? Math.floor((returnData.houses.cusps[1] ?? 0) / 30) : 0;

  // Every table on the forecast, as CSVs in the page header (#887), in source order: the contacts as computed,
  // with only the filter applied, not ranked. The screen's own tables keep their on-screen ranking.
  const sourceOf = (contacts: readonly Aspect[]): readonly Aspect[] => filterTransits(contacts, filter);
  const exportTables: readonly CsvExportTable[] | undefined =
    data === undefined || person === undefined
      ? undefined
      : [
          ...(data.daily.moonAspects.length > 0
            ? [
                csvExportTable(
                  'daily-moon',
                  t.moonAspectsCaption,
                  deriveExportFilename(person.displayName, 'forecast-daily-moon', 'csv'),
                  contactColumns(t),
                  contactRows(data.daily.moonAspects, locale),
                ),
              ]
            : []),
          ...(data.daily.exactToday.length > 0
            ? [
                csvExportTable(
                  'daily-exact',
                  t.exactTodayCaption,
                  deriveExportFilename(person.displayName, 'forecast-daily-exact', 'csv'),
                  exactEventColumns(t),
                  exactEventRows(data.daily.exactToday, t, locale),
                ),
              ]
            : []),
          ...(data.daily.stationsToday.length > 0
            ? [
                csvExportTable(
                  'daily-stations',
                  t.stationsTodayCaption,
                  deriveExportFilename(person.displayName, 'forecast-daily-stations', 'csv'),
                  stationColumns(t),
                  stationRows(data.daily.stationsToday, t, locale),
                ),
              ]
            : []),
          ...(data.weekly.events.length > 0
            ? [
                csvExportTable(
                  'weekly-exact',
                  t.exactThisWeekCaption,
                  deriveExportFilename(person.displayName, 'forecast-weekly', 'csv'),
                  exactEventColumns(t),
                  exactEventRows(data.weekly.events, t, locale),
                ),
              ]
            : []),
          ...data.weekly.lunarReturns.returns.flatMap((lunarReturn, index) =>
            sourceOf(lunarReturn.contacts).length > 0
              ? [
                  csvExportTable(
                    `weekly-lunar-return-${String(index)}`,
                    t.lunarReturnContactsCaption,
                    deriveExportFilename(person.displayName, `forecast-weekly-lunar-return-${String(index)}`, 'csv'),
                    contactColumns(t),
                    contactRows(sourceOf(lunarReturn.contacts), locale),
                  ),
                ]
              : [],
          ),
          ...(data.monthly.events.length > 0
            ? [
                csvExportTable(
                  'monthly-exact',
                  t.exactThisMonthCaption,
                  deriveExportFilename(person.displayName, 'forecast-monthly', 'csv'),
                  exactEventColumns(t),
                  exactEventRows(data.monthly.events, t, locale),
                ),
              ]
            : []),
          ...(sourceOf(data.monthly.progressedLunarReturn.contacts).length > 0
            ? [
                csvExportTable(
                  'monthly-progressed-lunar-return',
                  t.progressedLunarReturnContactsCaption,
                  deriveExportFilename(person.displayName, 'forecast-monthly-progressed-lunar-return', 'csv'),
                  contactColumns(t),
                  contactRows(sourceOf(data.monthly.progressedLunarReturn.contacts), locale),
                ),
              ]
            : []),
          ...(sourceOf(data.yearly.solarReturn.contacts).length > 0
            ? [
                csvExportTable(
                  'yearly-solar-return',
                  t.solarReturnContactsCaption,
                  deriveExportFilename(person.displayName, 'forecast-yearly-return', 'csv'),
                  contactColumns(t),
                  contactRows(sourceOf(data.yearly.solarReturn.contacts), locale),
                ),
              ]
            : []),
          ...(sourceOf(data.yearly.demibirthday.contacts).length > 0
            ? [
                csvExportTable(
                  'yearly-demibirthday',
                  t.demibirthdayContactsCaption,
                  deriveExportFilename(person.displayName, 'forecast-yearly-demibirthday', 'csv'),
                  contactColumns(t),
                  contactRows(sourceOf(data.yearly.demibirthday.contacts), locale),
                ),
              ]
            : []),
          ...(returnData !== undefined && sourceOf(returnData.contacts).length > 0
            ? [
                csvExportTable(
                  'planetary-return',
                  t.planetaryReturnContactsCaption,
                  deriveExportFilename(person.displayName, 'forecast-planetary-return', 'csv'),
                  contactColumns(t),
                  contactRows(sourceOf(returnData.contacts), locale),
                ),
              ]
            : []),
        ];
  useCsvExports(exportTables);

  if (person === undefined) {
    return <PersonNotFound />;
  }

  if (person.moment === undefined) {
    return (
      <main className="shell">
        <PageHeader headingLevel={2} title={t.forecastFallback} />
        <p>
          {t.notCompleteForecast(person.displayName || t.thisPerson)}{' '}
          <a href={personHref(personId)}>{t.personPageLink}</a>.
        </p>
      </main>
    );
  }

  if (person.timeAccuracy === 'unknown') {
    return (
      <main className="shell">
        <PageHeader headingLevel={2} title={t.forecastFallback} />
        <p>
          <GlossaryText text={t.needsKnownTime(person.displayName || t.thisPerson)} />
        </p>
      </main>
    );
  }

  return (
    <main className="shell shell--wide-text">
      <PageHeader
        headingLevel={2}
        compactActions
        title={person.displayName ? t.heading(person.displayName) : t.forecastFallback}
        titleAside={
          data === undefined ? undefined : (
            <TransitHeadingInfo
              intro={t.hint(person.displayName || t.thisFallback)}
              label={t.hintInfoLabel}
              filter={filter}
              rules={rules}
              shown={contactsShown}
              total={contactsTotal}
            />
          )
        }
        basis={basisLine}
      >
        {/* The as-of date, the transit filter button and Export sit in the heading row, to the right (#1227, owner review 2026-11-07). */}
        <DateField label={t.asOfLabel} value={asOf} onChange={setAsOf} />
        {data !== undefined && (
          <TransitFilterButton
            filter={filter}
            rules={rules}
            onApply={applyFilterForThisViewOnly}
            onApplyAsDefault={setFilter}
            locale={locale}
          />
        )}
      </PageHeader>

      {data !== undefined && (
        <TransitFilterStatus
          filter={filter}
          rules={rules}
          onChange={setFilter}
          shown={contactsShown}
          total={contactsTotal}
          emptyOnly
        />
      )}

      {/* The result region: busy while the forecast (re)calculates, as the Astrocartography map is. */}
      <div aria-busy={load.kind === 'loading' || refreshing}>
        {refreshing && load.kind === 'ready' && <StatusMessage kind="updating">{t.updating}</StatusMessage>}
        {load.kind === 'loading' && <StatusMessage kind="loading">{t.calculating}</StatusMessage>}

        {load.kind === 'error' && <StatusMessage kind="error">{t.error(load.message)}</StatusMessage>}

        {data !== undefined && (
          <>
            {/* Five tabs above 40rem, the same labelled Select as the section frame at 40rem and below (#1227, owner decision 2026-11-07). */}
            <div className="period-tabs">
              <Tabs
                idBase="forecast-period"
                label={t.periodTablist}
                items={FORECAST_PERIODS.map((key) => ({ key, label: periodLabel(t, key) }))}
                active={period}
                onSelect={setPeriod}
              />
            </div>
            <div className="period-select">
              <div className="chart-view-select">
                <Select
                  label={t.periodTablist}
                  value={period}
                  options={FORECAST_PERIODS.map((key) => ({ value: key, label: periodLabel(t, key) }))}
                  onChange={(value) => {
                    const next = FORECAST_PERIODS.find((key) => key === value);
                    if (next !== undefined) setPeriod(next);
                  }}
                />
              </div>
            </div>
            <div {...tabPanelProps('forecast-period', period)}>
              {period === 'daily' && (
                <section>
                  <h2>{t.dailyHeading}</h2>
                  <p>
                    {t.moonInLabel} {signHouseLabel(data.daily.moon.sign, data.daily.moon.house, locale, t)}
                    {data.daily.moon.position.retrograde ? ` ${t.retrograde}` : ''}.
                  </p>
                  {data.daily.moonAspects.length > 0 && (
                    <SortableTable
                      caption={t.moonAspectsCaption}
                      columns={contactColumns(t)}
                      rows={contactRows(data.daily.moonAspects, locale)}
                      getRowKey={(row) => row.key}
                      downloadFilename={deriveExportFilename(person.displayName, 'forecast-daily-moon', 'csv')}
                    />
                  )}
                  {data.daily.exactToday.length > 0 && (
                    <SortableTable
                      caption={t.exactTodayCaption}
                      columns={exactEventColumns(t)}
                      rows={exactEventRows(data.daily.exactToday, t, locale)}
                      getRowKey={(row) => row.key}
                      downloadFilename={deriveExportFilename(person.displayName, 'forecast-daily-exact', 'csv')}
                    />
                  )}
                  {data.daily.stationsToday.length > 0 && (
                    <SortableTable
                      caption={t.stationsTodayCaption}
                      columns={stationColumns(t)}
                      rows={stationRows(data.daily.stationsToday, t, locale)}
                      getRowKey={(row) => row.key}
                      downloadFilename={deriveExportFilename(person.displayName, 'forecast-daily-stations', 'csv')}
                    />
                  )}
                </section>
              )}

              {period === 'weekly' && (
                <section>
                  <h2>{t.weeklyHeading}</h2>
                  <p className="hint">
                    {formatUtc(data.weekly.fromJd)} &ndash; {formatUtc(data.weekly.toJd)}
                  </p>
                  {data.weekly.events.length > 0 ? (
                    <SortableTable
                      caption={t.exactThisWeekCaption}
                      columns={exactEventColumns(t)}
                      rows={exactEventRows(data.weekly.events, t, locale)}
                      getRowKey={(row) => row.key}
                      downloadFilename={deriveExportFilename(person.displayName, 'forecast-weekly', 'csv')}
                    />
                  ) : (
                    <p>
                      <GlossaryText text={t.noAspectsWeek} />
                    </p>
                  )}
                  {data.weekly.lunarReturns.returns.length > 0 ? (
                    data.weekly.lunarReturns.returns.map((lunarReturn, index) => {
                      const ascendantSign = Math.floor((lunarReturn.houses.cusps[1] ?? 0) / 30);
                      return (
                        <div key={`${String(lunarReturn.returnJd)}-${String(index)}`}>
                          <p>
                            <GlossaryText
                              text={t.lunarReturnSentence(
                                formatUtc(lunarReturn.returnJd),
                                localizedSignName(ascendantSign, locale, t),
                              )}
                            />
                          </p>
                          {shownOf(lunarReturn.contacts).length > 0 && (
                            <SortableTable
                              caption={t.lunarReturnContactsCaption}
                              columns={contactColumns(t)}
                              rows={contactRows(shownOf(lunarReturn.contacts), locale)}
                              getRowKey={(row) => row.key}
                              downloadFilename={deriveExportFilename(
                                person.displayName,
                                `forecast-weekly-lunar-return-${String(index)}`,
                                'csv',
                              )}
                            />
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <p>
                      <GlossaryText text={t.noLunarReturnWeek} />
                    </p>
                  )}
                </section>
              )}

              {period === 'monthly' && (
                <section>
                  <h2>{t.monthlyHeading}</h2>
                  <p>
                    <GlossaryText
                      text={t.sunInThisMonth(
                        signHouseLabel(data.monthly.sun.sign, data.monthly.sun.house, locale, t),
                        formatUtc(data.monthly.fromJd),
                        formatUtc(data.monthly.toJd),
                      )}
                    />
                  </p>
                  {data.monthly.events.length > 0 ? (
                    <SortableTable
                      caption={t.exactThisMonthCaption}
                      columns={exactEventColumns(t)}
                      rows={exactEventRows(data.monthly.events, t, locale)}
                      getRowKey={(row) => row.key}
                      downloadFilename={deriveExportFilename(person.displayName, 'forecast-monthly', 'csv')}
                    />
                  ) : (
                    <p>
                      <GlossaryText text={t.noAspectsMonth} />
                    </p>
                  )}
                  <p>
                    {t.progressedLunarReturnSentence(
                      formatUtc(data.monthly.progressedLunarReturn.returnJd),
                      localizedSignName(progressedLunarReturnAscendantSign, locale, t),
                    )}
                  </p>
                  {shownOf(data.monthly.progressedLunarReturn.contacts).length > 0 && (
                    <SortableTable
                      caption={t.progressedLunarReturnContactsCaption}
                      columns={contactColumns(t)}
                      rows={contactRows(shownOf(data.monthly.progressedLunarReturn.contacts), locale)}
                      getRowKey={(row) => row.key}
                      downloadFilename={deriveExportFilename(
                        person.displayName,
                        'forecast-monthly-progressed-lunar-return',
                        'csv',
                      )}
                    />
                  )}
                </section>
              )}

              {period === 'yearly' && (
                <section>
                  <h2>{t.yearlyHeading}</h2>
                  <p>
                    <GlossaryText
                      text={t.solarReturnSentence(
                        String(data.yearly.solarReturn.year),
                        formatUtc(data.yearly.solarReturn.returnJd),
                        localizedSignName(returnAscendantSign, locale, t),
                      )}
                    />
                  </p>
                  {shownOf(data.yearly.solarReturn.contacts).length > 0 && (
                    <SortableTable
                      caption={t.solarReturnContactsCaption}
                      columns={contactColumns(t)}
                      rows={contactRows(shownOf(data.yearly.solarReturn.contacts), locale)}
                      getRowKey={(row) => row.key}
                      downloadFilename={deriveExportFilename(person.displayName, 'forecast-yearly-return', 'csv')}
                    />
                  )}
                  <p>
                    <GlossaryText
                      text={t.demibirthdaySentence(
                        String(data.yearly.demibirthday.year),
                        formatUtc(data.yearly.demibirthday.demibirthdayJd),
                        localizedSignName(demibirthdayAscendantSign, locale, t),
                      )}
                    />
                  </p>
                  {shownOf(data.yearly.demibirthday.contacts).length > 0 && (
                    <SortableTable
                      caption={t.demibirthdayContactsCaption}
                      columns={contactColumns(t)}
                      rows={contactRows(shownOf(data.yearly.demibirthday.contacts), locale)}
                      getRowKey={(row) => row.key}
                      downloadFilename={deriveExportFilename(person.displayName, 'forecast-yearly-demibirthday', 'csv')}
                    />
                  )}
                </section>
              )}

              {period === 'returns' && (
                <section>
                  <h2>{t.planetaryReturnHeading}</h2>
                  <p className="hint">
                    <GlossaryText text={t.planetaryReturnHint} />
                  </p>
                  <div className="field-grid">
                    <Select
                      label={t.bodyLabel}
                      value={returnBodyKey}
                      options={RETURN_BODY_KEYS.map((key) => ({ value: key, label: bodyDisplayName(key, locale) }))}
                      onChange={(value) => {
                        setReturnBodyKey(value as ReturnBodyKey);
                      }}
                    />
                  </div>

                  {/* The result region: busy while the planetary return (re)calculates, as the Astrocartography map is. */}
                  <div aria-busy={returnLoad.kind === 'loading'}>
                    {returnLoad.kind === 'loading' && <StatusMessage kind="loading">{t.calculating}</StatusMessage>}
                    {returnLoad.kind === 'error' && (
                      <StatusMessage kind="error">{t.error(returnLoad.message)}</StatusMessage>
                    )}
                    {returnData !== undefined && (
                      <>
                        <p>
                          <GlossaryText
                            text={t.planetaryReturnSentence(
                              bodyDisplayName(returnBodyKey, locale),
                              formatUtc(returnData.returnJd),
                              localizedSignName(planetaryReturnAscendantSign, locale, t),
                            )}
                          />
                        </p>
                        {shownOf(returnData.contacts).length > 0 && (
                          <SortableTable
                            caption={t.planetaryReturnContactsCaption}
                            columns={contactColumns(t)}
                            rows={contactRows(shownOf(returnData.contacts), locale)}
                            getRowKey={(row) => row.key}
                            downloadFilename={deriveExportFilename(
                              person.displayName,
                              'forecast-planetary-return',
                              'csv',
                            )}
                          />
                        )}
                      </>
                    )}
                  </div>
                </section>
              )}
            </div>
          </>
        )}
      </div>
    </main>
  );
}
