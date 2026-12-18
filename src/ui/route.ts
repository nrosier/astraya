/**
 * Hash routes.
 *
 * Pure and separate from the components on purpose. A route that fails to match renders a
 * blank screen or, worse, silently falls through to the People page — a failure a user reports
 * as "the link you sent me doesn't work" and which no type checker catches. Parsing it here
 * means it can be tested without a DOM.
 *
 * Hash routing rather than history routing because the built app is static files: every URL
 * has to resolve without a server rewrite rule, including when the app is opened from disk.
 *
 * The canonical scheme (docs/ui/UI-UX_IMPLEMENTATION_PLAN.md §3) is the only one: `parseRoute` reads these
 * and `routeHref` writes them, so the old shapes (`#/person/:id`, `#/chart/:id?type=…`, `#/cycles`, …) are
 * simply unknown and fall back to People (#1730). Nothing builds a hash by hand; every link goes through `routeHref`.
 *
 *   #/people                                              People
 *   #/                                                    People (#1730, reverses #1058), and any unknown hash
 *   #/people/:id/overview                                 Overview
 *   #/people/:id/consultation                             Consultation dashboard
 *   #/people/:id/birth-record                             Edit birth record
 *   #/people/:id/charts/:chartType/:chartView             Chart (natal|draconic|harmonic|solar-return|lunar-return × wheel|aspects|matrix|elements|placements|patterns)
 *   #/people/:id/interpretation                           Interpretation (the written report)
 *   #/people/:id/timing/:technique                        timeline|profections|progressions|solar-arc|primary-directions|transits|forecast
 *   #/people/:id/relationships/:technique                 synastry|composite (composite: ?view=)
 *   #/people/:id/location/astrocartography                Astrocartography
 *   #/explore/:tool                                       cycles|graphic-ephemeris|event-search|eclipses|sky-times|horary|electional|rectification (horary: ?view=)
 *   #/documents                                           Documents (PDF builder, saved charts)
 *   #/preferences[/:section]                              Preferences (appearance|astrology|data)
 *   #/admin, #/admin/usage, #/admin/corpus-overrides, #/admin/corpus-candidates, #/shared, #/about, #/changelog,
 *   #/set-password, #/setup                               unchanged
 */
/**
 * @module ui/route
 * @purpose Pure hash-route parsing and construction for every screen in the app, on the one canonical scheme, plus one-time-token query extraction (set-password, setup).
 * @conventions Pure and separate from components so it is tested without a DOM; hash routing since the built app is static files with no server rewrite rule; ids are validated with domain/id.js's isPersonId rather than accepted as any string; an unknown, obsolete or malformed hash falls back to People (#1730) with no alias; `canonicalPeopleHash` names the one rewrite (an empty or unknown hash to `#/people`); `parseRoute(routeHref(r))` round-trips for every route.
 * @exports Route, OverlayRingKey, OverlayRingDates, hashWithOverlayDates, ExportBuilderSection, PreferencesSection, PREFERENCES_SECTIONS, DrawerKey, DRAWER_KEYS, parseRoute, canonicalPeopleHash, routeHref, chartHref, hashDate, hashBasis, searchBasisProgressionsHref, hashWithDate, personHref, routeShowsBackLink, setPasswordToken, setupToken
 */
import { isPersonId } from '../domain/id.js';
import { chartViewFromHash, isChartType, isChartView, type ChartType, type ChartViewKind } from './chart-sections.js';

/** The tabs of Preferences (#650), in the order they are shown. The first is where a bare `#/preferences` opens. */
export const PREFERENCES_SECTIONS = ['appearance', 'astrology', 'data'] as const;
export type PreferencesSection = (typeof PREFERENCES_SECTIONS)[number];

function isPreferencesSection(value: string | undefined): value is PreferencesSection {
  return (PREFERENCES_SECTIONS as readonly (string | undefined)[]).includes(value);
}

/**
 * The drawers that have a deep link (#1667): `?drawer=<key>` on the route that hosts them. Only these four keys are
 * read; any other value is dropped, so the page opens with no drawer, as an unknown `date` is dropped.
 */
