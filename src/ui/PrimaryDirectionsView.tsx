/**
 * Primary directions for one person (#407), as of a chosen date or age.
 *
 * Its own screen rather than an option on `SolarArcView.tsx`: a primary direction has a
 * significator, a promissor and an arc in right ascension, none of which a solar-arc contact has,
 * and the list runs over a whole lifetime rather than one date. The date and the age are two ways
 * of setting the same moment — typing an age moves the date, picking a date shows the age.
 *
 * The bi-wheel is drawn with `renderMultiWheelSvg` directly, the way `TransitView.tsx` draws its
 * own: natal innermost, the chart directed to the chosen age outside it. It carries no cross-ring
 * lines — the tables carry the directions, and two of the four significators are angles, which a
 * cross-ring line (body to body) cannot reach.
 *
 * Needs a known birth time, the same gate every angle-dependent screen here uses.
 */
/**
 * @module PrimaryDirectionsView
 * @purpose Primary directions screen for one person: time-key picker, date and age inputs kept in step, natal/directed bi-wheel at the chosen age, the directions active at that age and the full lifetime list sorted by age.
 * @conventions Gated for unknown birth time like other angle-dependent screens; draws the bi-wheel with renderMultiWheelSvg directly (no cross-ring lines), injected as app-generated SVG the same way TransitView.tsx does; uses PrimaryDirectionsView.messages.ts for en/nl text via useMessages(). Shows a lock notice before the controls (#797): directions are always Placidus/tropical and ignore the client's other calculation settings. Reads the device's natal calculation settings as ChartView does and records them as the artifact's requested snapshot; when they differ from the locked Placidus/tropical settings in house system, zodiac, rulership, node or Lilith, a warning Notice names the differences (#797). A recalculation keeps the earlier result, marked updating (#2111). Carries its own PrintProvenance footer (#564) labelled with the locked effective settings (PRIMARY_DIRECTIONS_EFFECTIVE_SNAPSHOT). The controls panel comes first in the DOM, so phone reading and focus order match the visual order (#2115).
 * @exports PrimaryDirectionsView, HitRow, toHitRow, hitColumns
 */
