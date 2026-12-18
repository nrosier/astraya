/**
 * Sky Times (#2064): for every body of the chart body set, when it rises, culminates, sets and reaches its lower
 * culmination on one day at one place picked with the place search, in the place's local time and in UT. Independent
 * of any person or stored data (it needs only the ephemeris), so it lives outside `Stored`, like `ElectionalView`.
 */
/**
 * @module SkyTimesView
 * @purpose Renders the Sky Times tool screen: a local date and a place (BirthPlaceSearch or typed coordinates) give a CSV-exportable table of each body's rise, upper culmination, set and lower culmination, local and UT, with an explicit circumpolar or never-rises status.
 * @conventions Thin React over `domain/sky-times` (visual horizon, topocentric Moon, owner decisions on #2064). Laid out as a tool page (`.tool-layout`): the form and a facts panel side by side, the table in a full-width results card whose page-header Export menu carries the CSV (`useCsvExports`, as ElectionalView). A time on another calendar day than the row's own reading (UT across midnight) carries its date. Text comes from SkyTimesView.messages.ts via `useMessages()`.
 * @exports SkyTimesView
 */
import { useMemo, useRef, useState } from 'react';
import {
  computeSkyTimes,
  SKY_TIME_EVENTS,
  type SkyClock,
  type SkyTimes,
  type SkyTimesRow,
} from '../domain/sky-times.js';
import { formatOffset } from '../time/resolve.js';
import { bodyDisplayName } from './astro-names.messages.js';
import { BirthPlaceSearch } from './BirthPlaceSearch.js';
import { calculationErrorText } from './engine-error.js';
import { engineErrorMessages } from './engine-error.messages.js';
import { useEphemerisProvider } from './EphemerisProviderContext.js';
import { formatCivilDate, formatCoordinate, todayInputValue } from './format.js';
import { GlossaryText } from './GlossaryText.js';
import { useLocale } from './locale.js';
import { useMessages } from './messages.js';
import { PageHeader } from './PageHeader.js';
import { parseLatitude, parseLongitude } from './place-fields.js';
import { Button } from './primitives/Button.js';
import { DateField } from './primitives/DateField.js';
import { StatusMessage } from './primitives/StatusMessage.js';
import { TextField } from './primitives/TextField.js';
import { skyTimesViewMessages } from './SkyTimesView.messages.js';
import { csvExportTable, SortableTable, useCsvExports } from './SortableTable.js';
import type { TableColumn } from './table-sort.js';

type Result =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly data: SkyTimes; readonly placeLabel: string | undefined }
  | { readonly kind: 'error'; readonly message: string };

type FieldError = 'date' | 'latitude' | 'longitude';

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseDate(text: string): { year: number; month: number; day: number } | undefined {
  const match = DATE_PATTERN.exec(text.trim());
  if (match === null) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  const real = probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day;
  return real ? { year, month, day } : undefined;
}

function civilOf(iso: string): { year: number; month: number; day: number } {
  const [year = 0, month = 1, day = 1] = iso.split('-').map(Number);
  return { year, month, day };
}