export const DRAWER_KEYS = ['overlays', 'extended-settings', 'life-events', 'map-settings'] as const;
export type DrawerKey = (typeof DRAWER_KEYS)[number];

function isDrawerKey(value: string | null | undefined): value is DrawerKey {
  return (DRAWER_KEYS as readonly (string | null | undefined)[]).includes(value);
}

/** The `drawer` query value of a hash, or undefined when it is absent or not one of `DRAWER_KEYS`. */
function drawerParam(hash: string): DrawerKey | undefined {
  const value = new URLSearchParams(hash.split('?')[1] ?? '').get('drawer');
  return isDrawerKey(value) ? value : undefined;
}

export type Route =
  | { readonly kind: 'about' }
  | { readonly kind: 'changelog' }
  | { readonly kind: 'people' }
  // `drawer` (#1667) is read on the birth-record route only, where Life events opens.
  | { readonly kind: 'person'; readonly personId: string; readonly drawer?: DrawerKey }
  // A complete person's landing screen (#506/#509).
  | { readonly kind: 'person-overview'; readonly personId: string }
  // The consultation dashboard (#563): current transits, active timing techniques and chart
  // highlights for one person, for "now" only — second in the person workspace, right after
  // Overview.
  | { readonly kind: 'consultation'; readonly personId: string }
  // The Charts page: one route for every chart cast for one person. `chartType` is the kind of chart
  // (absent means natal) and `view` its open Wheel/Aspects/Aspect matrix/Elements/Placements/Patterns view
  // (#511; absent means the wheel). Both are path segments of the canonical hash. Optional `compareType`
  // enables side-by-side comparison of two chart types (#439), passed as `?compare=` query param.
  // `date` (#800) is the calendar day the chart opens on, as `?date=YYYY-MM-DD`, carried from the Consultation
  // screen's selected day; a malformed or impossible date is dropped, so the chart opens on today as before.
  | {
      readonly kind: 'chart';
      readonly personId: string;
      readonly chartType?: ChartType;
      readonly view?: ChartViewKind;
      readonly compareType?: ChartType;
      readonly date?: string;
      /** The other extra rings' dates (#1400): `?progressed=`, `?directed=`, `?solararc=`, `?return=`. `date` above is the transit ring's (`?transit=`, or the older `?date=`). */
      readonly ringDates?: OverlayRingDates;
      /** The drawer open on this chart (#1667): Overlay settings or Extended settings, as `?drawer=`. */
      readonly drawer?: DrawerKey;
    }
  // The written report (#271): Interpretation in the navigation.
  | { readonly kind: 'report'; readonly personId: string }
  | { readonly kind: 'profections'; readonly personId: string }
  // Secondary/tertiary/minor progression (#398) — the technique and, for secondary, the MC
  // method are picked in-screen, same reasoning as harmonic's divisional-chart picker: they
  // change far more often within one visit than worth sharing as a link.
  | { readonly kind: 'progressions'; readonly personId: string }
  // Solar arc directions (#398) — its own route rather than a 'progressions' sub-mode: the
  // data shape (DirectedContact's exactJd) and table columns are different enough to warrant
  // a separate screen, same reasoning that already split transit/periodic-transit apart.
  | { readonly kind: 'solar-arc'; readonly personId: string }
  // Primary directions (#407) — its own route for the same reason solar arc has one: a
  // lifetime list of significator/promissor arcs is a different table from any progression.
  | { readonly kind: 'primary-directions'; readonly personId: string }
  | { readonly kind: 'timing-timeline'; readonly personId: string }
  | { readonly kind: 'transit'; readonly personId: string }
  // The second person is picked from within the screen, not the URL (#172) — every other
  // multi-word route here names exactly one person, and a synastry pairing changes far more
  // often within one visit (trying several comparisons) than it's worth sharing as a link.
  | { readonly kind: 'synastry'; readonly personId: string }
  // Same reasoning as synastry (#169): the second person is picked in-screen, not the URL.
  // `view` is the same Wheel/Aspects/Placements/Patterns & condition axis as the chart route's (#511).
  | { readonly kind: 'composite'; readonly personId: string; readonly view?: ChartViewKind }
  // Daily/weekly/monthly/yearly transit forecast (#207). No second parameter to pick — the
  // screen's own "as of" date input plays the role a harmonic number or comparison person
  // plays elsewhere, and that's already excluded from the URL for the same reasons those are.
  | { readonly kind: 'periodic-transit'; readonly personId: string }
  // Astrocartography/Local Space map (#171). No second parameter: line types, body picker,
  // Local Space toggle and relocation place are all picked in-screen, same reasoning as
  // periodic-transit's "as of" date above.
  | { readonly kind: 'astrocartography'; readonly personId: string; readonly drawer?: DrawerKey }
  | { readonly kind: 'shared' }
  // The Documents workspace (#563): PDF export builder and saved charts. App-scoped, no person context.
  | { readonly kind: 'documents' }
  // The PDF export builder (#441): the primary person is picked on the page itself, not the URL,
  // the same reasoning synastry's second person already uses. A page's "Export PDF" link (#915) may carry the
  // person (`?person=`) and the page's section (`section=`: a chart type or astrocartography) to open it on.
  // `view` (#915) is the page's own Wheel/Aspects/Placements/... view, so the creator's sections match what is on screen.
  | {
      readonly kind: 'export-builder';
      readonly personId?: string;
      readonly section?: ExportBuilderSection;
      readonly view?: ChartViewKind;
      /** The page's Fixed Stars toggle (#2018), carried as `fixedStars=1`; absent when off. */
      readonly fixedStars?: true;
    }
  // The Preferences workspace (#506/#510): durable account/device settings in one stable place,
  // per docs/ui/UI-UX_GUIDELINES.md's setting-scope model. `section` links straight to one of its headings.
  | { readonly kind: 'preferences'; readonly section?: PreferencesSection }
  | { readonly kind: 'cycles' }
  | { readonly kind: 'graphic-ephemeris' }
  | { readonly kind: 'event-search' }
  | { readonly kind: 'eclipses' }
  | { readonly kind: 'sky-times' }
  // `view` is the same Wheel/Aspects/Placements/Patterns & condition axis as the chart route's (#511).
  | { readonly kind: 'horary'; readonly view?: ChartViewKind }
  | { readonly kind: 'electional' }
  | { readonly kind: 'rectification' }
  | { readonly kind: 'admin' }
  | { readonly kind: 'admin-usage' }
  | { readonly kind: 'corpus-overrides' }
  | { readonly kind: 'corpus-candidates' }
  | { readonly kind: 'set-password' }
  | { readonly kind: 'setup' };