import { GlossaryTerm } from './GlossaryTerm.js';
import { GlossaryText } from './GlossaryText.js';
import { personHref } from './route.js';
import { houseSystemLabel, rulershipLabel, zodiacLabel } from './ChartView.js';
import { PrintProvenance } from './PrintProvenance.js';
import { Notice } from './primitives/Notice.js';
import { settingsForContext } from '../chart/extended-settings.js';
import {
  differingPrimaryDirectionsSettings,
  type PrimaryDirectionsMismatch,
} from '../domain/primary-directions-settings.js';
import { usePersonCalculationSettings } from './person-calculation-settings.js';
import { UnreadableSettingsNotice } from './UnreadableSettingsNotice.js';
import { useOrbContextSource, useOrbLibrary } from './orb-library-store.js';
import { buildCalculationSnapshot, type CalculationSnapshot } from '../domain/calculation-snapshot.js';
import { PRIMARY_DIRECTIONS_EFFECTIVE_SNAPSHOT, type CalculationArtifact } from '../domain/calculation-artifact.js';
import { artifactProvenanceIdentity, buildTechniqueChartArtifact } from './chart-artifact.js';
import { useEffect, useMemo, useState } from 'react';
import { ageInYears, TROPICAL_YEAR_DAYS } from '../astrology/progressions.js';
import { renderMultiWheelSvg, type WheelRingInput } from '../chart/multi-wheel.js';
import { chartWheelRing } from '../domain/chart-tables.js';
import { deriveExportFilename } from '../domain/export-filename.js';
import {
  PrimaryDirectionKey,
  PRIMARY_DIRECTION_ANGLE_KEYS,
  PRIMARY_DIRECTION_PROMISSORS,
  PRIMARY_DIRECTION_SIGNIFICATORS,
  DEFAULT_PRIMARY_DIRECTION_ORB,
  activeDirections,
  ageToArc,
  directedChartAt,
  generatePrimaryDirections,
  type DirectedChart,
  type PrimaryDirection,
  type PrimaryDirectionsData,
} from '../domain/primary-directions.js';
import { civilFromJulianDay } from '../time/julian.js';
import { aspectDisplayName, bodyDisplayName } from './astro-names.messages.js';
import { useEphemerisProvider } from './EphemerisProviderContext.js';
import { formatFixed, formatTimestamp, todayInputValue } from './format.js';
import { useGlyphVariants } from './glyph-variant-setting.js';
import { useLocale } from './locale.js';
import { useMessages } from './messages.js';
import { PersonNotFound } from './PersonNotFound.js';
import { useWheelIsolation } from './wheel-interaction.js';
import { primaryDirectionsViewMessages } from './PrimaryDirectionsView.messages.js';
import { ChoiceGroup } from './primitives/ChoiceGroup.js';
import { DateField } from './primitives/DateField.js';
import { NumberField } from './primitives/NumberField.js';
import { SortableTable, csvExportTable, useCsvExports } from './SortableTable.js';
import { useStoreState } from './store-context.js';
import { useSymbolClass } from './symbol-setting.js';
import type { TableColumn } from './table-sort.js';
import type { Locale } from '../interpretation/schema.js';
import { StatusMessage } from './primitives/StatusMessage.js';
import { Checkbox } from './primitives/Checkbox.js';
import { Button } from './primitives/Button.js';
import { Tooltip } from './primitives/Tooltip.js';
import type { PrimaryDirectionMethod, PrimaryDirectionMode } from '../astrology/primary-directions.js';
import { useStableBy, useStableMoment } from './use-stable-moment.js';
import { PageHeader } from './PageHeader.js';
import { useCalculationBasisLine, withBasisItems } from './calculation-basis.js';
import { primaryDirectionsBasisItems } from './timing-basis.js';
import { timingBasisMessages } from './timing-basis.messages.js';

type Load =
  | { readonly kind: 'loading' }
  | {
      readonly kind: 'ready';
      readonly personId: string;
      readonly data: PrimaryDirectionsData;
      /** The calculation's artifact (#582), when one could be built. */
      readonly artifact?: CalculationArtifact | undefined;
    }
  | { readonly kind: 'error'; readonly personId: string; readonly message: string };

/** Module scope, so the derived value keeps one identity and an effect that lists `load` does not rerun each render. */
const LOADING: Load = { kind: 'loading' };

/** Every settled variant names the `PrimaryDirectionsData` it was computed from, so a render can tell it is stale (#1302). */
type DirectedLoad =
  | { readonly kind: 'loading' }
  | { readonly kind: 'before-birth'; readonly ageYears: number; readonly source: PrimaryDirectionsData }
  | { readonly kind: 'unavailable'; readonly source: PrimaryDirectionsData }
  | { readonly kind: 'ready'; readonly chart: DirectedChart; readonly source: PrimaryDirectionsData }
  | { readonly kind: 'error'; readonly message: string; readonly source: PrimaryDirectionsData };

type Messages = typeof primaryDirectionsViewMessages.en;

export interface HitRow {
  readonly id: string;
  readonly significatorKey: string;
  readonly promissorKey: string;
  readonly aspectKey: string;
  readonly aspectOffset: number;
  readonly arc: number;
  readonly age: number;
}

export function toHitRow(hit: PrimaryDirection): HitRow {
  return {
    id: `${hit.significator}-${hit.promissor}-${String(hit.aspectOffset)}`,
    significatorKey: hit.significator,
    promissorKey: hit.promissor,
    aspectKey: hit.aspect,
    aspectOffset: hit.aspectOffset,
    arc: hit.arcRA,
    age: hit.ageYears,
  };
}