export function SkyTimesView(): React.JSX.Element {
  const t = useMessages(skyTimesViewMessages);
  const engineT = useMessages(engineErrorMessages);
  const [locale] = useLocale();
  const { provider } = useEphemerisProvider();
  const [date, setDate] = useState(todayInputValue);
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [placeLabel, setPlaceLabel] = useState<string>();
  const [fieldError, setFieldError] = useState<FieldError>();
  const [result, setResult] = useState<Result>({ kind: 'idle' });
  const runId = useRef(0);

  const show = (): void => {
    if (provider === undefined) return;
    const day = parseDate(date);
    if (day === undefined) {
      setFieldError('date');
      return;
    }
    const lat = parseLatitude(latitude);
    if (lat === undefined) {
      setFieldError('latitude');
      return;
    }
    const lon = parseLongitude(longitude);
    if (lon === undefined) {
      setFieldError('longitude');
      return;
    }
    setFieldError(undefined);
    const id = ++runId.current;
    const label = placeLabel;
    setResult({ kind: 'loading' });
    computeSkyTimes(provider, { ...day, place: { latitude: lat, longitude: lon, altitude: 0 } }).then(
      (data) => {
        if (id === runId.current) setResult({ kind: 'ready', data, placeLabel: label });
      },
      (error: unknown) => {
        if (id === runId.current) setResult({ kind: 'error', message: calculationErrorText(error, engineT) });
      },
    );
  };

  const columns = useMemo<readonly TableColumn<SkyTimesRow>[]>(() => {
    if (result.kind !== 'ready') return [];
    const { date: day } = result.data;
    /** A reading, with its date when it is not the chosen day (a UT time across midnight). */
    const reading = (clock: SkyClock): string => (clock.date === day ? clock.time : t.withDate(clock.time, clock.date));
    const absent = (row: SkyTimesRow, event: (typeof SKY_TIME_EVENTS)[number]): string =>
      (event === 'rise' || event === 'set') && row.status === 'circumpolar'
        ? t.circumpolarCell
        : (event === 'rise' || event === 'set') && row.status === 'never-rises'
          ? t.neverRisesCell
          : t.noneThisDay;
    return [
      {
        key: 'body',
        label: t.bodyColumn,
        align: 'start',
        valueOf: (row) => bodyDisplayName(row.bodyKey, locale),
      },
      {
        key: 'status',
        label: t.statusColumn,
        align: 'start',
        valueOf: (row) => t.status[row.status],
      },
      ...SKY_TIME_EVENTS.flatMap((event): TableColumn<SkyTimesRow>[] => [
        {
          key: `${event}-local`,
          label: t.localColumn(t.eventColumn[event]),
          align: 'start',
          valueOf: (row) => {
            const time = row.events[event];
            return time.kind === 'time' ? time.jd : Number.POSITIVE_INFINITY;
          },
          render: (row) => {
            const time = row.events[event];
            return time.kind === 'time' ? reading(time.local) : absent(row, event);
          },
        },
        {
          key: `${event}-ut`,
          label: t.utColumn(t.eventColumn[event]),
          align: 'start',
          valueOf: (row) => {
            const time = row.events[event];
            return time.kind === 'time' ? time.jd : Number.POSITIVE_INFINITY;
          },
          render: (row) => {
            const time = row.events[event];
            return time.kind === 'time' ? reading(time.ut) : absent(row, event);
          },
        },
      ]),
    ];
  }, [result, t, locale]);

  const filename = result.kind === 'ready' ? `sky-times-${result.data.date}.csv` : 'sky-times.csv';
  useCsvExports(
    result.kind === 'ready'
      ? [csvExportTable('sky-times', t.tableCaption, filename, columns, result.data.rows)]
      : undefined,
  );

  const errorText = (error: FieldError): string => t.fieldErrors[error];

  return (
    <main className="shell shell--wide">
      <PageHeader title={t.heading} basis={t.basis} basisEditHref={null} headingLevel={2} />
      <div className="tool-layout">
        <form
          className="tool-card tool-form"
          aria-labelledby="sky-times-settings-heading"
          onSubmit={(event) => {
            event.preventDefault();
            show();
          }}
        >
          <h2 id="sky-times-settings-heading">{t.settingsHeading}</h2>
          <p className="hint">
            <GlossaryText text={t.hint} />
          </p>
          <DateField label={t.dateLabel} help={t.dateHelp} value={date} onChange={setDate} />
          <div className="tool-field-row tool-field-row--three tool-location-grid">
            <div className="tool-location-search">
              <BirthPlaceSearch
                onPick={(lat, lon, label) => {
                  setLatitude(String(lat));
                  setLongitude(String(lon));
                  setPlaceLabel(label);
                }}
              />
            </div>
            <TextField
              label={t.latitudeLabel}
              inputMode="decimal"
              value={latitude}
              onChange={(value) => {
                setLatitude(value);
                setPlaceLabel(undefined);
              }}
            />
            <TextField
              label={t.longitudeLabel}
              inputMode="decimal"
              value={longitude}
              onChange={(value) => {
                setLongitude(value);
                setPlaceLabel(undefined);
              }}
            />
          </div>
          {fieldError !== undefined && <StatusMessage kind="error">{errorText(fieldError)}</StatusMessage>}
          <div className="tool-actions">
            <Button
              type="submit"
              variant="primary"
              disabled={provider === undefined}
              busy={result.kind === 'loading'}
              busyLabel={t.calculating}
            >
              {t.showButton}
            </Button>
          </div>
        </form>

        <aside className="tool-card tool-panel" aria-labelledby="sky-times-summary-heading">
          <h2 id="sky-times-summary-heading">{t.summaryHeading}</h2>
          <div className="tool-panel-body" aria-busy={result.kind === 'loading'}>
            {result.kind === 'loading' && <p className="hint">{t.calculating}</p>}
            {result.kind === 'ready' && (
              <dl className="tool-facts">
                <dt>{t.placeLabel}</dt>
                <dd>
                  {result.placeLabel ??
                    `${formatCoordinate(result.data.place.latitude, 'lat', locale)} ${formatCoordinate(result.data.place.longitude, 'lon', locale)}`}
                </dd>
                <dt>{t.dateFactLabel}</dt>
                <dd>{formatCivilDate(civilOf(result.data.date), locale)}</dd>
                <dt>{t.zoneLabel}</dt>
                <dd>{zoneText(result.data, t)}</dd>
              </dl>
            )}
            <p className="hint">{t.conventions}</p>
          </div>
        </aside>
      </div>

      <div aria-busy={result.kind === 'loading'}>
        {result.kind === 'idle' && <p className="hint">{t.emptyState}</p>}
        {result.kind === 'error' && <StatusMessage kind="error">{t.error(result.message)}</StatusMessage>}
        {result.kind === 'ready' && (
          <div className="tool-card tool-results">
            <SortableTable
              caption={t.tableCaption}
              columns={columns}
              rows={result.data.rows}
              getRowKey={(row) => row.bodyKey}
              headingLevel={2}
              downloadFilename={filename}
            />
          </div>
        )}
      </div>
    </main>
  );
}

/** The zone and its offset at the start of the day, or Local Mean Time. */
function zoneText(data: SkyTimes, t: (typeof skyTimesViewMessages)['en']): string {
  const offset = ` (UTC${formatOffset(data.dayStartOffsetMinutes)})`;
  return data.zone === null ? `${t.lmt}${offset}` : `${data.zone}${offset}`;
}