const TIMING_TECHNIQUES = {
  timeline: 'timing-timeline',
  profections: 'profections',
  progressions: 'progressions',
  'solar-arc': 'solar-arc',
  'primary-directions': 'primary-directions',
  transits: 'transit',
  forecast: 'periodic-transit',
} as const;
const TIMING_SEGMENT_FOR_KIND = {
  'timing-timeline': 'timeline',
  profections: 'profections',
  progressions: 'progressions',
  'solar-arc': 'solar-arc',
  'primary-directions': 'primary-directions',
  transit: 'transits',
  'periodic-transit': 'forecast',
} as const;
const TOOL_KINDS = [
  'cycles',
  'graphic-ephemeris',
  'event-search',
  'eclipses',
  'sky-times',
  'horary',
  'electional',
  'rectification',
] as const;
type ToolKind = (typeof TOOL_KINDS)[number];

function isToolKind(value: string | undefined): value is ToolKind {
  return (TOOL_KINDS as readonly (string | undefined)[]).includes(value);
}

/** The route for what follows `#/people/:id/` — undefined for anything that is not canonical. */
function personSubRoute(personId: string, rest: readonly string[], hash: string): Route | undefined {
  const [area, second, third, ...extra] = rest;
  if (extra.length > 0) return undefined;
  if (rest.length === 1) {
    if (area === 'overview') return { kind: 'person-overview', personId };
    if (area === 'consultation') return { kind: 'consultation', personId };
    if (area === 'birth-record') {
      const drawer = drawerParam(hash);
      return { kind: 'person', personId, ...(drawer === undefined ? {} : { drawer }) };
    }
    if (area === 'interpretation') return { kind: 'report', personId };
    return undefined;
  }
  if (area === 'charts' && isChartType(second) && isChartView(third)) {
    const query = new URLSearchParams(hash.split('?')[1] ?? '');
    const compareParam = query.get('compare');
    const compare = isChartType(compareParam) ? compareParam : undefined;
    // `?transit=` is the transit ring's own date; the older `?date=` (#800) keeps opening the same ring.
    const date = chartDateParam(query.get('transit')) ?? chartDateParam(query.get('date'));
    const ringDates = ringDatesOf(query);
    const drawer = drawerParam(hash);
    return {
      kind: 'chart',
      personId,
      chartType: second,
      view: third,
      ...(compare === undefined ? {} : { compareType: compare }),
      ...(date === undefined ? {} : { date }),
      ...(ringDates === undefined ? {} : { ringDates }),
      ...(drawer === undefined ? {} : { drawer }),
    };
  }
  if (rest.length !== 2) return undefined;
  if (area === 'timing' && second !== undefined && second in TIMING_TECHNIQUES) {
    return { kind: TIMING_TECHNIQUES[second as keyof typeof TIMING_TECHNIQUES], personId };
  }
  if (area === 'relationships' && second === 'synastry') return { kind: 'synastry', personId };
  if (area === 'relationships' && second === 'composite') {
    const view = chartViewFromHash(hash);
    return { kind: 'composite', personId, ...(view === undefined ? {} : { view }) };
  }
  if (area === 'location' && second === 'astrocartography') {
    const drawer = drawerParam(hash);
    return { kind: 'astrocartography', personId, ...(drawer === undefined ? {} : { drawer }) };
  }
  return undefined;
}