/** "dexter square", "conjunction", … — the side named for the three aspects that have two. */
function aspectPhrase(row: HitRow, t: Messages, locale: Locale): string {
  const name = aspectDisplayName(row.aspectKey, locale).toLocaleLowerCase(locale);
  if (row.aspectOffset === 0 || row.aspectOffset === 180) return name;
  return row.aspectOffset > 0 ? t.sinister(name) : t.dexter(name);
}

function describe(row: HitRow, t: Messages, locale: Locale): string {
  return t.description(
    bodyDisplayName(row.significatorKey, locale),
    aspectPhrase(row, t, locale),
    bodyDisplayName(row.promissorKey, locale),
  );
}

export function hitColumns(t: Messages, locale: Locale): readonly TableColumn<HitRow>[] {
  return [
    {
      key: 'significator',
      label: t.significatorLabel,
      valueOf: (row) => bodyDisplayName(row.significatorKey, locale),
    },
    {
      key: 'promissor',
      label: t.promissorLabel,
      valueOf: (row) => bodyDisplayName(row.promissorKey, locale),
    },
    { key: 'arc', label: t.arcLabel, valueOf: (row) => row.arc, render: (row) => `${formatFixed(row.arc, 2)}°` },
    { key: 'age', label: t.ageColumnLabel, valueOf: (row) => row.age, render: (row) => formatFixed(row.age, 2) },
    { key: 'description', label: t.descriptionLabel, valueOf: (row) => describe(row, t, locale) },
  ];
}

/** Plain-words phrases for the settings the person has that primary directions ignore (#797). */
function mismatchPhrases(
  mismatches: readonly PrimaryDirectionsMismatch[],
  requested: CalculationSnapshot,
  t: Messages,
): string[] {
  const used = PRIMARY_DIRECTIONS_EFFECTIVE_SNAPSHOT;
  const node = (variant: 'mean' | 'true'): string => (variant === 'mean' ? t.nodeMean : t.nodeTrue);
  const lilith = (variant: 'mean' | 'true' | 'interpolated'): string =>
    variant === 'mean' ? t.nodeMean : variant === 'true' ? t.nodeTrue : t.lilithInterpolated;
  return mismatches.map((mismatch) => {
    switch (mismatch) {
      case 'houseSystem':
        return t.mismatchHouseSystem(
          houseSystemLabel(requested.settings.houseSystem),
          houseSystemLabel(used.settings.houseSystem),
        );
      case 'zodiac':
        return t.mismatchZodiac(zodiacLabel(requested.settings.zodiac), zodiacLabel(used.settings.zodiac));
      case 'rulership':
        return t.mismatchRulership(rulershipLabel(requested.rulership), rulershipLabel(used.rulership));
      case 'nodeVariant':
        return t.mismatchNodeVariant(node(requested.settings.nodeVariant), node(used.settings.nodeVariant));
      case 'lilithVariant':
        return t.mismatchLilithVariant(lilith(requested.settings.lilithVariant), lilith(used.settings.lilithVariant));
    }
  });
}

function dateInputValue(jd: number): string {
  const civil = civilFromJulianDay(jd);
  const pad = (n: number, width = 2): string => String(n).padStart(width, '0');
  return `${pad(civil.year, 4)}-${pad(civil.month)}-${pad(civil.day)}`;
}

