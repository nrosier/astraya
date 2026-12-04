/**
 * The solar and lunar return charts on the Charts page.
 *
 * A return is a complete chart cast for one moment, so it is shown by `ChartDataView` like every other chart
 * type (wheel, shape, and the tables). What a natal chart does not have is the pair of inputs picked here, the
 * year (solar) or the date to search from (lunar) and where the chart is cast, and a table of the return's
 * contacts to the natal chart, shown under the chart.
 */
/**
 * @module ReturnView
 * @purpose Solar and lunar return chart screens: picks the return moment/casting place, computes the return chart, and shows it via ChartDataView plus natal contacts.
 * @conventions Gated for incomplete/unknown-time birth records like other person-scoped views; uses ReturnView.messages.ts for en/nl text via useMessages().
 * @exports ReturnView
 */
import { ChoiceGroup } from './primitives/ChoiceGroup.js';
import { GlossaryText } from './GlossaryText.js';
import { DateField } from './primitives/DateField.js';
import { LifeEventPicker } from './LifeEventPicker.js';
import { lifeEventPickerMessages } from './LifeEventPicker.messages.js';
import { returnInForceAtEvent } from '../domain/life-event-return.js';
import type { LifeEvent } from '../domain/life-events.js';
import { NumberField } from './primitives/NumberField.js';
import { useEffect, useMemo, useState } from 'react';
import { useEphemerisProvider } from './EphemerisProviderContext.js';
import { computeLunarReturnChart, computeSolarReturnChart, type ReturnChartData } from '../domain/return-chart.js';
import { crossAspectRows, type AspectRow } from '../domain/chart-tables.js';
import { deriveExportFilename } from '../domain/export-filename.js';
import { housesAreDefined } from '../domain/chart-compute.js';
import { aspectDisplayName, bodyDisplayName } from './astro-names.messages.js';
import { ChartDataView, PdfCreatorLink, pdfCreatorHref, type ChartOverlayContext } from './ChartView.js';
import { ChartTypeSelector, changeChartView } from './ChartTypeSelector.js';
import { useCalculationBasisLine } from './calculation-basis.js';
import { type ChartViewKind } from './chart-sections.js';
import { chartHref, personHref } from './route.js';
import { formatOrb, todayInputValue } from './format.js';
import { useLocale } from './locale.js';
import { useMessages } from './messages.js';
import { PersonNotFound } from './PersonNotFound.js';
import { returnViewMessages } from './ReturnView.messages.js';
import { toChartCalculationOptions } from '../chart/extended-settings.js';
import { usePersonCalculationSettings } from './person-calculation-settings.js';
import { UnreadableSettingsNotice } from './UnreadableSettingsNotice.js';
import { SortableTable, csvExportTable, useCsvExports } from './SortableTable.js';
import { useStoreState } from './store-context.js';
import { formatUtc } from './void-of-course-text.js';
import type { ChartData } from '../domain/chart-compute.js';
import type { GeoPosition } from '../ephemeris/types.js';
import type { Locale } from '../interpretation/schema.js';
import type { TableColumn } from './table-sort.js';
import { StatusMessage } from './primitives/StatusMessage.js';
import { useStableBy, useStableMoment } from './use-stable-moment.js';
import { MIN_EPHEMERIS_YEAR } from './year-range.js';
import { basisEditFor } from './basis-edit-link.js';
import { PageHeader } from './PageHeader.js';
import { ChartHelpTooltip } from './ChartHelpTooltip.js';

type Load =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly data: ChartData; readonly result: ReturnChartData }
  | { readonly kind: 'error'; readonly message: string };

const MIN_YEAR = MIN_EPHEMERIS_YEAR;
const MAX_YEAR = 2200;