/** The PDF creator sections a page's "Export PDF" link can select (#915): a chart type, or the Astrocartography map. */
export type ExportBuilderSection = ChartType | 'astrocartography';

function isExportBuilderSection(value: unknown): value is ExportBuilderSection {
  return value === 'astrocartography' || isChartType(value);
}

/** The PDF creator's optional `?person=&section=` parameters; a malformed id or unknown section is dropped. */
function exportBuilderRoute(hash: string): Route {
  const query = new URLSearchParams(hash.split('?')[1] ?? '');
  const personId = query.get('person');
  const section = query.get('section');
  const view = query.get('view');
  return {
    kind: 'export-builder',
    ...(isPersonId(personId) ? { personId } : {}),
    ...(isExportBuilderSection(section) ? { section } : {}),
    ...(isChartView(view) ? { view } : {}),
    ...(query.get('fixedStars') === '1' ? { fixedStars: true } : {}),
  };
}

export function parseRoute(hash: string): Route {
  // Matching is on the path part alone; a query string (e.g. #/set-password?token=...) is read
  // separately by the screen that needs it. Trailing slashes are tolerated because people
  // hand-edit these URLs and a bare '#' is what a browser leaves behind after an anchor click.
  const path = (hash.split('?')[0] ?? '').replace(/\/+$/, '');

  switch (path) {
    case '#/about':
      return { kind: 'about' };
    case '#/changelog':
      return { kind: 'changelog' };
    case '#/people':
      return { kind: 'people' };
    // #65: a chart shared by link — everything it needs is in the query, not the store.
    case '#/shared':
      return { kind: 'shared' };
    // #441: the PDF export builder — needs the store (to list people) but not person-scoped.
    case '#/documents/pdf':
      return exportBuilderRoute(hash);
    // #563: the Documents workspace — PDF builder and saved charts, app-scoped.
    case '#/documents':
      return { kind: 'documents' };
    // #506/#510: the Preferences workspace — needs the store (full-data export lists people)
    // but not person-scoped.
    case '#/preferences':
      return { kind: 'preferences' };
    case '#/admin':
      return { kind: 'admin' };
    case '#/admin/usage':
      return { kind: 'admin-usage' };
    case '#/admin/corpus-overrides':
      return { kind: 'corpus-overrides' };
    case '#/admin/corpus-candidates':
      return { kind: 'corpus-candidates' };
    // The one-time token lives in the query (#135) — read directly off `location.hash`
    // by the screen itself, rather than here.
    case '#/set-password':
      return { kind: 'set-password' };
    // The one-time admin-bootstrap token (`server/auth/bootstrap.ts`) lives in the query,
    // same convention as #/set-password — read directly off `location.hash` by the screen
    // itself, not here.
    case '#/setup':
      return { kind: 'setup' };
    default:
      break;
  }

  const segments = path.split('/');
  // ['#', 'explore', tool]
  if (segments[1] === 'explore' && segments.length === 3) {
    const tool = segments[2];
    if (!isToolKind(tool)) return { kind: 'people' };
    if (tool === 'horary') {
      const view = chartViewFromHash(hash);
      return { kind: 'horary', ...(view === undefined ? {} : { view }) };
    }
    return { kind: tool };
  }
  if (segments[1] === 'preferences' && segments.length === 3) {
    const section = segments[2];
    // `general` held only the language, which moved to Appearance (#650); an old link still lands somewhere sensible.
    if (section === 'general') return { kind: 'preferences', section: 'appearance' };
    return isPreferencesSection(section) ? { kind: 'preferences', section } : { kind: 'people' };
  }
  // Validated as one of our ids, not merely as "some characters after the slash". An
  // unparseable id would open the form on a person the store has no records for, which
  // renders as "deleted, restorable from the list" — a lie about a URL that was simply
  // mistyped. People is the honest answer.
  if (segments[1] === 'people' && segments.length >= 4) {
    const personId = segments[2];
    if (isPersonId(personId)) return personSubRoute(personId, segments.slice(3), hash) ?? { kind: 'people' };
  }

  return { kind: 'people' };
}

