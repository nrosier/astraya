/**
 * @module App
 * @purpose Top-level application shell: hash-based routing between every screen, the header (account/sync/language/theme controls) laid out by WorkspaceShell as a collapsible rail, and the lazy-loading boundary for non-landing screens.
 * @conventions Hash routing via `parseRoute()`/`route.js` rather than a router library; every screen not needed by the landing route (the ten person-scoped screens, AdminPanel/export-builder/corpus admin screens, and About/Changelog/SetPasswordForm/SetupForm) is behind `lazy(() => import(...))` per the bundle-size budget (#338, #494); `Stored` gates routes needing the local IndexedDB store; a route error boundary around the screen slot (#2112).
 * @exports App
 */
import { DocumentTitle } from './document-title.js';
import { lazy, Suspense, useEffect, useEffectEvent, useRef, useState } from 'react';
import { registerServiceWorker } from '../pwa/register.js';
import { startWarming } from '../pwa/warm-status.js';
import { loadZoneData } from '../time/zone-data.js';
import { StatusMessage } from './primitives/StatusMessage.js';
import { AccountPanel } from './AccountPanel.js';
import { appMessages } from './App.messages.js';
import { EphemerisProviderProvider, useEphemerisProvider } from './EphemerisProviderContext.js';
import { useMessages } from './messages.js';
import { People } from './People.js';
import { AdminNav } from './AdminNav.js';
import { AppNav } from './AppNav.js';
import { ExportRegistryProvider } from './export-registry.js';
import { PageActionsProvider } from './page-actions-slot.js';
import { WorkspaceUtilityProvider } from './workspace-utility-slot.js';
import { PwaStatus } from './PwaStatus.js';
import { RailCollapseButton } from './RailCollapseButton.js';
import { SidebarFooter } from './SidebarFooter.js';
import { canonicalPeopleHash, parseRoute, pdfBuilderKey, routeShowsBackLink } from './route.js';
import { writeLastChart } from './last-chart.js';
import { SessionProvider, useStoreStatus } from './session-context.js';
import { AccountPreferencesNotices } from './AccountPreferencesNotices.js';
import { StoreProvider } from './store-context.js';
import { RouteErrorBoundary } from './RouteErrorBoundary.js';
import { useCalculationSettingsMigration } from './use-calculation-settings-migration.js';
import { PersonSectionLayout } from './SectionLayout.js';
import { sectionTabsFor } from './SectionNav.js';
import { ToolsLayout } from './ToolsLayout.js';
import { activeToolKey } from './feature-registry.js';
import { WorkspaceShell } from './WorkspaceShell.js';
import type { Route } from './route.js';
import { BackLink } from './BackLink.js';
import { trackNavigation } from './nav-history.js';
import { failureText } from './api-error.js';

/**
 * The screens that are not on the path to first paint, behind dynamic `import()`s (#338).
 *
 * Everything the landing route (`#/people`) needs stays statically imported above. The ten
 * person-scoped screens between them reach most of `src/chart/**` and `src/domain/**`, and
 * `AdminPanel` is a screen almost nobody has a route to — none of which a first-time visitor
 * should download before anything renders. Same pattern as the ephemeris engine and the
 * interpretation corpus, which are already fetched at runtime rather than inlined.
 *
 * The ten share one `personScreens()` call on purpose, so Vite emits one chunk they all
 * reuse rather than ten overlapping ones — see `person-screens.ts`.
 */