function parseCoordinate(value: string, min: number, max: number): number | undefined {
  if (value.trim() === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= min && parsed <= max ? parsed : undefined;
}

function contactColumns(t: typeof returnViewMessages.en, locale: Locale): readonly TableColumn<AspectRow>[] {
  return [
    {
      key: 'bodyAName',
      label: t.returnColumn,
      valueOf: (row) => row.bodyAName,
      render: (row) => bodyDisplayName(row.bodyAKey, locale),
    },
    {
      key: 'aspect',
      label: t.aspectLabel,
      labelHelp: 'aspect',
      valueOf: (row) => row.aspect,
      render: (row) => aspectDisplayName(row.aspectKey, locale),
    },
    {
      key: 'bodyBName',
      label: t.natalColumn,
      valueOf: (row) => row.bodyBName,
      render: (row) => bodyDisplayName(row.bodyBKey, locale),
    },
    { key: 'orb', label: t.orbLabel, valueOf: (row) => row.orb, render: (row) => formatOrb(row.orb) },
    {
      key: 'applying',
      label: t.applyingLabel,
      valueOf: (row) => row.applying,
      render: (row) => (row.applying ? t.applying : t.separating),
    },
  ];
}

export function ReturnView({
  personId,
  kind,
  view,
}: {
  personId: string;
  kind: 'solar-return' | 'lunar-return';
  view?: ChartViewKind | undefined;
}): React.JSX.Element {
  const state = useStoreState();
  const person = state.people.get(personId);
  const personMoment = useStableMoment(person?.moment);
  // The person's chosen fixed stars (#860), as the natal chart reads them.
  const fixedStars = useStableBy(person?.fixedStars, (stars) => JSON.stringify(stars ?? []));
  const t = useMessages(returnViewMessages);
  const pickerT = useMessages(lifeEventPickerMessages);
  const [pickError, setPickError] = useState<string | undefined>(undefined);
  const [locale] = useLocale();
  const {
    settings: settings,
    unreadable: settingsUnreadable,
    setSettings: setSettings,
    rulership,
    source: settingsSource,
    rulershipSource,
  } = usePersonCalculationSettings(personId);
  const basisEdit = basisEditFor(personId, { source: settingsSource, rulershipSource });
  const basisLine = useCalculationBasisLine(settings, rulership);
  const { provider } = useEphemerisProvider();
  const solar = kind === 'solar-return';

  const [year, setYear] = useState(() => todayInputValue().slice(0, 4));
  const [fromDate, setFromDate] = useState(todayInputValue);
  const [otherPlace, setOtherPlace] = useState(false);
  const [lat, setLat] = useState('');
  const [lon, setLon] = useState('');
  const [load, setLoad] = useState<Load>({ kind: 'idle' });

  const yearNumber = Number.parseInt(year, 10);
  const yearValid = Number.isInteger(yearNumber) && yearNumber >= MIN_YEAR && yearNumber <= MAX_YEAR;
  const fromJdParts = useMemo(() => {
    const [y, m, d] = fromDate.split('-').map(Number);
    return y !== undefined && m !== undefined && d !== undefined && !Number.isNaN(y + m + d)
      ? { year: y, month: m, day: d }
      : undefined;
  }, [fromDate]);
  const inputValid = solar ? yearValid : fromJdParts !== undefined;

  const latitude = parseCoordinate(lat, -90, 90);
  const longitude = parseCoordinate(lon, -180, 180);
  const place: GeoPosition | undefined = useMemo(
    () =>
      otherPlace && latitude !== undefined && longitude !== undefined
        ? { latitude, longitude, altitude: 0 }
        : undefined,
    [otherPlace, latitude, longitude],
  );
  const placeInvalid = otherPlace && place === undefined;

  useEffect(() => {
    if (personMoment === undefined || provider === undefined || settingsUnreadable || !inputValid || placeInvalid) {
      setLoad({ kind: 'idle' });
      return undefined;
    }
    const moment = personMoment;
    const effect = { cancelled: false };
    setLoad({ kind: 'loading' });

    void (async () => {
      try {
        const options = {
          ...toChartCalculationOptions(settings),
          rulership,
          ...(place === undefined ? {} : { place }),
          ...(fixedStars === undefined ? {} : { fixedStars }),
        };
        const result = solar
          ? await computeSolarReturnChart(moment, yearNumber, provider, options)
          : await computeLunarReturnChart(
              moment,
              await provider.julianDay(fromJdParts?.year ?? 0, fromJdParts?.month ?? 1, fromJdParts?.day ?? 1, 0),
              provider,
              options,
            );
        if (!effect.cancelled) setLoad({ kind: 'ready', data: result.chart, result });
      } catch (error) {
        if (!effect.cancelled)
          setLoad({ kind: 'error', message: error instanceof Error ? error.message : String(error) });
      }
    })();

    return () => {
      effect.cancelled = true;
    };
  }, [
    settingsUnreadable,
    personMoment,
    provider,
    solar,
    yearNumber,
    fromJdParts,
    place,
    placeInvalid,
    inputValid,
    rulership,
    settings,
    fixedStars,
  ]);

  // Picking a life event selects the return in force at it: the last return at or before the event (#1399).
  const pickEvent = (event: LifeEvent): void => {
    if (personMoment === undefined || provider === undefined) return;
    setPickError(undefined);
    returnInForceAtEvent(kind, event, personMoment, provider).then(
      (found) => {
        if (solar) setYear(String(found.year));
        else setFromDate(found.utcDate);
      },
      (error: unknown) => {
        setPickError(pickerT.returnError(error instanceof Error ? error.message : String(error)));
      },
    );
  };

  const baseLabel = solar ? t.solarLabel(year) : t.lunarLabel;
  const label =
    place === undefined
      ? baseLabel
      : `${baseLabel}, ${t.castFor(`${String(place.latitude)}, ${String(place.longitude)}`)}`;
  // Memoised: a new array each render (a change of section re-renders this screen) would redraw the wheel and drop a selection.
  const metaLines = useMemo(() => [label], [label]);
  const contacts = useMemo(() => (load.kind === 'ready' ? crossAspectRows(load.result.contacts) : []), [load]);

  // Memoised (#1333): a new object each render reruns the overlay effect and drops the wheel selection, as on the natal chart.
  const personName = person?.displayName;
  const overlayLabel = personName ? `${personName} — ${label}` : label;
  const overlayContext = useMemo(
    (): ChartOverlayContext | undefined =>
      provider === undefined || personMoment === undefined
        ? undefined
        : {
            moment: personMoment,
            provider,
            baseLabel: overlayLabel,
            options: {
              ...toChartCalculationOptions(settings),
              rulership,
              ...(fixedStars === undefined ? {} : { fixedStars }),
            },
          },
    [provider, personMoment, overlayLabel, settings, rulership, fixedStars],
  );

  // Memoised (#1333): the wheel's overlay effect depends on `load`, so a new object each render would drop the selection.
  const chartLoad = useMemo((): React.ComponentProps<typeof ChartDataView>['load'] => {
    if (load.kind === 'ready') return { kind: 'ready', data: load.data };
    // Never drawn while idle: the chart is only rendered once a calculation has started.
    return load.kind === 'idle' ? { kind: 'loading' } : load;
  }, [load]);

  // The contacts table's CSV, offered in the page header (#887).
  useCsvExports(
    load.kind === 'ready' && person !== undefined
      ? [
          csvExportTable(
            'contacts',
            t.contactsCaption,
            deriveExportFilename(person.displayName, `${kind}-contacts`, 'csv'),
            contactColumns(t, locale),
            contacts,
          ),
        ]
      : undefined,
  );

  if (person === undefined) {
    return <PersonNotFound />;
  }

  if (settingsUnreadable) {
    return <UnreadableSettingsNotice name={person.displayName || ''} />;
  }

  const fallback = solar ? t.solarHeadingFallback : t.lunarHeadingFallback;
  if (person.moment === undefined || person.timeAccuracy === 'unknown') {
    return (
      <main className="shell">
        <PageHeader title={fallback} titleTerm="solarReturn" variant="return" />
        <p>
          {t.needsCompleteRecord(person.displayName || t.thisPerson)}{' '}
          <a href={personHref(personId)}>{t.personPageLink}</a>.
        </p>
      </main>
    );
  }

  const heading = person.displayName ? (solar ? t.solarHeading : t.lunarHeading)(person.displayName) : fallback;
  const displayName = person.displayName ? `${person.displayName} — ${label}` : label;

  // The page's one export (#915): the PDF creator, opened on this person, this return chart and the view on screen.
  const creatorHref = pdfCreatorHref(personId, kind, view ?? 'wheel');

  return (
    <main className="shell shell--wide">
      <PageHeader
        title={heading}
        titleTerm="solarReturn"
        titleAside={<ChartHelpTooltip explanation={solar ? t.solarHint : t.lunarHint} />}
        basis={basisLine}
        {...basisEdit}
        variant="return"
      >
        <PdfCreatorLink href={creatorHref} />
      </PageHeader>
      <ChartTypeSelector personId={personId} type={kind} view={view} />
      {/* The result region: busy while the return (re)calculates, as the Astrocartography map is. */}
      <div aria-busy={load.kind === 'loading'}>
        {load.kind === 'loading' && <StatusMessage kind="loading">{t.calculating}</StatusMessage>}

        {load.kind !== 'idle' && (
          <ChartDataView
            wheelHint={false}
            personId={personId}
            chartType={kind}
            load={chartLoad}
            displayName={displayName}
            showHouses
            metaLines={metaLines}
            rulership={rulership}
            extendedSettings={settings}
            onExtendedSettingsChange={setSettings}
            settingsProvider={provider}
            view={view ?? 'wheel'}
            onViewChange={(next) => {
              changeChartView(personId, kind, next);
            }}
            buildViewHref={(next) => chartHref(personId, next, kind)}
            overlayContext={overlayContext}
          />
        )}

        {load.kind === 'ready' && !housesAreDefined(load.data.houses) && (
          <StatusMessage kind="error">
            <GlossaryText text={t.housesUndefined} />
          </StatusMessage>
        )}
      </div>

      {/* Below the wheel and the Selection card (#1013): the inputs never push the chart down. */}

      <div className="field-grid">
        {solar ? (
          <NumberField label={t.yearLabel} min={MIN_YEAR} max={MAX_YEAR} value={year} onChange={setYear} />
        ) : (
          <DateField label={t.fromDateLabel} value={fromDate} onChange={setFromDate} />
        )}
        <LifeEventPicker events={person.lifeEvents} onPick={pickEvent} />
      </div>
      {pickError !== undefined && <StatusMessage kind="error">{pickError}</StatusMessage>}
      {!inputValid && <StatusMessage kind="error">{solar ? t.invalidYear : t.invalidDate}</StatusMessage>}

      <fieldset className="field-group">
        <legend>{t.placeLegend}</legend>
        <p className="hint">
          <GlossaryText text={t.placeHint} />
        </p>
        <ChoiceGroup
          label={t.placeLegend}
          value={otherPlace ? 'other' : 'birth'}
          options={[
            { value: 'birth', label: t.placeBirth },
            { value: 'other', label: t.placeOther },
          ]}
          onChange={(value) => {
            setOtherPlace(value === 'other');
          }}
        />
        {otherPlace && (
          <div className="field-grid">
            <NumberField label={t.latitudeLabel} step="any" min={-90} max={90} value={lat} onChange={setLat} />
            <NumberField label={t.longitudeLabel} step="any" min={-180} max={180} value={lon} onChange={setLon} />
          </div>
        )}
        {placeInvalid && lat !== '' && lon !== '' && <StatusMessage kind="error">{t.invalidPlace}</StatusMessage>}
      </fieldset>

      {load.kind === 'ready' && (
        <StatusMessage kind="loading">{t.returnMoment(formatUtc(load.result.returnJd))}</StatusMessage>
      )}
      <p className="hint">
        <GlossaryText text={t.conventions} />
      </p>

      <div>
        {load.kind === 'ready' && (
          <>
            <p className="hint">
              <GlossaryText text={t.contactsHint} />
            </p>
            <SortableTable
              caption={t.contactsCaption}
              headingLevel={2}
              columns={contactColumns(t, locale)}
              rows={contacts}
              getRowKey={(row) => `${row.bodyAKey}-${row.aspect}-${row.bodyBKey}`}
              downloadFilename={deriveExportFilename(person.displayName, `${kind}-contacts`, 'csv')}
            />
          </>
        )}
      </div>
    </main>
  );
}