/**
 * The hash the address bar should show for `hash`, or `undefined` when it already is canonical (#1730).
 * An empty, bare or unknown hash parses to People, so it is rewritten to `#/people`; `#/people` itself is
 * left alone, which is what stops the rewrite from looping.
 */
export function canonicalPeopleHash(hash: string): string | undefined {
  if (parseRoute(hash).kind !== 'people' || hash === '#/people') return undefined;
  return '#/people';
}

/** The `drawer=` query part for a route's drawer (#1667), or nothing when it has none. */
function drawerQuery(drawer: DrawerKey | undefined): string[] {
  return drawer === undefined ? [] : [`drawer=${drawer}`];
}

/** `base` with `parts` as its query string, or `base` alone when there are none. */
function withQuery(base: string, parts: readonly string[]): string {
  return parts.length === 0 ? base : `${base}?${parts.join('&')}`;
}

/**
 * The React key of the PDF creator for an export-builder route (#2018). Every field the creator reads at mount is in
 * the key, so a change to any of them (the Fixed Stars flag included) remounts it instead of keeping the old selection.
 */
export function pdfBuilderKey(route: Extract<Route, { readonly kind: 'export-builder' }>): string {
  return `${route.personId ?? ''}/${route.section ?? ''}/${route.view ?? ''}/${route.fixedStars === true ? 'stars' : ''}`;
}

