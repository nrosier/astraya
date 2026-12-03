/**
 * The content header (#506/#509): the page title and the current screen's own exports, together
 * — per `docs/ui/UI-UX_GUIDELINES.md`, "the content header contains the page title, compact
 * calculation basis, primary page action, and actions that affect only this page. It does not
 * repeat global navigation."
 *
 * Reads the exact same `export-registry.tsx` context the header's old global Export menu read:
 * a screen that calls `useRegisterExports` does not need to change at all for its exports to show
 * up here instead of (now: as well as) that global menu — moving them is a matter of which
 * component reads the registry, not a new registration mechanism. Current registrars include
 * `PreferencesView.tsx`, `EventSearchView.tsx`, `CorpusOverridesPanel.tsx` and `SortableTable.tsx`;
 * `AppNav.tsx`'s "This page" section was removed in the same change that introduced this
 * component, so a screen's exports now live only here.
 *
 * Deliberately not reusing `.app-nav-menu`/`.app-nav-group` (the header rail's dropdown classes):
 * those carry a `min-width: 64rem` override that opens the popup sideways, written for a narrow
 * rail — correct there, surprising on a full-width content page. New, page-scoped classes avoid
 * that coupling even though the shape (a toggle button, a popup list) is the same.
 */
/**
 * @module ui/PageHeader
 * @purpose Content-header primitive (#506/#509): page title (an h1, or an h2 section heading under a page-level h1, #1139), optional basis line with an Edit action (#1059), and the current screen's own registered exports, replacing the old global "This page" Export submenu.
 * @conventions Reads `export-registry.tsx`'s existing context directly — a screen's useRegisterExports call needs no change. Uses its own `useExclusiveOpen` instance (not the header's) for the export dropdown's open/close/Escape/outside-click behavior.
 * @exports PageHeader, BASIS_EDIT_HREF
 */
import { useDocumentTitle } from './document-title.js';
import { useEffect, useRef, useState } from 'react';
import type { GlossaryTermId } from './astro-glossary.messages.js';
import { GlossaryTerm } from './GlossaryTerm.js';
import { useExportItems, type ExportItem } from './export-registry.js';
import { useMessages } from './messages.js';
import { pageHeaderMessages } from './PageHeader.messages.js';
import { usePageActionsRef } from './page-actions-slot.js';
import { routeHref } from './route.js';
import { useExclusiveOpen } from './use-exclusive-open.js';

/** Where the basis line's Edit action goes by default: the Preferences astrology section (#1059). */
export const BASIS_EDIT_HREF = routeHref({ kind: 'preferences', section: 'astrology' });

/** The wrapper's classes: a section heading (#1139) or a return-chart header (#1140) adds its own modifier. */
function pageHeaderClass(headingLevel: 1 | 2, variant: 'return' | undefined): string {
  const classes = ['page-header'];
  if (headingLevel === 2) classes.push('page-header--section');
  if (variant === 'return') classes.push('page-header--return');
  return classes.join(' ');
}

interface ExportStatus {
  readonly kind: 'busy' | 'done' | 'error';
  readonly text: string;
}

