/**
 * Secondary, tertiary and minor progressions for one person (#398), computed as of a chosen
 * date — the technique and, for secondary, the MC method are picked in-screen rather than in
 * the URL, same reasoning `HarmonicView.tsx`'s divisional-chart picker already uses.
 *
 * Progressed houses need a known birth time, same gate `ProfectionsView.tsx` and `ChartView.tsx`
 * already use for anything built on the natal Ascendant.
 *
 * The MC method actually used is always shown, never implied — `progressions.ts`'s own doc
 * comment is explicit that the three methods produce visibly different Ascendants, so silently
 * picking one would misrepresent what the chart means.
 */
/**
 * @module ProgressionsView
 * @purpose Secondary, tertiary and minor progressions screen for one person, as of a chosen date, with progressed positions and progressed-to-natal contacts.
 * @conventions Gated for unknown birth time the same way ProfectionsView.tsx/ChartView.tsx are; uses ProgressionsView.messages.ts for en/nl text via useMessages(). A recalculation keeps the earlier result on screen (aria-busy) so playback never unmounts the tables (#1440).
 * @exports ProgressionsView; positionRows, positionColumns, contactColumns, mcMethodLabel (reused by pdf-export-plan.ts)
 */
import { GlossaryText } from './GlossaryText.js';
import { hashBasis, personHref } from './route.js';
import { Notice } from './primitives/Notice.js';
import { searchProgressionOptions, type SearchTimingSettings } from '../domain/chart-search-timing.js';
import { toChartCalculationOptions } from '../chart/extended-settings.js';
import { DateAnimationBar } from './DateAnimationBar.js';
import { useAsOfDate } from './use-as-of-date.js';
import { LifeEventPicker } from './LifeEventPicker.js';
import { Select } from './primitives/Select.js';
import { signDegreeColumn } from './position-column.js';
import { aspectMotionPresentationOf, type AspectMotionLabels } from './aspect-motion.js';
import { Tooltip } from './primitives/Tooltip.js';
import { useEffect, useMemo, useState } from 'react';
import { bodyById } from '../astrology/bodies.js';
import { progressedAnglesKeepRigidShift, type ProgressedMcMethod } from '../astrology/progressions.js';
import { aspectDisplayName, bodyDisplayName } from './astro-names.messages.js';
import { housesAreDefined } from '../domain/chart-compute.js';
import { crossAspectRows, degreeParts, type AspectRow, type DegreeParts } from '../domain/chart-tables.js';
import { deriveExportFilename } from '../domain/export-filename.js';
import { houseOf } from '../astrology/emphasis.js';
import { computeMinorProgression, type MinorProgressionData } from '../domain/minor-progression.js';
import { computeSecondaryProgression, type SecondaryProgressionData } from '../domain/secondary-progression.js';
import {
  PROGRESSION_CONTACT_TARGETS,
  progressedToProgressed,
  transitsToProgressed,
  type ProgressionContactTarget,
} from '../domain/progression-contacts.js';
import type { Aspect } from '../astrology/aspects.js';
import { useEphemerisProvider } from './EphemerisProviderContext.js';
import { formatFixed, formatOrb } from './format.js';
import { useLocale } from './locale.js';
import { useMessages } from './messages.js';
import { PersonNotFound } from './PersonNotFound.js';
import { progressionsViewMessages } from './ProgressionsView.messages.js';
import { timingTimelineViewMessages } from './TimingTimelineView.messages.js';
import { usePersonCalculationSettings } from './person-calculation-settings.js';
import { SortableTable, csvExportTable, useCsvExports } from './SortableTable.js';
import { useStoreState } from './store-context.js';
import type { TableColumn } from './table-sort.js';
import type { BodyPosition, HousePositions } from '../ephemeris/types.js';
import type { Locale } from '../interpretation/schema.js';
import { StatusMessage } from './primitives/StatusMessage.js';
import { useStableMoment } from './use-stable-moment.js';
import { PageHeader } from './PageHeader.js';
import { useCalculationBasisLine, withBasisItems } from './calculation-basis.js';
import { progressionBasisItems } from './timing-basis.js';
import { timingBasisMessages } from './timing-basis.messages.js';
import { DEFAULT_EXTENDED_SETTINGS } from '../chart/extended-settings.js';
import { DEFAULT_RULERSHIP_CHOICE } from '../astrology/rulership.js';

type Technique = 'secondary' | 'tertiary' | 'minor';

type ProgressionData = SecondaryProgressionData | MinorProgressionData;

type Load =
  | { readonly kind: 'loading' }
  | {
      readonly kind: 'ready';
      readonly data: ProgressionData;
      /** The transiting sky on the as-of date to the progressed chart (#1407), computed with the progression. */
      readonly transitContacts: readonly Aspect[];
    }
  | { readonly kind: 'error'; readonly message: string };