/** The canonical hash for a route: the one place any link in the app is written. */
export function routeHref(route: Route): string {
  const person = (id: string, ...tail: string[]): string => `#/people/${id}/${tail.join('/')}`;
  switch (route.kind) {
    case 'about':
      return '#/about';
    case 'changelog':
      return '#/changelog';
    case 'people':
      return '#/people';
    case 'shared':
      return '#/shared';
    case 'documents':
      return '#/documents';
    case 'export-builder': {
      const query = [
        ...(route.personId === undefined ? [] : [`person=${route.personId}`]),
        ...(route.section === undefined ? [] : [`section=${route.section}`]),
        ...(route.view === undefined ? [] : [`view=${route.view}`]),
        ...(route.fixedStars === true ? ['fixedStars=1'] : []),
      ];
      return query.length === 0 ? '#/documents/pdf' : `#/documents/pdf?${query.join('&')}`;
    }
    case 'preferences':
      return route.section === undefined ? '#/preferences' : `#/preferences/${route.section}`;
    case 'admin':
      return '#/admin';
    case 'admin-usage':
      return '#/admin/usage';
    case 'corpus-overrides':
      return '#/admin/corpus-overrides';
    case 'corpus-candidates':
      return '#/admin/corpus-candidates';
    case 'set-password':
      return '#/set-password';
    case 'setup':
      return '#/setup';
    case 'person-overview':
      return person(route.personId, 'overview');
    case 'consultation':
      return person(route.personId, 'consultation');
    case 'person':
      return withQuery(person(route.personId, 'birth-record'), drawerQuery(route.drawer));
    case 'report':
      return person(route.personId, 'interpretation');
    case 'chart': {
      const base = person(route.personId, 'charts', route.chartType ?? 'natal', route.view ?? 'wheel');
      return withQuery(base, [
        ...(route.compareType === undefined ? [] : [`compare=${route.compareType}`]),
        ...(route.date === undefined ? [] : [`date=${route.date}`]),
        ...OVERLAY_RING_KEYS.flatMap((key) => {
          const value = route.ringDates?.[key];
          return value === undefined ? [] : [`${OVERLAY_RING_PARAMS[key]}=${value}`];
        }),
        ...drawerQuery(route.drawer),
      ]);
    }
    case 'profections':
    case 'timing-timeline':
    case 'progressions':
    case 'solar-arc':
    case 'primary-directions':
    case 'transit':
    case 'periodic-transit':
      return person(route.personId, 'timing', TIMING_SEGMENT_FOR_KIND[route.kind]);
    case 'synastry':
      return person(route.personId, 'relationships', 'synastry');
    case 'composite': {
      const base = person(route.personId, 'relationships', 'composite');
      return route.view === undefined || route.view === 'wheel' ? base : `${base}?view=${route.view}`;
    }
    case 'astrocartography':
      return withQuery(person(route.personId, 'location', 'astrocartography'), drawerQuery(route.drawer));
    case 'cycles':
    case 'graphic-ephemeris':
    case 'event-search':
    case 'eclipses':
    case 'sky-times':
    case 'electional':
    case 'rectification':
      return `#/explore/${route.kind}`;
    case 'horary':
      return route.view === undefined || route.view === 'wheel'
        ? '#/explore/horary'
        : `#/explore/horary?view=${route.view}`;
  }
}

/** The hash of a person's chart of `type` (natal when omitted), opened at `view` (the wheel when omitted), optionally in comparison mode with `compareType` (#439) and on the calendar day `date` (#800, `YYYY-MM-DD`). */
export function chartHref(
  personId: string,
  view?: ChartViewKind,
  type?: ChartType,
  compareType?: ChartType,
  date?: string,
  ringDates?: OverlayRingDates,
): string {
  return routeHref({
    kind: 'chart',
    personId,
    ...(type === undefined ? {} : { chartType: type }),
    ...(view === undefined ? {} : { view }),
    ...(compareType === undefined ? {} : { compareType }),
    ...(date === undefined ? {} : { date }),
    ...(ringDates === undefined ? {} : { ringDates }),
  });
}