const personScreens = () => import('./person-screens.js');
const AstrocartographyView = lazy(async () => ({ default: (await personScreens()).AstrocartographyView }));
const ChartView = lazy(async () => ({ default: (await personScreens()).ChartView }));
const CompositeView = lazy(async () => ({ default: (await personScreens()).CompositeView }));
const ConsultationView = lazy(async () => ({ default: (await personScreens()).ConsultationView }));
const DraconicView = lazy(async () => ({ default: (await personScreens()).DraconicView }));
const HarmonicView = lazy(async () => ({ default: (await personScreens()).HarmonicView }));
const HeliocentricView = lazy(async () => ({ default: (await personScreens()).HeliocentricView }));
const Overview = lazy(async () => ({ default: (await personScreens()).Overview }));
const PeriodicTransitView = lazy(async () => ({ default: (await personScreens()).PeriodicTransitView }));
const PersonForm = lazy(async () => ({ default: (await personScreens()).PersonForm }));
const ProfectionsView = lazy(async () => ({ default: (await personScreens()).ProfectionsView }));
const ProgressionsView = lazy(async () => ({ default: (await personScreens()).ProgressionsView }));
const RelocatedChartView = lazy(async () => ({ default: (await personScreens()).RelocatedChartView }));
const ReturnView = lazy(async () => ({ default: (await personScreens()).ReturnView }));
const LunarPhaseReturnView = lazy(async () => ({ default: (await personScreens()).LunarPhaseReturnView }));
const RiseSetView = lazy(async () => ({ default: (await personScreens()).RiseSetView }));
const TrutineView = lazy(async () => ({ default: (await personScreens()).TrutineView }));
const ReportScreen = lazy(async () => ({ default: (await personScreens()).ReportScreen }));
const SolarArcView = lazy(async () => ({ default: (await personScreens()).SolarArcView }));
const PrimaryDirectionsView = lazy(async () => ({ default: (await personScreens()).PrimaryDirectionsView }));
const SynastryView = lazy(async () => ({ default: (await personScreens()).SynastryView }));
const TransitView = lazy(async () => ({ default: (await personScreens()).TransitView }));
const TimingTimelineView = lazy(async () => ({ default: (await personScreens()).TimingTimelineView }));
const RectificationView = lazy(async () => ({ default: (await import('./RectificationView.js')).RectificationView }));
const ElectionalView = lazy(async () => ({ default: (await import('./ElectionalView.js')).ElectionalView }));
const HoraryView = lazy(async () => ({ default: (await import('./HoraryView.js')).HoraryView }));
const EclipsesView = lazy(async () => ({ default: (await import('./EclipsesView.js')).EclipsesView }));
const GraphicEphemerisView = lazy(async () => ({
  default: (await import('./GraphicEphemerisView.js')).GraphicEphemerisView,
}));
const SkyTimesView = lazy(async () => ({ default: (await import('./SkyTimesView.js')).SkyTimesView }));
const CyclesView = lazy(async () => ({ default: (await import('./CyclesView.js')).CyclesView }));
const EventSearchView = lazy(async () => ({ default: (await import('./EventSearchView.js')).EventSearchView }));
const PdfExportBuilder = lazy(async () => ({ default: (await import('./PdfExportBuilder.js')).PdfExportBuilder }));
const PreferencesView = lazy(async () => ({ default: (await import('./PreferencesView.js')).PreferencesView }));
const AdminPanel = lazy(async () => ({ default: (await import('./AdminPanel.js')).AdminPanel }));
const AdminUsagePanel = lazy(async () => ({ default: (await import('./AdminPanel.js')).AdminUsagePanel }));
const CorpusOverridesPanel = lazy(async () => ({
  default: (await import('./CorpusOverridesPanel.js')).CorpusOverridesPanel,
}));
const CorpusCandidatesPanel = lazy(async () => ({
  default: (await import('./CorpusCandidatesPanel.js')).CorpusCandidatesPanel,
}));
const SharedChartView = lazy(async () => ({ default: (await import('./SharedChartView.js')).SharedChartView }));
// None of these four need the landing route either (#494): About/Changelog/SetPasswordForm/
// SetupForm were statically imported by oversight, pulling their content (and Changelog's own
// changelog text) into the eager entry chunk despite this file's own stated "everything the
// landing route needs stays statically imported above" policy.
const About = lazy(async () => ({ default: (await import('./About.js')).About }));
const Changelog = lazy(async () => ({ default: (await import('./Changelog.js')).Changelog }));
const SetPasswordForm = lazy(async () => ({ default: (await import('./SetPasswordForm.js')).SetPasswordForm }));
const SetupForm = lazy(async () => ({ default: (await import('./SetupForm.js')).SetupForm }));

/**
 * The routes that need the local store, gated in the one place that reports its state.
 *
 * A browser that refuses the store (private mode, storage disabled) breaks exactly the screens that
 * need it instead of the whole shell. The failure is rendered: falling back to memory would lose
 * everything typed, silently, at the next reload.
 */