interface PositionRow extends DegreeParts {
  /** Ecliptic longitude, for the merged Position column's sort. */
  readonly longitude: number;
  readonly bodyKey: string;
  readonly bodyName: string;
  readonly house?: number;
}

/** Positions plus, matching `chart-tables.ts`'s `positionRows`'s own `includeAngles` convention, the Ascendant and Midheaven. */
export function positionRows(positions: readonly BodyPosition[], houses: HousePositions): readonly PositionRow[] {
  const housesUsable = housesAreDefined(houses);
  const bodyRows = positions.map((position) => {
    const body = bodyById(position.body);
    return {
      bodyKey: body?.key ?? String(position.body),
      bodyName: body?.name ?? String(position.body),
      longitude: position.longitude,
      ...degreeParts(position.longitude),
      ...(housesUsable ? { house: houseOf(position.longitude, houses.cusps) } : {}),
    };
  });
  if (!housesUsable) return bodyRows;
  return [
    ...bodyRows,
    { bodyKey: 'asc', bodyName: 'Ascendant', longitude: houses.ascendant, ...degreeParts(houses.ascendant) },
    { bodyKey: 'mc', bodyName: 'Midheaven', longitude: houses.midheaven, ...degreeParts(houses.midheaven) },
  ];
}

export function positionColumns(
  t: typeof progressionsViewMessages.en,
  locale: Locale,
): readonly TableColumn<PositionRow>[] {
  return [
    {
      key: 'bodyName',
      label: t.bodyLabel,
      valueOf: (row) => row.bodyName,
      render: (row) => bodyDisplayName(row.bodyKey, locale),
    },
    signDegreeColumn<PositionRow>(t.positionLabel, locale),
    {
      key: 'house',
      label: t.houseLabel,
      align: 'end',
      valueOf: (row) => row.house ?? '',
      render: (row) => (row.house === undefined ? '—' : String(row.house)),
    },
  ];
}

/** The four motion labels from the catalogue, in the shape `aspect-motion` expects (#2087). */
function motionLabels(t: typeof progressionsViewMessages.en): AspectMotionLabels {
  return { applying: t.applying, separating: t.separating, exact: t.exact, indeterminate: t.indeterminate };
}

export function contactColumns(
  t: typeof progressionsViewMessages.en,
  locale: Locale,
  target: ProgressionContactTarget = 'natal',
): readonly TableColumn<AspectRow>[] {
  const labels = t.contactBodyLabels[target];
  return [
    {
      key: 'bodyAName',
      label: labels.a,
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
      label: labels.b,
      valueOf: (row) => row.bodyBName,
      render: (row) => bodyDisplayName(row.bodyBKey, locale),
    },
    { key: 'orb', label: t.orbLabel, valueOf: (row) => row.orb, render: (row) => formatOrb(row.orb) },
    {
      key: 'applying',
      label: t.applyingLabel,
      valueOf: (row) => row.applying,
      // The label comes from the motion state (#2087); a legacy row with only `applying` keeps its old label.
      render: (row) => aspectMotionPresentationOf(row, motionLabels(t)).label,
    },
  ];
}

export function mcMethodLabel(t: typeof progressionsViewMessages.en, method: ProgressedMcMethod): string {
  switch (method) {
    case 'quotidian':
      return t.quotidianMethod;
    case 'naibod':
      return t.naibodMethod;
    case 'solarArc':
      return t.solarArcMethod;
    case 'naibodRa':
      return t.naibodRaMethod;
    case 'solarArcRa':
      return t.solarArcRaMethod;
  }
}