/** A `date` query value that is a real calendar day (`YYYY-MM-DD`), or undefined; `2026-02-30` is rejected. */
function chartDateParam(value: string | null): string | undefined {
  if (value === null || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const [year, month, day] = value.split('-').map(Number) as [number, number, number];
  const probe = new Date(Date.UTC(year, month - 1, day));
  return probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day
    ? value
    : undefined;
}

/** The extra rings with a date of their own in the chart URL (#1400); the transit ring's is `date`. */
export type OverlayRingKey = 'progressed' | 'directed' | 'solarArc' | 'return';
export type OverlayRingDates = Partial<Record<OverlayRingKey, string>>;
const OVERLAY_RING_KEYS: readonly OverlayRingKey[] = ['progressed', 'directed', 'solarArc', 'return'];
/** The query parameter of each ring's date (#1400); the transit ring's is `transit`. */
const OVERLAY_RING_PARAMS: Readonly<Record<OverlayRingKey | 'transit', string>> = {
  transit: 'transit',
  progressed: 'progressed',
  directed: 'directed',
  solarArc: 'solararc',
  return: 'return',
};

function ringDatesOf(query: URLSearchParams): OverlayRingDates | undefined {
  const found = OVERLAY_RING_KEYS.flatMap((key) => {
    const value = chartDateParam(query.get(OVERLAY_RING_PARAMS[key]));
    return value === undefined ? [] : [[key, value] as const];
  });
  return found.length === 0 ? undefined : Object.fromEntries(found);
}

/**
 * `hash` with the applied extra-ring dates (#1400): one query value per ring, a ring that is off dropped, the older
 * `date` value replaced by `transit`, the path and every other query value kept.
 */
export function hashWithOverlayDates(
  hash: string,
  dates: { readonly transit?: string | undefined } & OverlayRingDates,
): string {
  const [path = '', queryString = ''] = hash.split('?');
  const query = new URLSearchParams(queryString);
  query.delete('date');
  for (const key of ['transit', ...OVERLAY_RING_KEYS] as const) {
    const value = dates[key];
    if (value === undefined) query.delete(OVERLAY_RING_PARAMS[key]);
    else query.set(OVERLAY_RING_PARAMS[key], value);
  }
  const text = query.toString();
  return text === '' ? path : `${path}?${text}`;
}

/** The `?date=YYYY-MM-DD` of a hash (#1400), or undefined when it is absent or not a real calendar day. */
export function hashDate(hash: string): string | undefined {
  return chartDateParam(new URLSearchParams(hash.split('?')[1] ?? '').get('date'));
}

/** 'search' when a Chart query hit opened the screen (#2104). */
export function hashBasis(hash: string): 'search' | undefined {
  return new URLSearchParams(hash.split('?')[1] ?? '').get('basis') === 'search' ? 'search' : undefined;
}

/** The Progressions hash for a Chart query hit: the query's as-of date, on the search's own settings (#2104). */
export function searchBasisProgressionsHref(personId: string, asOf: string): string {
  return `${routeHref({ kind: 'progressions', personId })}?${new URLSearchParams({ date: asOf, basis: 'search' }).toString()}`;
}

/** `hash` with its `date` query value set to `date` (#1400), the path and every other query value kept. */
export function hashWithDate(hash: string, date: string): string {
  const [path = '', queryString = ''] = hash.split('?');
  const query = new URLSearchParams(queryString);
  query.set('date', date);
  return `${path}?${query.toString()}`;
}

/** The hash of a person's birth record (Edit birth record). */
export function personHref(personId: string): string {
  return routeHref({ kind: 'person', personId });
}

/** The one-time token embedded in a `#/set-password?token=...` link (#135). `null` if missing. */
export function setPasswordToken(hash: string): string | null {
  const queryIndex = hash.indexOf('?');
  if (queryIndex === -1) return null;
  return new URLSearchParams(hash.slice(queryIndex + 1)).get('token');
}

/** The one-time token embedded in a `#/setup?token=...` link (`server/auth/bootstrap.ts`). `null` if missing. */
export function setupToken(hash: string): string | null {
  const queryIndex = hash.indexOf('?');
  if (queryIndex === -1) return null;
  return new URLSearchParams(hash.slice(queryIndex + 1)).get('token');
}

/** Routes that are a place of their own, with no screen above them to go back to; every other screen shows the Back link (#1225). */
const NO_BACK_LINK: ReadonlySet<Route['kind']> = new Set(['people', 'documents', 'preferences', 'export-builder']);

/** Whether the app shell shows the Back link above this route's heading (it still hides when there is no previous page). */
export function routeShowsBackLink(route: Route): boolean {
  return !NO_BACK_LINK.has(route.kind);
}