export function PageHeader({
  title,
  titleTerm,
  subtitle,
  basis,
  basisEditHref = BASIS_EDIT_HREF,
  basisEditTarget = 'preferences',
  children,
  titleAside,
  headingLevel = 1,
  variant,
  compactActions = false,
}: {
  readonly title: string;
  /** A glossary term the title names: the title text itself opens that term's definition (#901). */
  readonly titleTerm?: GlossaryTermId | undefined;
  /** One sentence under the title saying what the page is for (#966). Set by some pages (e.g. AstrocartographyView, PdfExportBuilder, PreferencesView); omitted by the rest. */
  readonly subtitle?: string | undefined;
  /** A compact calculation-basis line, e.g. "Tropical · Placidus · Modern rulers". */
  readonly basis?: string | undefined;
  /**
   * Where the basis line's Edit action goes (#1059); defaults to the Preferences astrology section, `null` hides it.
   * A screen whose settings come from the person passes the person's settings link (#2120).
   */
  readonly basisEditHref?: string | null | undefined;
  /** Who owns the value the Edit link goes to (#2120): picks its accessible name. Defaults to 'preferences'. */
  readonly basisEditTarget?: 'preferences' | 'person' | undefined;
  /** The primary page action and anything else that belongs beside the title (e.g. a share link). */
  readonly children?: React.ReactNode;
  /** A small indicator read as part of the title, e.g. a save-status dot, placed directly after the title text (#896). */
  readonly titleAside?: React.ReactNode;
  /** 2 when a page-level h1 already sits above this header (the Tools pages, #1139); the title is then a section heading. */
  readonly headingLevel?: 1 | 2;
  /** `'return'` (#1140) marks a solar or lunar return chart header, whose title is set one token step smaller so it fits beside the action group. */
  readonly variant?: 'return' | undefined;
  /**
   * True where the action group holds a date field, a segmented range or Now beside the compact filter and Export menu
   * (the timing views, #2027, #2059): those controls then take the same compact height, as the owner decided, keeping
   * #1868's compact page-header actions.
   */
  readonly compactActions?: boolean;
}): React.JSX.Element {
  // The tab title follows the page heading (#1078).
  useDocumentTitle(title);
  const t = useMessages(pageHeaderMessages);
  const items = useExportItems();
  const dropdown = useExclusiveOpen<'export'>('page-header-export');
  const actionsRef = usePageActionsRef();
  const [status, setStatus] = useState<ExportStatus | undefined>(undefined);
  // The 'done' status clears itself after 3s; keep the timer so unmounting cancels it (no stray callback after teardown).
  const doneTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    return () => {
      window.clearTimeout(doneTimer.current);
    };
  }, []);
  const isOpen = dropdown.open === 'export';
  const Heading = headingLevel === 2 ? 'h2' : 'h1';
  const titleNode =
    titleTerm === undefined ? (
      title
    ) : (
      <GlossaryTerm id={titleTerm} className="page-header-term">
        {title}
      </GlossaryTerm>
    );

  const run = (label: string, action: () => void | Promise<void>): void => {
    dropdown.close();
    setStatus({ kind: 'busy', text: t.exportPreparing(label) });
    void Promise.resolve()
      .then(action)
      .then(() => {
        setStatus({ kind: 'done', text: t.exportDone(label) });
        window.clearTimeout(doneTimer.current);
        doneTimer.current = window.setTimeout(() => {
          setStatus((current) => (current?.kind === 'done' ? undefined : current));
        }, 3000);
      })
      .catch((error: unknown) => {
        setStatus({ kind: 'error', text: t.exportFailed(error instanceof Error ? error.message : String(error)) });
      });
  };

  const groups = new Map<string, ExportItem[]>();
  const ungrouped: ExportItem[] = [];
  for (const item of items) {
    if (item.group === undefined) ungrouped.push(item);
    else groups.set(item.group, [...(groups.get(item.group) ?? []), item]);
  }
  const itemButton = (item: ExportItem): React.JSX.Element => (
    <button
      key={item.key}
      type="button"
      className="page-header-export-item"
      disabled={item.disabled === true}
      onClick={() => {
        run(item.label, item.run);
      }}
    >
      {item.label}
    </button>
  );

  return (
    <div className={pageHeaderClass(headingLevel, variant)}>
      <div className="page-header-row">
        {titleAside === undefined ? (
          <Heading>{titleNode}</Heading>
        ) : (
          <div className="page-header-title">
            <Heading>{titleNode}</Heading>
            {titleAside}
          </div>
        )}
        {/* The top-right action group (#976): the page's primary action, its export menu, and any page-level control a
            screen portals in (the chart's Overlay settings and Extended settings), kept apart from view navigation. */}
        <div
          ref={actionsRef}
          className={compactActions ? 'page-header-actions page-header-actions--compact' : 'page-header-actions'}
        >
          {children}
          {items.length > 0 && (
            <div
              ref={dropdown.groupRef('export')}
              className={isOpen ? 'page-header-export open' : 'page-header-export'}
              onBlur={(event) => {
                dropdown.onGroupBlur('export', event);
              }}
            >
              {/* `aria-label` pins the accessible name to just the label: Chromium folds the CSS-
                generated caret (`.page-header-export-toggle::after`) into a name otherwise, same
                reasoning `AppNav.tsx`'s own `NavGroup` button already documents. */}
              <button
                type="button"
                ref={dropdown.buttonRef('export')}
                className="page-header-export-toggle"
                aria-label={t.exportLabel}
                aria-expanded={isOpen}
                aria-controls={isOpen ? 'page-header-export-menu' : undefined}
                onClick={() => {
                  dropdown.toggle('export');
                }}
              >
                {t.exportLabel}
              </button>
              {isOpen && (
                <div id="page-header-export-menu" className="page-header-export-menu" aria-label={t.exportLabel}>
                  {ungrouped.map(itemButton)}
                  {[...groups].map(([group, groupItems]) => (
                    <div key={group} className="page-header-export-group">
                      <p className="page-header-export-group-heading">{group}</p>
                      {groupItems.map(itemButton)}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      {subtitle !== undefined && <p className="page-header-subtitle">{subtitle}</p>}
      {basis !== undefined && (
        <div className="page-header-basis-row">
          <p className="hint page-header-basis">{basis}</p>
          {basisEditHref !== null && (
            <a
              className="page-header-basis-edit"
              href={basisEditHref}
              aria-label={basisEditTarget === 'person' ? t.editBasisPersonLabel : t.editBasisLabel}
            >
              {t.editBasis}
            </a>
          )}
        </div>
      )}
      {status !== undefined && (
        <p
          className={`status page-header-export-status ${status.kind}`}
          role={status.kind === 'error' ? 'alert' : 'status'}
        >
          {status.text}
        </p>
      )}
    </div>
  );
}