export function ProgressionsView({ personId }: { personId: string }): React.JSX.Element {
  const state = useStoreState();
  const person = state.people.get(personId);
  const personMoment = useStableMoment(person?.moment);
  const t = useMessages(progressionsViewMessages);
  const [locale] = useLocale();
  const [technique, setTechnique] = useState<Technique>('secondary');
  const [mcMethod, setMcMethod] = useState<ProgressedMcMethod>('naibod');
  // What the contacts are measured to (#1407; owner decision 2026-11-14): natal as before, progressed, or transits.
  const [contactTarget, setContactTarget] = useState<ProgressionContactTarget>('natal');
  const [asOf, setAsOf] = useAsOfDate();
  const timingT = useMessages(timingBasisMessages);
  const timelineT = useMessages(timingTimelineViewMessages);
  // Every technique reads the person's own zodiac, as the timing timeline does (#1935, owner decisions 2026-11-24),
  // so the zodiac does not change when the technique is switched; every other setting stays on the engine defaults.
  const { settings: personSettings, rulership } = usePersonCalculationSettings(personId);
  const zodiac = personSettings.zodiac;
  // Opened from a Chart query hit (#2104): the secondary progression is computed on the person's own settings, as the search did.
  const [searchBasis] = useState(() => hashBasis(window.location.hash) === 'search');
  const searchSettings = useMemo<SearchTimingSettings>(
    () => ({ ...toChartCalculationOptions(personSettings), rulership }),
    [personSettings, rulership],
  );
  const basisSettings = { ...DEFAULT_EXTENDED_SETTINGS, zodiac };
  const baseBasis = useCalculationBasisLine(basisSettings, DEFAULT_RULERSHIP_CHOICE, undefined, {
    rulers: false,
  });
  const searchBaseBasis = useCalculationBasisLine(personSettings, rulership);
  const onSearchBasis = searchBasis && technique === 'secondary';
  const basisLine = withBasisItems(
    onSearchBasis ? searchBaseBasis : baseBasis,
    ...progressionBasisItems(technique, mcMethod, timingT),
  );
  const { provider } = useEphemerisProvider();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  // True while the next date calculates and the earlier result stays on screen (#1440), so a playback step does not unmount the tables.
  const [refreshing, setRefreshing] = useState(false);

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
        // Noon, not midnight — same reasoning `ProfectionsView.tsx`'s own "As of" input gives.
        const targetJd = await provider.julianDayFromUtc(targetDate.year, targetDate.month, targetDate.day, 12, 0, 0);
        const data: ProgressionData =
          technique === 'secondary'
            ? await computeSecondaryProgression(
                moment,
                targetJd,
                provider,
                searchBasis ? { ...searchProgressionOptions(searchSettings), mcMethod } : { mcMethod, zodiac },
              )
            : await computeMinorProgression(technique, moment, targetJd, provider, { zodiac });
        const transitContacts = await transitsToProgressed(targetJd, data.positions, provider, { zodiac });
        if (!effect.cancelled) {
          setLoad({ kind: 'ready', data, transitContacts });
          setRefreshing(false);
        }
      } catch (error) {
        if (!effect.cancelled) {
          setLoad({ kind: 'error', message: error instanceof Error ? error.message : String(error) });
          setRefreshing(false);
        }
      }
    })();

    return () => {
      effect.cancelled = true;
    };
  }, [personMoment, provider, targetDate, technique, mcMethod, zodiac, searchBasis, searchSettings]);

  const positions = load.kind === 'ready' ? positionRows(load.data.positions, load.data.houses) : undefined;
  const contacts =
    load.kind !== 'ready'
      ? undefined
      : crossAspectRows(
          contactTarget === 'natal'
            ? load.data.contacts
            : contactTarget === 'progressed'
              ? progressedToProgressed(load.data.positions)
              : load.transitContacts,
        );
  const contactsCaption = t.contactCaptions[contactTarget];
  const contactsCsvName = contactTarget === 'natal' ? 'progression-contacts' : 'progression-contacts-' + contactTarget;
  // The positions table's CSV, then the contacts table's (only when it has rows, as the screen renders it), in
  // source order, offered in the page header (#887).
  useCsvExports(
    person?.moment !== undefined && person.timeAccuracy !== 'unknown' && positions !== undefined
      ? [
          csvExportTable(
            'progressions',
            t.positionsCaption,
            deriveExportFilename(person.displayName, 'progressions', 'csv'),
            positionColumns(t, locale),
            positions,
          ),
          ...(contacts !== undefined && contacts.length > 0
            ? [
                csvExportTable(
                  contactsCsvName,
                  contactsCaption,
                  deriveExportFilename(person.displayName, contactsCsvName, 'csv'),
                  contactColumns(t, locale, contactTarget),
                  contacts,
                ),
              ]
            : []),
        ]
      : undefined,
  );

  if (person === undefined) {
    return <PersonNotFound />;
  }

  if (person.moment === undefined) {
    return (
      <main className="shell">
        <PageHeader headingLevel={2} title={t.progressionsFallback} titleTerm="progression" />
        <p>
          <GlossaryText text={t.notCompleteProgressions(person.displayName || t.thisPerson)} />{' '}
          <a href={personHref(personId)}>{t.personPageLink}</a>.
        </p>
      </main>
    );
  }

  if (person.timeAccuracy === 'unknown') {
    return (
      <main className="shell">
        <PageHeader headingLevel={2} title={t.progressionsFallback} titleTerm="progression" />
        <p>
          <GlossaryText text={t.needsKnownTime(person.displayName || t.thisPerson)} />
        </p>
      </main>
    );
  }

  const usedMcMethod = load.kind === 'ready' && 'mcMethod' in load.data ? load.data.mcMethod : undefined;

  return (
    <main className="shell">
      <PageHeader
        headingLevel={2}
        title={person.displayName ? t.heading(person.displayName) : t.progressionsFallback}
        titleTerm="progression"
        titleAside={
          <Tooltip text={t.hint} label={t.hintInfoLabel} className="primitive-tooltip-icon">
            ?
          </Tooltip>
        }
        basis={basisLine}
        basisEditHref={null}
      />
      {/* A date selector with its steps only: Progressions does not animate (owner review 2026-11-11, #1442). The life-event picker sits beside Now (#1770, owner review 2026-11-19). */}
      <DateAnimationBar
        date={asOf}
        onDateChange={setAsOf}
        mode="date"
        trailing={
          <LifeEventPicker
            events={person.lifeEvents}
            inHeader
            onPick={(event) => {
              setAsOf(event.date);
            }}
          />
        }
      />
      <Notice tone="info">
        {searchBasis
          ? t.searchBasisNotice(person.displayName || t.thisPerson)
          : t.basisDifferenceNotice(person.displayName || t.thisPerson)}
      </Notice>
      <div className="progressions-controls">
        <Select
          label={t.techniqueLabel}
          value={technique}
          options={[
            { value: 'secondary', label: t.secondaryTechnique },
            { value: 'tertiary', label: t.tertiaryTechnique },
            { value: 'minor', label: t.minorTechnique },
          ]}
          onChange={(value) => {
            setTechnique(value as Technique);
          }}
        />
        {technique === 'secondary' && (
          <Select
            label={t.mcMethodLabel}
            value={mcMethod}
            options={[
              { value: 'quotidian', label: t.quotidianMethod },
              { value: 'naibod', label: t.naibodMethod },
              { value: 'solarArc', label: t.solarArcMethod },
              { value: 'naibodRa', label: t.naibodRaMethod },
              { value: 'solarArcRa', label: t.solarArcRaMethod },
            ]}
            onChange={(value) => {
              setMcMethod(value as ProgressedMcMethod);
            }}
          />
        )}
        <Select
          label={t.contactTargetLabel}
          value={contactTarget}
          options={PROGRESSION_CONTACT_TARGETS.map((target) => ({ value: target, label: t.contactTargets[target] }))}
          onChange={(value) => {
            const next = PROGRESSION_CONTACT_TARGETS.find((target) => target === value);
            if (next !== undefined) setContactTarget(next);
          }}
        />
      </div>

      {/* The result region: busy while the progressions (re)calculate, as the Astrocartography map is. */}
      <div aria-busy={load.kind === 'loading' || refreshing}>
        {load.kind === 'loading' && <StatusMessage kind="loading">{t.calculating}</StatusMessage>}

        {load.kind === 'error' && <StatusMessage kind="error">{t.error(load.message)}</StatusMessage>}

        {load.kind === 'ready' && (
          <>
            <p className="hint">
              {t.ageLine(
                `${formatFixed(load.data.ageInYears, 2)}${load.data.ageInYears < 0 ? ` ${t.beforeBirth}` : ''}`,
              )}
            </p>
            {usedMcMethod !== undefined && <p className="hint">{t.mcMethodLine(mcMethodLabel(t, usedMcMethod))}</p>}
            {usedMcMethod !== undefined && progressedAnglesKeepRigidShift(zodiac, usedMcMethod) && (
              <p className="hint">{timelineT.progressedAnglesRigidNote}</p>
            )}

            {/* The shared timing layout (#1234): contacts left, positions right, one column below 52rem. */}
            <div className="timing-layout">
              <div className="timing-layout-main">
                {contacts !== undefined && contacts.length > 0 && (
                  <section className="timing-card">
                    <SortableTable
                      caption={contactsCaption}
                      headingLevel={2}
                      columns={contactColumns(t, locale, contactTarget)}
                      rows={contacts}
                      getRowKey={(row) => `${row.bodyAKey}-${row.aspect}-${row.bodyBKey}`}
                      downloadFilename={deriveExportFilename(person.displayName, contactsCsvName, 'csv')}
                    />
                  </section>
                )}
                {contacts?.length === 0 && <p className="hint">{t.noContactsFor[contactTarget]}</p>}
              </div>
              <div className="timing-layout-side">
                {positions !== undefined && (
                  <section className="timing-card">
                    <SortableTable
                      caption={t.positionsCaption}
                      headingLevel={2}
                      columns={positionColumns(t, locale)}
                      rows={positions}
                      getRowKey={(row) => row.bodyKey}
                      downloadFilename={deriveExportFilename(person.displayName, 'progressions', 'csv')}
                    />
                  </section>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