function Stored({ children }: { children: React.ReactNode }): React.JSX.Element {
  const status = useStoreStatus();
  const t = useMessages(appMessages);

  if (status.kind === 'opening') {
    return (
      <main className="shell shell--loading">
        <StatusMessage kind="loading">{t.openingLocalData}</StatusMessage>
      </main>
    );
  }

  if (status.kind === 'failed') {
    return (
      <main className="shell">
        <DocumentTitle heading={t.noLocalStorage} />
        <h1>{t.noLocalStorage}</h1>
        <StatusMessage kind="error">{t.noLocalStorageWarning(status.message)}</StatusMessage>
        <p>{t.noLocalStorageHint}</p>
      </main>
    );
  }

  // The provider itself is mounted once above the header and the screens (`StoreFrame`), so the
  // header's navigation can read the person too (#421); this only gates on the store being usable.
  return <>{children}</>;
}

/** Shown while a lazily-loaded screen's chunk is in flight (#338) — the same line and shape `Stored` uses while opening the database, so a slow network and slow storage look the same rather than inventing a second idiom. */
function LoadingScreen(): React.JSX.Element {
  const t = useMessages(appMessages);
  return (
    <main className="shell shell--loading">
      <StatusMessage kind="loading">{t.loadingScreen}</StatusMessage>
    </main>
  );
}

/**
 * Application shell.
 *
 * Deliberately thin: its job is routing and proving the boundaries hold — worker, CSP,
 * version, AGPL obligations. Hash routing rather than a router library: the app is a
 * handful of screens, and a hash keeps every URL shareable as a plain static file.
 */
/**
 * The skip link points at `#main-content`, but this app routes on the URL hash (`#/people`), so
 * letting the browser follow that link would change the route. It moves focus (and scroll) to
 * the content instead, leaving the address alone.
 */
function skipToContent(event: React.MouseEvent<HTMLAnchorElement>): void {
  event.preventDefault();
  document.getElementById('main-content')?.focus();
}

/** The sub-view section a route belongs to (Tools or a person section), or `null` for a screen on its own. */
function sectionOf(route: Route): string | null {
  return activeToolKey(route) !== null ? 'tools' : (sectionTabsFor(route)?.section ?? null);
}

export function App(): React.JSX.Element {
  return (
    <EphemerisProviderProvider>
      <AppShell />
    </EphemerisProviderProvider>
  );
}

/**
 * Provides the open store (or `undefined` while it is opening or failed) to everything below, header
 * included (#421): the header's navigation shows whose chart a person's screen is, which needs the
 * person, and the screens used to open the store themselves one level too low for that. Mounted once,
 * so the provider never changes type when the store arrives and the header is not remounted.
 */
function StoreFrame({ children }: { children: React.ReactNode }): React.JSX.Element {
  const status = useStoreStatus();
  // Moves the device's chart settings onto existing people once (#806).
  useCalculationSettingsMigration();
  return <StoreProvider store={status.kind === 'ready' ? status.store : undefined}>{children}</StoreProvider>;
}

