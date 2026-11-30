/**
 * @module ChartViewAspects
 * @purpose Renders the Aspects chart view tables (aspects, antiscia, declinations, midpoints) and their columns.
 * @conventions Moved out of ChartView.tsx (#817); the aspects table shows Applying as a dot plus label and the family as muted text on screen only (#815), while `render` stays plain text for copy, CSV and the PDF; takes the chart data and message bundle as arguments and never imports ChartView. The fixed-stars table moved to ChartViewPlacements (#815).
 * @exports AspectIcon, AspectState, AspectContactFilter, isContactFilterActive, isToneFilterActive, toneShown, EmptyFilterNote, filterAspectRowsByContactFilter, aspectColumns, declinationColumns, antisciaColumns, midpointTreeColumns, allMidpointsColumns, renderAspectsTable
 */
import { StatusMessage } from './primitives/StatusMessage.js';
import { formatOrb } from './format.js';
import {
  aspectByKey,
  aspectHarmonicFamily,
  aspectTone,
  type AspectMotion,
  type AspectTone,
} from '../astrology/aspects.js';
import { aspectMotionPresentationOf, type AspectMotionLabels } from './aspect-motion.js';
import {
  allMidpointsRows,
  antisciaRows,
  aspectRows,
  declinationContactRows,
  filterAspectRowsByHarmonicFamily,
  midpointTreeRows,
  type AllMidpointsRow,
  type AntisciaRow,
  type AspectRow,
  type DeclinationContactRow,
  type MidpointTreeRow,
  type PointVisibilityOptions,
} from '../domain/chart-tables.js';
import { type ChartData } from '../domain/chart-compute.js';
import { deriveExportFilename } from '../domain/export-filename.js';
import { aspectDisplayName, bodyDisplayName } from './astro-names.messages.js';
import { degreeColumns } from './ChartViewPlacements.js';
import type { chartViewMessages } from './ChartView.messages.js';
import { aspectSelectionKey, selectColumn, type TableSelection } from './table-selection.js';
import { isContactShown, isMajorAspect, type AspectFamilyKey, type OrbCaps } from './aspect-family-filter.js';
import { SortableTable } from './SortableTable.js';
import type { TableColumn } from './table-sort.js';
import type { Locale } from '../interpretation/schema.js';

function familyText(row: AspectRow): string {
  const family = aspectHarmonicFamily(row.aspectKey);
  return family === undefined ? '' : `H${String(family)}`;
}

/**
 * The aspect marks (#1532), keyed by the `ASPECTS` keys. Each mark is drawn in a 24-unit box with `currentColor`
 * strokes; its tone (`aspect-icon--<tone>`) comes from `aspectTone`, as the wheel's `data-tone` does.
 */
const ASPECT_ICONS: Readonly<Record<string, { readonly shapes: React.ReactNode }>> = {
  conjunction: {
    shapes: (
      <>
        <circle cx="12" cy="12" r="4" />
        <line x1="12" y1="4" x2="12" y2="1" />
      </>
    ),
  },
  sextile: {
    shapes: (
      <>
        <line x1="12" y1="3" x2="12" y2="21" />
        <line x1="4.2" y1="7.5" x2="19.8" y2="16.5" />
        <line x1="4.2" y1="16.5" x2="19.8" y2="7.5" />
      </>
    ),
  },
  square: { shapes: <rect x="6" y="6" width="12" height="12" /> },
  trine: { shapes: <polygon points="12,5 19,18 5,18" /> },
  opposition: {
    shapes: (
      <>
        <circle cx="5" cy="12" r="3" />
        <circle cx="19" cy="12" r="3" />
        <line x1="8" y1="12" x2="16" y2="12" />
      </>
    ),
  },
  quincunx: {
    shapes: (
      <>
        <line x1="4" y1="7" x2="20" y2="7" />
        <line x1="12" y1="7" x2="6" y2="19" />
        <line x1="12" y1="7" x2="18" y2="19" />
      </>
    ),
  },
};