export function PrimaryDirectionsView({ personId }: { personId: string }): React.JSX.Element {
  const state = useStoreState();
  const person = state.people.get(personId);
  const personMoment = useStableMoment(person?.moment);
  const customPoints = useStableBy(person?.customPoints, (points) => JSON.stringify(points ?? []));
  const t = useMessages(primaryDirectionsViewMessages);
  /** An angle's checkbox label; Ascendant and Midheaven open their glossary term (#901). Descendant and IC have no entry. */
  const angleLabel = (option: (typeof PRIMARY_DIRECTION_ANGLE_KEYS)[number]): React.ReactNode => {
    const label = t.angleLabels[option];
    if (option === 'asc') return <GlossaryTerm id="ascendant">{label}</GlossaryTerm>;
    if (option === 'mc') return <GlossaryTerm id="midheaven">{label}</GlossaryTerm>;
    return label;
  };
  const [locale] = useLocale();
  const angleName = (key: string): string => t.angleLabels[key as keyof typeof t.angleLabels];
  // The settings the person's natal chart uses, resolved as ChartView does: the person's own settings and rulers (#797, #806). They are
  // recorded as the artifact's requested snapshot; the directions themselves are always Placidus/tropical.
  const { settings: cardSettings, unreadable: settingsUnreadable, rulership } = usePersonCalculationSettings(personId);
  const orbLibrary = useOrbLibrary();
  const orbSources = useOrbContextSource();
  const settings = useMemo(
    () => settingsForContext(cardSettings, 'natal', orbLibrary, orbSources),
    [cardSettings, orbLibrary, orbSources],
  );
  const requestedSnapshot = useMemo(
    () => buildCalculationSnapshot(settings, rulership, customPoints ?? []),
    [settings, rulership, customPoints],
  );
  const mismatches = differingPrimaryDirectionsSettings(requestedSnapshot);
  const { provider } = useEphemerisProvider();
  const [asOf, setAsOf] = useState(todayInputValue);
  // What the user is typing into the age field, kept as typed until it loses focus so the
  // field is not reformatted under the caret; undefined shows the age the date implies.
  const [ageDraft, setAgeDraft] = useState<string | undefined>(undefined);
  const [key, setKey] = useState<PrimaryDirectionKey>(PrimaryDirectionKey.NAIBOD);
  const [mode, setMode] = useState<PrimaryDirectionMode>('direct');
  const [method, setMethod] = useState<PrimaryDirectionMethod>('zodiacal');
  const timingT = useMessages(timingBasisMessages);
  // Directions take no rulers and no aspect orbs: the locked zodiac and Placidus base, then the time key, semi-arc method and ±1° window.
  const baseBasis = useCalculationBasisLine(
    PRIMARY_DIRECTIONS_EFFECTIVE_SNAPSHOT.settings,
    PRIMARY_DIRECTIONS_EFFECTIVE_SNAPSHOT.rulership,
    undefined,
    { rulers: false, orbs: false },
  );
  const basisLine = withBasisItems(baseBasis, ...primaryDirectionsBasisItems(key, method, timingT));
  const [significators, setSignificators] = useState<readonly string[]>(PRIMARY_DIRECTION_SIGNIFICATORS);
  const [promissors, setPromissors] = useState<readonly string[]>(PRIMARY_DIRECTION_PROMISSORS);
  const [loadState, setLoad] = useState<Load>(LOADING);
  // A result from another person is never shown: it reads as loading, whatever the parent's `key` does (#2111).
  const load: Load = loadState.kind !== 'loading' && loadState.personId !== personId ? LOADING : loadState;
  const [refreshing, setRefreshing] = useState(false);
  const [directedRefreshing, setDirectedRefreshing] = useState(false);
  const [directedState, setDirected] = useState<DirectedLoad>({ kind: 'loading' });
  // The directed chart is recomputed in an effect, one render after the directions load. Until then `directedState` still holds the
  // chart of the previous directions, which must not be drawn beside the new tables (#1302): read it as loading.
  const directed: DirectedLoad =
    directedState.kind !== 'loading' && load.kind === 'ready' && directedState.source !== load.data
      ? { kind: 'loading' }
      : directedState;

  const targetDate = useMemo(() => {
    const [year, month, day] = asOf.split('-').map(Number);
    return year !== undefined && month !== undefined && day !== undefined ? { year, month, day } : undefined;
  }, [asOf]);

  useEffect(() => {
    if (personMoment === undefined || provider === undefined || settingsUnreadable) return undefined;
    const moment = personMoment;
    const effect = { cancelled: false };
    setRefreshing(true);

    void (async () => {
      try {
        const options = { mode, method, significators, promissors };
        const data = await generatePrimaryDirections(moment, provider, key, DEFAULT_PRIMARY_DIRECTION_ORB, options);
        const artifact = await buildTechniqueChartArtifact(
          requestedSnapshot,
          moment,
          { kind: 'primary-directions', key, orb: DEFAULT_PRIMARY_DIRECTION_ORB, options },
          data.natal,
          data,
          provider,
        );
        if (!effect.cancelled) {
          setLoad({ kind: 'ready', personId, data, artifact });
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
  }, [
    personId,
    settingsUnreadable,
    personMoment,
    provider,
    key,
    method,
    mode,
    promissors,
    significators,
    requestedSnapshot,
  ]);

  useEffect(() => {
    if (load.kind !== 'ready' || !load.data.defined || provider === undefined || targetDate === undefined) {
      setDirectedRefreshing(false);
      return undefined;
    }
    const data = load.data;
    if (data.mode === 'converse') {
      setDirected({ kind: 'unavailable', source: data });
      setDirectedRefreshing(false);
      return undefined;
    }
    const effect = { cancelled: false };
    // Keep the chart already drawn for these directions while a new date calculates; anything else starts loading.
    setDirected((current) => (current.kind !== 'loading' && current.source === data ? current : { kind: 'loading' }));
    setDirectedRefreshing(true);

    void (async () => {
      try {
        // Noon, as every other "as of" screen here: a date picker names a day, not a moment.
        // `julianDay` rather than `julianDayFromUtc`, since most ages worth directing to fall
        // before 1972, when UTC began.
        const targetJd = await provider.julianDay(targetDate.year, targetDate.month, targetDate.day, 12);
        const age = ageInYears(data.natalJd, targetJd);
        if (age < 0) {
          if (!effect.cancelled) {
            setDirected({ kind: 'before-birth', ageYears: age, source: data });
            setDirectedRefreshing(false);
          }
          return;
        }
        const chart = await directedChartAt(data, age, provider);
        if (!effect.cancelled) {
          setDirected({ kind: 'ready', chart, source: data });
          setDirectedRefreshing(false);
        }
      } catch (error) {
        if (!effect.cancelled) {
          setDirected({ kind: 'error', message: error instanceof Error ? error.message : String(error), source: data });
          setDirectedRefreshing(false);
        }
      }
    })();

    return () => {
      effect.cancelled = true;
    };
  }, [load, provider, targetDate]);

  const [symbolClass] = useSymbolClass();
  // The wheel's markup is cached on these, so a change of symbol form redraws it.
  const [variants] = useGlyphVariants();
  const wheelMarkup = useMemo(() => {
    if (load.kind !== 'ready' || directed.kind !== 'ready') return undefined;
    const natalRing = chartWheelRing(load.data.natal, t.natalRingLabel);
    const directedRing: WheelRingInput = {
      label: t.directedRingLabel,
      houses: directed.chart.houses,
      bodies: directed.chart.positions,
    };
    // Dim the rest (#1302): the chosen significators stay at full strength on both rings, every other point is dimmed.
    return renderMultiWheelSvg([natalRing, directedRing], [], { emphasizedBodies: significators });
    // oxlint-disable-next-line react/exhaustive-deps -- the wheel renderers read the glyph settings from module state, so these are cache keys, not inputs the callback reads.
  }, [load, directed, t, symbolClass, variants, significators]);
  const { wheelRef, onClick: handleWheelClick, onKeyDown: handleWheelKeyDown } = useWheelIsolation(wheelMarkup);

  // Both tables' CSVs, in source order (the hits as computed, not the active-only subset), offered in the page header (#887).
  const data = load.kind === 'ready' ? load.data : undefined;
  const shownAge = directed.kind === 'ready' ? directed.chart.ageYears : undefined;
  const allRows = data?.hits.map(toHitRow);
  const activeRows =
    data !== undefined && shownAge !== undefined ? activeDirections(data.hits, shownAge).map(toHitRow) : undefined;
  const columns = hitColumns(t, locale);
  useCsvExports(
    person === undefined || data === undefined
      ? undefined
      : [
          ...(allRows === undefined
            ? []
            : [
                csvExportTable(
                  'all',
                  t.allCaption,
                  deriveExportFilename(person.displayName, 'primary-directions', 'csv'),
                  columns,
                  allRows,
                ),
              ]),
          ...(activeRows === undefined
            ? []
            : [
                csvExportTable(
                  'active',
                  t.activeCaption(String(data.orb)),
                  deriveExportFilename(person.displayName, 'primary-directions-active', 'csv'),
                  columns,
                  activeRows,
                ),
              ]),
        ],
  );

  if (person === undefined) {
    return <PersonNotFound />;
  }

  if (settingsUnreadable) {
    return <UnreadableSettingsNotice name={person.displayName || ''} />;
  }

  if (person.moment === undefined) {
    return (
      <main className="shell">
        <PageHeader headingLevel={2} title={t.primaryDirectionsFallback} titleTerm="primaryDirection" />
        <p>
          <GlossaryText text={t.notCompletePrimaryDirections(person.displayName || t.thisPerson)} />{' '}
          <a href={personHref(personId)}>{t.personPageLink}</a>.
        </p>
      </main>
    );
  }

  if (person.timeAccuracy === 'unknown') {
    return (
      <main className="shell">
        <PageHeader headingLevel={2} title={t.primaryDirectionsFallback} titleTerm="primaryDirection" />
        <p>
          <GlossaryText text={t.needsKnownTime(person.displayName || t.thisPerson)} />
        </p>
      </main>
    );
  }

  return (
    <main className="shell">
      {/* Invisible outside @media print (#564) — see app.css's own `.print-provenance` rule.
          Primary directions are locked to Placidus/tropical (#797), so the footer names the
          effective snapshot the engine computes with, not the client's requested settings. */}
      <PrintProvenance
        houseSystem={houseSystemLabel(PRIMARY_DIRECTIONS_EFFECTIVE_SNAPSHOT.settings.houseSystem)}
        zodiac={zodiacLabel(PRIMARY_DIRECTIONS_EFFECTIVE_SNAPSHOT.settings.zodiac)}
        rulership={rulershipLabel(PRIMARY_DIRECTIONS_EFFECTIVE_SNAPSHOT.rulership)}
        snapshotIdentity={artifactProvenanceIdentity(
          load.kind === 'ready' ? load.artifact : undefined,
          requestedSnapshot,
        )}
        generatedAt={formatTimestamp(new Date())}
      />
      <PageHeader
        headingLevel={2}
        title={person.displayName ? t.heading(person.displayName) : t.primaryDirectionsFallback}
        titleTerm="primaryDirection"
        titleAside={
          <Tooltip
            text={`${t.hint} ${t.source} ${t.lockedNotice}`}
            label={t.hintInfoLabel}
            className="primitive-tooltip-icon"
          >
            ?
          </Tooltip>
        }
        basis={basisLine}
        basisEditHref={null}
      >
        {/* The as-of date, age and Now sit in the header, to the right, with Export after them (#1233, as Solar Arc). */}
        <DateField
          label={t.asOfLabel}
          value={asOf}
          onChange={(value) => {
            setAsOf(value);
          }}
        />
        <NumberField
          label={t.ageLabel}
          value={ageDraft ?? (shownAge === undefined ? '' : formatFixed(shownAge, 2))}
          min={0}
          step={0.1}
          disabled={data === undefined}
          onChange={(typed) => {
            setAgeDraft(typed);
            const age = Number(typed);
            if (data === undefined || typed === '' || !Number.isFinite(age) || age < 0) return;
            setAsOf(dateInputValue(data.natalJd + age * TROPICAL_YEAR_DAYS));
          }}
          onBlur={() => {
            setAgeDraft(undefined);
          }}
        />
        <Button
          onClick={() => {
            setAsOf(todayInputValue());
          }}
        >
          {t.nowLabel}
        </Button>
      </PageHeader>
      {mismatches.length > 0 && (
        <Notice tone="warning">
          <GlossaryText text={t.mismatchNotice(mismatchPhrases(mismatches, requestedSnapshot, t).join('; '))} />
        </Notice>
      )}

      <div className="timing-layout timing-layout--sticky">
        <div className="timing-layout-side">
          <section className="timing-controls" aria-labelledby="pd-controls-title">
            <h2 id="pd-controls-title">{t.controlsLabel}</h2>
            <ChoiceGroup
              label={t.keyLabel}
              groupClassName="timing-key-choice"
              value={key}
              options={[
                { value: PrimaryDirectionKey.NAIBOD, label: t.naibodKey },
                { value: PrimaryDirectionKey.PTOLEMY, label: t.ptolemyKey },
                {
                  value: PrimaryDirectionKey.TRUE_SOLAR_ARC,
                  label: t.trueSolarArcKey,
                },
                { value: PrimaryDirectionKey.NATAL_SOLAR_RATE, label: t.natalSolarRateKey },
              ]}
              segmented
              showLabel
              onChange={(value) => {
                if (value === PrimaryDirectionKey.PTOLEMY) setKey(PrimaryDirectionKey.PTOLEMY);
                else if (value === PrimaryDirectionKey.TRUE_SOLAR_ARC) setKey(PrimaryDirectionKey.TRUE_SOLAR_ARC);
                else if (value === PrimaryDirectionKey.NATAL_SOLAR_RATE) setKey(PrimaryDirectionKey.NATAL_SOLAR_RATE);
                else setKey(PrimaryDirectionKey.NAIBOD);
              }}
            />
            <p className="timing-key-rates">{t.keyRateCaption}</p>
            <ChoiceGroup
              label={t.modeLabel}
              value={mode}
              options={[
                { value: 'direct', label: t.directMode },
                { value: 'converse', label: t.converseMode },
              ]}
              segmented
              showLabel
              onChange={(value) => {
                setMode(value === 'converse' ? 'converse' : 'direct');
              }}
            />
            <ChoiceGroup
              label={t.methodLabel}
              value={method}
              options={[
                { value: 'zodiacal', label: t.zodiacalMethod },
                { value: 'in-mundo', label: t.inMundoMethod },
              ]}
              segmented
              showLabel
              onChange={(value) => {
                setMethod(value === 'in-mundo' ? 'in-mundo' : 'zodiacal');
              }}
            />
            <div className="timing-checks">
              <fieldset>
                <legend>{t.significatorsPickerLabel}</legend>
                {PRIMARY_DIRECTION_ANGLE_KEYS.map((option) => (
                  <Checkbox
                    key={option}
                    label={angleLabel(option)}
                    checked={significators.includes(option)}
                    onChange={() => {
                      setSignificators((current) =>
                        current.includes(option)
                          ? current.length === 1
                            ? current
                            : current.filter((value) => value !== option)
                          : [...current, option],
                      );
                    }}
                  />
                ))}
                {PRIMARY_DIRECTION_PROMISSORS.map((option) => (
                  <Checkbox
                    key={option}
                    label={bodyDisplayName(option, locale)}
                    checked={significators.includes(option)}
                    onChange={() => {
                      setSignificators((current) =>
                        current.includes(option)
                          ? current.length === 1
                            ? current
                            : current.filter((value) => value !== option)
                          : [...current, option],
                      );
                    }}
                  />
                ))}
              </fieldset>
              <fieldset>
                <legend>{t.promissorsPickerLabel}</legend>
                {PRIMARY_DIRECTION_PROMISSORS.map((option) => (
                  <Checkbox
                    key={option}
                    label={bodyDisplayName(option, locale)}
                    checked={promissors.includes(option)}
                    onChange={() => {
                      setPromissors((current) =>
                        current.includes(option)
                          ? current.length === 1
                            ? current
                            : current.filter((value) => value !== option)
                          : [...current, option],
                      );
                    }}
                  />
                ))}
              </fieldset>
            </div>
          </section>
        </div>
        <div className="timing-layout-main">
          {/* The result region: busy while the directions (re)calculate, as the Astrocartography map is. */}
          <div
            className="timing-stack"
            aria-busy={load.kind === 'loading' || refreshing || directed.kind === 'loading' || directedRefreshing}
          >
            {(refreshing || directedRefreshing) && load.kind === 'ready' && (
              <StatusMessage kind="updating">{t.updating}</StatusMessage>
            )}
            {load.kind === 'loading' && <StatusMessage kind="loading">{t.calculating}</StatusMessage>}

            {load.kind === 'error' && <StatusMessage kind="error">{t.error(load.message)}</StatusMessage>}

            {data !== undefined && !data.defined && (
              <StatusMessage kind="error">
                <GlossaryText text={t.undefinedAtLatitude} />
              </StatusMessage>
            )}

            {data?.defined === true && (
              <>
                {directed.kind === 'loading' && <StatusMessage kind="loading">{t.calculating}</StatusMessage>}
                {directed.kind === 'error' && <StatusMessage kind="error">{t.error(directed.message)}</StatusMessage>}
                {directed.kind === 'before-birth' && (
                  <p className="hint">
                    <GlossaryText text={t.beforeBirth} />
                  </p>
                )}
                {directed.kind === 'unavailable' && <p className="hint">{t.converseWheelUnavailable}</p>}

                {directed.kind === 'ready' && (
                  <>
                    <section className="timing-card" aria-labelledby="pd-wheel-title">
                      <h2 id="pd-wheel-title">{t.wheelTitle}</h2>
                      <p className="hint">{t.ageLine(formatFixed(directed.chart.ageYears, 2))}</p>
                      <p className="hint">
                        {t.arcLine(formatFixed(ageToArc(directed.chart.ageYears, data.key, data.clock), 2))}
                      </p>
                      <p className="hint">
                        {t.wheelEmphasisNote(
                          significators
                            .map((key) => (key in t.angleLabels ? angleName(key) : bodyDisplayName(key, locale)))
                            .join(', '),
                        )}
                      </p>
                      {wheelMarkup !== undefined && (
                        // App-generated SVG from just-computed chart data, never user-supplied markup —
                        // the same trust boundary ChartView.tsx's sheet markup is injected under.
                        <div
                          ref={wheelRef}
                          className="chart-wheel chart-wheel-interactive"
                          dangerouslySetInnerHTML={{ __html: wheelMarkup }}
                          onClick={handleWheelClick}
                          onKeyDown={handleWheelKeyDown}
                        />
                      )}
                    </section>
                  </>
                )}

                {activeRows !== undefined && activeRows.length > 0 && (
                  <section className="timing-card">
                    <SortableTable
                      caption={t.activeCaption(String(data.orb))}
                      headingLevel={2}
                      columns={columns}
                      rows={activeRows}
                      getRowKey={(row) => row.id}
                      downloadFilename={deriveExportFilename(person.displayName, 'primary-directions-active', 'csv')}
                    />
                  </section>
                )}
                {activeRows?.length === 0 && (
                  <p className="hint">
                    <GlossaryText text={t.noActive} />
                  </p>
                )}

                {allRows !== undefined && allRows.length > 0 && (
                  <section className="timing-card">
                    <SortableTable
                      caption={t.allCaption}
                      headingLevel={2}
                      columns={columns}
                      rows={allRows}
                      getRowKey={(row) => row.id}
                      downloadFilename={deriveExportFilename(person.displayName, 'primary-directions', 'csv')}
                    />
                  </section>
                )}
                {allRows?.length === 0 && <p className="hint">{t.noDirections}</p>}
              </>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