function AppShell(): React.JSX.Element {
  const t = useMessages(appMessages);
  const [route, setRoute] = useState(() => window.location.hash);
  const { provider, error: engineError } = useEphemerisProvider();
  const [seVersion, setSeVersion] = useState<string>();
  const [versionError, setVersionError] = useState<string>();
  // The time-zone data (#1794): every chart path reaches the synchronous time functions through the shell, so the
  // shell waits for this load before it renders a screen. Not a new message: the same "loading" line as the ephemeris.
  const [zoneDataLoaded, setZoneDataLoaded] = useState(false);
  const [zoneDataError, setZoneDataError] = useState<string>();
  const engineStatus =
    engineError ??
    versionError ??
    zoneDataError ??
    (seVersion === undefined || !zoneDataLoaded ? t.loadingEphemeris : 'ready');
  const isFirstRoute = useRef(true);
  const previousSection = useRef<string | null>(null);
  const routePath = route.split('?')[0] ?? route;
  // The whole route (with its query) as it is when the effect below runs; the effect itself follows the path only.
  const routeNow = useEffectEvent(() => route);
  const headerRef = useRef<HTMLElement>(null);

  // Before the route listener below, so a Back link rendered for the new route already knows where it is (#652).
  useEffect(() => trackNavigation(), []);

  useEffect(() => {
    const onHashChange = (): void => {
      setRoute(window.location.hash);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
    };
  }, []);

  // The root (and any unknown hash) is the People page (#1730): show its canonical `#/people` in the address
  // bar. `replaceState` adds no history entry, so Back still works; `canonicalPeopleHash` returns undefined
  // for `#/people`, so the rewrite cannot loop.
  useEffect(() => {
    const canonical = canonicalPeopleHash(route);
    if (canonical === undefined) return;
    history.replaceState(history.state, '', canonical);
    setRoute(canonical);
  }, [route]);

  useEffect(() => {
    // A hash change swaps `<main>`'s entire contents for another screen's, but doesn't
    // reload the document — so unlike a real page load, nothing tells a screen-reader
    // user that navigation happened or where they landed; focus is simply abandoned on
    // whatever DOM node the previous screen's now-removed element used to be, which
    // browsers resolve to `<body>` (#69). Move focus to the new screen's `<h1>` on every
    // navigation after the first, giving keyboard/AT users the same "you're on a new
    // page" signal a full page load gives for free. Skipped on the initial mount: focus
    // there should stay wherever the browser already put it.
    const target = parseRoute(routeNow());
    const section = sectionOf(target);
    const previous = previousSection.current;
    previousSection.current = section;
    if (isFirstRoute.current) {
      isFirstRoute.current = false;
      return;
    }
    // Changing sub-view inside one section (Tools, a person's Transits & Forecast, ...) keeps focus on the link or
    // Select that was just used (#2108 owner decision); only entering a section or another screen moves it.
    if (section !== null && section === previous) return;
    // A link to one section of Preferences lands on that section's heading, which the screen focuses itself.
    if (target.kind === 'preferences' && target.section !== undefined) return;
    function focusHeading(): boolean {
      // The section `<h1>` sits in `#main-content`, outside the screen's own `main.shell`.
      const heading = document.querySelector<HTMLElement>('#main-content h1');
      if (heading === null) return false;
      if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
      heading.focus();
      return true;
    }
    if (focusHeading()) return;
    // No heading yet means a lazily-loaded screen whose chunk is still in flight (#338) —
    // this effect runs against the Suspense fallback, not the screen. Reading the DOM once
    // would silently drop the announcement for exactly the navigations that took long
    // enough to need one, so watch until the real heading lands instead.
    const observer = new MutationObserver(() => {
      if (focusHeading()) observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
    };
    // The path alone: opening another section of the same chart (`?section=…`) is not a new page, and must
    // not pull focus away from the tab or menu item that was just used.
  }, [routePath]);

  useEffect(() => {
    let cancelled = false;
    loadZoneData().then(
      () => {
        if (!cancelled) setZoneDataLoaded(true);
      },
      (error: unknown) => {
        if (!cancelled) setZoneDataError(failureText(error));
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (provider === undefined) return undefined;
    // A mutable holder rather than a `let`: TypeScript narrows a closed-over
    // boolean to its initial literal, which makes the guards below look dead.
    const effect = { cancelled: false };

    void provider
      .version()
      .then((version) => {
        if (!effect.cancelled) setSeVersion(version);
      })
      .catch((error: unknown) => {
        // Shown rather than logged. A silent ephemeris failure is precisely the
        // bug class this project is built to avoid.
        if (!effect.cancelled) setVersionError(failureText(error));
      });

    return () => {
      effect.cancelled = true;
    };
  }, [provider]);

  useEffect(() => {
    // Below 64rem the header is still a horizontal bar (one row, wrapping to two when the
    // navigation does not fit), so anchors and focus have to scroll clear of its real height, not
    // a fixed one (#421). At >=64rem it is a left rail instead; app.css's own `min-width: 64rem`
    // override replaces this measured value with a small constant there; see `html` there.
    const header = headerRef.current;
    if (header === null || typeof ResizeObserver === 'undefined') return undefined;
    const apply = (): void => {
      document.documentElement.style.setProperty(
        '--app-header-size',
        `${String(header.getBoundingClientRect().height)}px`,
      );
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(header);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty('--app-header-size');
    };
  }, []);

  useEffect(() => {
    // Dev mode only, never registered: a service worker caching `npm run dev`'s
    // requests would fight Vite's HMR, which serves the same paths differently
    // on every reload.
    if (!import.meta.env.PROD) return;
    registerServiceWorker();
    startWarming();
  }, []);

  const parsed = parseRoute(route);
  // No screen (and so no chart) mounts before the zone data is ready (#1794). Until then the loading line stands in;
  // if the load failed, its error is shown in the same slot, through the same error line the other gates use.
  const screen = zoneDataLoaded ? (
    renderScreen(parsed, seVersion)
  ) : zoneDataError === undefined ? (
    <LoadingScreen />
  ) : (
    <main className="shell">
      <StatusMessage kind="error">{zoneDataError}</StatusMessage>
    </main>
  );
  const toolKey = activeToolKey(parsed);
  // The last chart screen of a person, for "continue where you left off" on their Overview (#1173).
  useEffect(() => {
    const here = parseRoute(route);
    if (here.kind === 'chart') writeLastChart(here.personId, route);
  }, [route]);

  return (
    // Wraps the whole shell, not just `Stored`: which store is open follows who is signed
    // in, and that has to survive navigating between routes that each mount their own
    // `Stored` — otherwise every navigation would reopen the database and restart sync.
    //
    // Account/sync status and language/theme are both global, not tied to any one screen
    // (#137), and live together in one sticky header (#421) that stays in view while a long
    // page scrolls: the name on the left, who-am-I and how-the-page-looks on the right, on
    // every route including the landing page. They used to sit in two fixed corners, which
    // left dead zones, needed clearance padding on whatever scrolled underneath them, and
    // could not be reached without scrolling back to the corner's neighbourhood.
    <SessionProvider>
      <StoreFrame>
        <ExportRegistryProvider>
          <PageActionsProvider>
            <WorkspaceUtilityProvider>
              {/* `WorkspaceShell` places the header beside the screen as a collapsible left rail at
          >=64rem (#506/#509, docs/ui/UI-UX_GUIDELINES.md's "Target application shell"); below that
          it stays `AppNav.tsx`'s existing horizontal bar with its own folding panel, unchanged.
          The header is still first in the DOM, so a keyboard user meets the skip link, then the
          controls, before any page content. Its skip link is the first focusable thing on every
          page (#421). `AccountPanel` hosts the sync dot (#230, #1183): sign-in/out is the
          thing that changes its state. The ephemeris status line joins the brand
          (#234) — once ready it is an implementation detail again, but a silent failure here is
          precisely the bug class this project is built to avoid, so it stays visible on every
          route. Language, theme and the symbol class are chosen in Preferences (#1183). */}
              <WorkspaceShell
                header={
                  <header
                    ref={headerRef}
                    className={'personId' in parsed ? 'app-header app-header-with-person' : 'app-header'}
                  >
                    <a className="skip-link" href="#main-content" onClick={skipToContent}>
                      {t.skipToContent}
                    </a>
                    <div className="app-header-start">
                      {/* The brand row (#1851): the brand on the left, the rail's collapse toggle at the top right.
                        The engine status sits on its own line below it, so the row never wraps around the toggle. */}
                      <div className="app-header-brand-row">
                        <a className="app-header-brand" href="#/people" aria-label={t.homeLinkLabel}>
                          Astraya
                        </a>
                        <RailCollapseButton />
                      </div>
                      {engineStatus !== 'ready' && <p className="status app-header-status">{engineStatus}</p>}
                    </div>
                    <AppNav route={parsed} />
                    {/* The utilities container (#882), now with the profile tile (#964): the account tile, with its sync dot
                      (#1183), sits at the rail's foot, and the tile's popover holds Preferences, Admin for administrators
                      and sign-out. */}
                    <div className="app-header-end">
                      <AccountPanel />
                    </div>
                    {/* The version, About & Licence and the update notice sit at the rail's foot (previously a page footer). */}
                    <SidebarFooter />
                  </header>
                }
              >
                {/* One boundary around the whole screen slot rather than one per lazy route (#338):
            every lazy screen wants the same fallback, and keeping the boundary outside
            `Stored` means a chunk still in flight does not also restart the store. */}
                <div id="main-content" className="main-content" tabIndex={-1}>
                  {/* The account preferences' sign-in prompt, failed save and unreadable notice (#1066), on every route. */}
                  <AccountPreferencesNotices />
                  {/* The one Back link (#1225): above the section heading on every screen that has a place to go back to. */}
                  {routeShowsBackLink(parsed) && <BackLink />}
                  {/* Sections with sub-views share one frame: a section h1 and a Tabs bar. Tools (#1139) and the three person
                    sections (#882, #1175) each get it; any other route renders its screen alone. */}
                  {toolKey === null ? (
                    <PersonSectionLayout route={parsed}>
                      <RouteErrorBoundary resetKey={route}>
                        <Suspense fallback={<LoadingScreen />}>{screen}</Suspense>
                      </RouteErrorBoundary>
                    </PersonSectionLayout>
                  ) : (
                    <ToolsLayout active={toolKey}>
                      <RouteErrorBoundary resetKey={route}>
                        <Suspense fallback={<LoadingScreen />}>{screen}</Suspense>
                      </RouteErrorBoundary>
                    </ToolsLayout>
                  )}
                </div>
              </WorkspaceShell>
              <PwaStatus />
            </WorkspaceUtilityProvider>
          </PageActionsProvider>
        </ExportRegistryProvider>
      </StoreFrame>
    </SessionProvider>
  );
}

function renderScreen(parsed: Route, seVersion: string | undefined): React.JSX.Element {
  if (parsed.kind === 'about') return <About seVersion={seVersion} />;
  if (parsed.kind === 'changelog') return <Changelog />;
  if (parsed.kind === 'shared') return <SharedChartView />;
  if (parsed.kind === 'cycles') return <CyclesView />;
  if (parsed.kind === 'graphic-ephemeris') return <GraphicEphemerisView />;
  if (parsed.kind === 'event-search') return <EventSearchView />;
  if (parsed.kind === 'sky-times') return <SkyTimesView />;
  if (parsed.kind === 'horary') return <HoraryView view={parsed.view} />;
  if (parsed.kind === 'electional') return <ElectionalView />;
  if (parsed.kind === 'rectification') {
    return (
      <Stored>
        <RectificationView />
      </Stored>
    );
  }
  if (parsed.kind === 'eclipses') {
    return (
      <Stored>
        <EclipsesView />
      </Stored>
    );
  }
  if (parsed.kind === 'set-password') return <SetPasswordForm />;
  if (parsed.kind === 'setup') return <SetupForm />;
  if (
    parsed.kind === 'admin' ||
    parsed.kind === 'admin-usage' ||
    parsed.kind === 'corpus-overrides' ||
    parsed.kind === 'corpus-candidates'
  ) {
    // One tab strip over all four admin screens (#414), in the same bordered shelf the person
    // tabs use. The admin area is person-independent, so it is not part of the person menu.
    return (
      <Stored>
        <div className="person-shelf">
          <AdminNav route={parsed} />
          {parsed.kind === 'admin' && <AdminPanel />}
          {parsed.kind === 'admin-usage' && <AdminUsagePanel />}
          {parsed.kind === 'corpus-overrides' && <CorpusOverridesPanel />}
          {parsed.kind === 'corpus-candidates' && <CorpusCandidatesPanel />}
        </div>
      </Stored>
    );
  }
  if (parsed.kind === 'people') {
    return (
      <Stored>
        <People />
      </Stored>
    );
  }

  if (parsed.kind === 'export-builder') {
    return (
      <Stored>
        <PdfExportBuilder
          key={pdfBuilderKey(parsed)}
          personId={parsed.personId}
          section={parsed.section}
          view={parsed.view}
          fixedStars={parsed.fixedStars}
        />
      </Stored>
    );
  }
  if (parsed.kind === 'documents') {
    return (
      <Stored>
        <PdfExportBuilder />
      </Stored>
    );
  }
  if (parsed.kind === 'preferences') {
    return (
      <Stored>
        <PreferencesView section={parsed.section} />
      </Stored>
    );
  }
  if (
    parsed.kind === 'person' ||
    parsed.kind === 'person-overview' ||
    parsed.kind === 'consultation' ||
    parsed.kind === 'chart' ||
    parsed.kind === 'report' ||
    parsed.kind === 'profections' ||
    parsed.kind === 'progressions' ||
    parsed.kind === 'solar-arc' ||
    parsed.kind === 'primary-directions' ||
    parsed.kind === 'transit' ||
    parsed.kind === 'synastry' ||
    parsed.kind === 'composite' ||
    parsed.kind === 'periodic-transit' ||
    parsed.kind === 'astrocartography' ||
    parsed.kind === 'timing-timeline'
  ) {
    // The person's tabs live in the header's navigation (#421), so the view stands on its own.
    return <Stored>{renderPersonView(parsed)}</Stored>;
  }

  // Unreachable for a parsed hash since #1730: `#/` and any unmatched hash parse to People (handled above).
  // People is the honest fallback, rendered the same way as the `people` branch.
  return (
    <Stored>
      <People />
    </Stored>
  );
}

type PersonRoute = Extract<
  Route,
  {
    kind:
      | 'person'
      | 'person-overview'
      | 'consultation'
      | 'chart'
      | 'report'
      | 'timing-timeline'
      | 'profections'
      | 'progressions'
      | 'solar-arc'
      | 'primary-directions'
      | 'transit'
      | 'synastry'
      | 'composite'
      | 'periodic-transit'
      | 'astrocartography';
  }
>;

/** The Charts page: the view for the chart type the route names (natal when it names none). */
function renderChart(parsed: Extract<Route, { kind: 'chart' }>): React.JSX.Element {
  const { personId, view, compareType, date, ringDates } = parsed;
  switch (parsed.chartType ?? 'natal') {
    case 'draconic':
      return <DraconicView key={personId} personId={personId} view={view} />;
    case 'harmonic':
      return <HarmonicView key={personId} personId={personId} view={view} />;
    case 'heliocentric':
      return <HeliocentricView key={personId} personId={personId} view={view} />;
    case 'solar-return':
      return <ReturnView key={personId} personId={personId} kind="solar-return" view={view} />;
    case 'lunar-return':
      return <ReturnView key={personId} personId={personId} kind="lunar-return" view={view} />;
    case 'lunar-phase-return':
      return <LunarPhaseReturnView key={personId} personId={personId} view={view} />;
    case 'rise-set':
      return <RiseSetView key={personId} personId={personId} view={view} />;
    case 'trutine':
      return <TrutineView key={personId} personId={personId} view={view} />;
    case 'relocated':
      return <RelocatedChartView key={personId} personId={personId} view={view} />;
    case 'natal':
      return (
        <ChartView
          key={personId}
          personId={personId}
          view={view}
          compareType={compareType}
          date={date}
          ringDates={ringDates}
        />
      );
  }
}

/** Which chart-type view to show for a person-scoped route, keyed on the id so navigating from one person to another remounts the view rather than showing the previous person's data under a new name. */
function renderPersonView(parsed: PersonRoute): React.JSX.Element {
  if (parsed.kind === 'person') return <PersonForm key={parsed.personId} personId={parsed.personId} />;
  if (parsed.kind === 'person-overview') return <Overview key={parsed.personId} personId={parsed.personId} />;
  if (parsed.kind === 'consultation') return <ConsultationView key={parsed.personId} personId={parsed.personId} />;
  if (parsed.kind === 'chart') return renderChart(parsed);
  if (parsed.kind === 'report') return <ReportScreen key={parsed.personId} personId={parsed.personId} />;
  if (parsed.kind === 'timing-timeline') return <TimingTimelineView key={parsed.personId} personId={parsed.personId} />;
  if (parsed.kind === 'profections') return <ProfectionsView key={parsed.personId} personId={parsed.personId} />;
  if (parsed.kind === 'progressions') return <ProgressionsView key={parsed.personId} personId={parsed.personId} />;
  if (parsed.kind === 'solar-arc') return <SolarArcView key={parsed.personId} personId={parsed.personId} />;
  if (parsed.kind === 'primary-directions') {
    return <PrimaryDirectionsView key={parsed.personId} personId={parsed.personId} />;
  }
  if (parsed.kind === 'transit') return <TransitView key={parsed.personId} personId={parsed.personId} />;
  if (parsed.kind === 'synastry') return <SynastryView key={parsed.personId} personId={parsed.personId} />;
  if (parsed.kind === 'composite') {
    return <CompositeView key={parsed.personId} personId={parsed.personId} view={parsed.view} />;
  }
  if (parsed.kind === 'periodic-transit') {
    return <PeriodicTransitView key={parsed.personId} personId={parsed.personId} />;
  }
  return <AstrocartographyView key={parsed.personId} personId={parsed.personId} />;
}