/** The aspect's mark before its name on screen (#1532); no mark for an aspect outside the six, and `aria-hidden` since the name is already in the cell. The tone comes from `aspectTone`. */
export function AspectIcon({ aspectKey }: { readonly aspectKey: string }): React.JSX.Element | null {
  const icon = ASPECT_ICONS[aspectKey];
  if (icon === undefined) return null;
  return (
    <svg
      className={`aspect-icon aspect-icon--${aspectTone(aspectKey)}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      aria-hidden="true"
      focusable="false"
    >
      {icon.shapes}
    </svg>
  );
}

/**
 * The dot-plus-label state marker (#815, #2087); the Consultation and Transit tables reuse it. The class follows `motion`
 * when given and otherwise the legacy `applying` boolean, so callers that pass only the boolean render as before.
 */
export function AspectState({
  applying,
  motion,
  label,
}: {
  readonly applying: boolean;
  readonly motion?: AspectMotion;
  readonly label: string;
}): React.JSX.Element {
  const modifier = motion ?? (applying ? 'applying' : 'separating');
  return (
    <span className={`aspect-state aspect-state--${modifier}`}>
      <span className="aspect-state-dot" aria-hidden="true" />
      {label}
    </span>
  );
}

/** The four motion labels from the catalogue, in the shape `aspect-motion` expects (#2087). */
function motionLabels(t: typeof chartViewMessages.en): AspectMotionLabels {
  return { applying: t.applying, separating: t.separating, exact: t.exact, indeterminate: t.indeterminate };
}

export function aspectColumns(
  t: typeof chartViewMessages.en,
  locale: Locale,
  selection?: TableSelection,
): readonly TableColumn<AspectRow>[] {
  return [
    ...(selection === undefined
      ? []
      : [
          selectColumn<AspectRow>(
            t,
            selection,
            (row) =>
              selection.selectableBodies.has(row.bodyAKey) && selection.selectableBodies.has(row.bodyBKey)
                ? aspectSelectionKey(row)
                : undefined,
            (row) =>
              `${bodyDisplayName(row.bodyAKey, locale)} ${aspectDisplayName(row.aspectKey, locale)} ${bodyDisplayName(row.bodyBKey, locale)}`,
            undefined,
            true,
          ),
        ]),
    {
      key: 'bodyAName',
      label: t.bodyALabel,
      valueOf: (row) => row.bodyAName,
      render: (row) => bodyDisplayName(row.bodyAKey, locale),
    },
    {
      key: 'aspect',
      label: t.aspectLabel,
      labelHelp: { text: t.aspectTooltip },
      valueOf: (row) => row.aspect,
      render: (row) => aspectDisplayName(row.aspectKey, locale),
      // Screen only: the mark sits before the name (#1532); copy, CSV and the PDF keep the plain name from `render`.
      renderCell: (row) => (
        <>
          <AspectIcon aspectKey={row.aspectKey} />
          {aspectDisplayName(row.aspectKey, locale)}
        </>
      ),
    },
    {
      key: 'bodyBName',
      label: t.bodyBLabel,
      valueOf: (row) => row.bodyBName,
      render: (row) => bodyDisplayName(row.bodyBKey, locale),
    },
    { key: 'orb', label: t.orbLabel, align: 'end', valueOf: (row) => row.orb, render: (row) => formatOrb(row.orb) },
    {
      key: 'applying',
      label: t.applyingLabel,
      labelHelp: { text: t.applyingTooltip },
      valueOf: (row) => row.applying,
      // Plain text for copy, CSV and the PDF (which reuses these columns); the dot-plus-label state is the screen cell only (#815).
      // The label comes from the motion state (#2087); a legacy row with only `applying` keeps its old label.
      render: (row) => aspectMotionPresentationOf(row, motionLabels(t)).label,
      renderCell: (row) => {
        const presentation = aspectMotionPresentationOf(row, motionLabels(t));
        return <AspectState applying={row.applying} motion={presentation.modifier} label={presentation.label} />;
      },
    },
    {
      key: 'harmonicFamily',
      label: t.harmonicFamilyLabel,
      labelHelp: { text: t.harmonicFamilyTooltip },
      align: 'end',
      valueOf: (row) => aspectHarmonicFamily(row.aspectKey) ?? 0,
      render: (row) => familyText(row),
      // Plain muted text, not a Badge (#815 decision): the family is a tag on the row, not a state.
      renderCell: (row) => <span className="data-table-muted">{familyText(row)}</span>,
    },
  ];
}

export function declinationColumns(
  t: typeof chartViewMessages.en,
  locale: Locale,
): readonly TableColumn<DeclinationContactRow>[] {
  return [
    {
      key: 'bodyAName',
      label: t.bodyALabel,
      valueOf: (row) => row.bodyAName,
      render: (row) => bodyDisplayName(row.bodyAKey, locale),
    },
    {
      key: 'bodyBName',
      label: t.bodyBLabel,
      valueOf: (row) => row.bodyBName,
      render: (row) => bodyDisplayName(row.bodyBKey, locale),
    },
    {
      key: 'kind',
      label: t.kindLabel,
      labelHelp: { text: t.declinationKindTooltip },
      valueOf: (row) => row.kind,
      render: (row) => t[row.kind],
    },
    { key: 'orb', label: t.orbLabel, align: 'end', valueOf: (row) => row.orb, render: (row) => formatOrb(row.orb) },
  ];
}

export function antisciaColumns(t: typeof chartViewMessages.en, locale: Locale): readonly TableColumn<AntisciaRow>[] {
  return [
    {
      key: 'bodyName',
      label: t.bodyLabel,
      valueOf: (row) => row.bodyName,
      render: (row) => bodyDisplayName(row.bodyKey, locale),
    },
    {
      key: 'contactName',
      label: t.contactLabel,
      valueOf: (row) => row.contactName,
      render: (row) => bodyDisplayName(row.contactKey, locale),
    },
    {
      key: 'kind',
      label: t.kindLabel,
      labelHelp: { text: t.antisciaKindTooltip },
      valueOf: (row) => row.kind,
      render: (row) => (row.kind === 'antiscion' ? t.antiscion : t.contraAntiscion),
    },
    { key: 'orb', label: t.orbLabel, align: 'end', valueOf: (row) => row.orb, render: (row) => formatOrb(row.orb) },
  ];
}

/**
 * The 90°-dial midpoint-tree table's columns (#556): which body sits on which pair's dial
 * point, the midpoint longitude itself (sign/degree/minute/second, reusing `degreeColumns`),
 * and the orb of the hit.
 */
export function midpointTreeColumns(
  t: typeof chartViewMessages.en,
  locale: Locale,
): readonly TableColumn<MidpointTreeRow>[] {
  return [
    {
      key: 'bodyName',
      label: t.bodyLabel,
      valueOf: (row) => row.bodyName,
      render: (row) => bodyDisplayName(row.bodyKey, locale),
    },
    {
      key: 'pair',
      label: t.pairLabel,
      valueOf: (row) => `${row.pairAName}/${row.pairBName}`,
      render: (row) => `${bodyDisplayName(row.pairAKey, locale)}/${bodyDisplayName(row.pairBKey, locale)}`,
    },
    ...degreeColumns<MidpointTreeRow>(t, locale),
    { key: 'orb', label: t.orbLabel, valueOf: (row) => row.orb, render: (row) => formatOrb(row.orb) },
  ];
}

/** The all-pairs midpoint table's columns (#555): every body pair's near ("direct") and far ("indirect") midpoint. */
export function allMidpointsColumns(
  t: typeof chartViewMessages.en,
  locale: Locale,
): readonly TableColumn<AllMidpointsRow>[] {
  return [
    {
      key: 'bodyAName',
      label: t.bodyALabel,
      valueOf: (row) => row.bodyAName,
      render: (row) => bodyDisplayName(row.bodyAKey, locale),
    },
    {
      key: 'bodyBName',
      label: t.bodyBLabel,
      valueOf: (row) => row.bodyBName,
      render: (row) => bodyDisplayName(row.bodyBKey, locale),
    },
    {
      key: 'kind',
      label: t.kindLabel,
      labelHelp: { text: t.midpointKindTooltip },
      valueOf: (row) => row.kind,
      render: (row) => (row.kind === 'direct' ? t.directMidpoint : t.indirectMidpoint),
    },
    ...degreeColumns<AllMidpointsRow>(t, locale),
  ];
}

/**
 * The wheel's own contact filter (#1063, #1333): the aspect families, the orb caps, the preset's minor-natal switch and
 * the instrument bar's Hard, Soft and Minor pills (#1532), so the Aspects table lists what the wheel draws.
 */
export interface AspectContactFilter {
  readonly families: ReadonlySet<AspectFamilyKey>;
  readonly orbCaps?: OrbCaps | undefined;
  readonly suppressMinorNatal?: boolean | undefined;
  /** The tones the wheel draws; absent or all three means no tone filter. */
  readonly tones?: ReadonlySet<AspectTone> | undefined;
}

/** True when a pill is off, so some tone is hidden from the wheel (#1532). */
export function isToneFilterActive(tones: ReadonlySet<AspectTone> | undefined): boolean {
  return tones !== undefined && tones.size < 3;
}

/** A key outside the catalogue has no tone, so the pills never hide it. */
export function toneShown(aspectKey: string, tones: ReadonlySet<AspectTone> | undefined): boolean {
  const tone = aspectByKey(aspectKey)?.tone;
  return tones === undefined || tone === undefined || tones.has(tone);
}

/** True when the families, orb caps or the preset's major-only switch can remove contacts. */
export function isContactFilterActive(filter: AspectContactFilter | undefined): boolean {
  return (
    filter !== undefined &&
    (filter.families.size > 0 ||
      filter.orbCaps !== undefined ||
      filter.suppressMinorNatal === true ||
      isToneFilterActive(filter.tones))
  );
}

/** The empty-state note (#1333) shown in place of the Aspects table or the matrix grid when the filters leave no contacts. */
export function EmptyFilterNote({ text }: { readonly text: string }): React.JSX.Element {
  return <StatusMessage kind="empty">{text}</StatusMessage>;
}

/** Keeps the rows the wheel and the aspect matrix still show: the same `isContactShown` test, then the preset's major-only switch. */
export function filterAspectRowsByContactFilter(
  rows: readonly AspectRow[],
  filter: AspectContactFilter | undefined,
): readonly AspectRow[] {
  if (filter === undefined) return rows;
  return rows.filter(
    (row) =>
      isContactShown(
        { aKey: row.bodyAKey, bKey: row.bodyBKey, aspectKey: row.aspectKey, orb: row.orb },
        filter.families,
        filter.orbCaps,
      ) &&
      (filter.suppressMinorNatal !== true || isMajorAspect(row.aspectKey)) &&
      toneShown(row.aspectKey, filter.tones),
  );
}

/** The Aspects view's tables (#511), one case of the old `renderTableTab`. */
export function renderAspectsTable(
  data: ChartData,
  displayName: string,
  pointVisibility: PointVisibilityOptions,
  t: typeof chartViewMessages.en,
  locale: Locale,
  selection?: TableSelection,
  aspectHarmonicFamilyFilter?: number,
  contactFilter?: AspectContactFilter,
): React.ReactNode {
  const unfilteredRows = filterAspectRowsByHarmonicFamily(
    aspectRows(data, pointVisibility),
    aspectHarmonicFamilyFilter,
  );
  const rows = filterAspectRowsByContactFilter(unfilteredRows, contactFilter);
  const emptyByFilter = rows.length === 0 && unfilteredRows.length > 0 && isContactFilterActive(contactFilter);
  const declinationRows = declinationContactRows(data);
  const antiscionRows = antisciaRows(data);
  const midpointTreeHitRows =
    pointVisibility.dial90Visible === true ? midpointTreeRows(data, pointVisibility.midpointTreeOrb) : [];
  const allMidpointRows = pointVisibility.midpointsVisible === true ? allMidpointsRows(data) : [];
  return (
    <>
      {emptyByFilter ? (
        <EmptyFilterNote text={t.emptyFilterNote} />
      ) : (
        <SortableTable
          caption={t.aspectsCaption}
          captionTerm="aspect"
          columns={aspectColumns(t, locale, selection)}
          rows={rows}
          getRowKey={(row) => `${row.bodyAKey}-${row.aspect}-${row.bodyBKey}`}
          selectedRowKey={(() => {
            const chosen =
              selection?.selectedKey === undefined
                ? undefined
                : rows.find((row) => aspectSelectionKey(row) === selection.selectedKey);
            return chosen === undefined ? undefined : `${chosen.bodyAKey}-${chosen.aspect}-${chosen.bodyBKey}`;
          })()}
          downloadFilename={deriveExportFilename(displayName, 'aspects', 'csv')}
        />
      )}
      {antiscionRows.length > 0 && (
        <SortableTable
          caption={t.antisciaCaption}
          columns={antisciaColumns(t, locale)}
          rows={antiscionRows}
          getRowKey={(row) => `${row.bodyKey}-${row.kind}-${row.contactKey}`}
          downloadFilename={deriveExportFilename(displayName, 'antiscia', 'csv')}
        />
      )}
      {declinationRows.length > 0 && (
        <SortableTable
          caption={t.declinationsCaption}
          captionTerm="declination"
          columns={declinationColumns(t, locale)}
          rows={declinationRows}
          getRowKey={(row) => `${row.bodyAKey}-${row.kind}-${row.bodyBKey}`}
          downloadFilename={deriveExportFilename(displayName, 'declinations', 'csv')}
        />
      )}
      {midpointTreeHitRows.length > 0 && (
        <SortableTable
          caption={t.midpointTreeCaption}
          columns={midpointTreeColumns(t, locale)}
          rows={midpointTreeHitRows}
          getRowKey={(row) => `${row.bodyKey}-${row.pairAKey}-${row.pairBKey}`}
          downloadFilename={deriveExportFilename(displayName, 'midpoint-tree', 'csv')}
        />
      )}
      {allMidpointRows.length > 0 && (
        <SortableTable
          caption={t.allMidpointsCaption}
          columns={allMidpointsColumns(t, locale)}
          rows={allMidpointRows}
          getRowKey={(row) => `${row.bodyAKey}-${row.bodyBKey}-${row.kind}`}
          downloadFilename={deriveExportFilename(displayName, 'midpoints', 'csv')}
        />
      )}
    </>
  );
}
