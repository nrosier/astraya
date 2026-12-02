# Astraya UI/UX Implementation Guide

**Status:** Normative guidance for new UI work  
**Audience:** Coding agents and human contributors  
**Related documents:** [UI-UX_REVIEW.md (archived, dated 2026-10-09 audit)](../archive/UI-UX_REVIEW.md) · [UI-UX_IMPLEMENTATION_PLAN.md](UI-UX_IMPLEMENTATION_PLAN.md)

This document defines how Astraya features should be organized, presented, and implemented so that the interface remains predictable as the product grows. Apply it to new screens, feature additions, and substantial UI refactors.

The terms **must**, **should**, and **may** express required behavior, the preferred behavior when no stronger constraint applies, and an optional choice.

## Design authority

The current UI is a source of workflow requirements and implementation evidence. It is not the design standard. Do not copy an existing pattern merely to remain consistent when that pattern is confusing, inconsistent, visually dated, inaccessible, or needlessly complex.

Build toward one clean target experience:

- Preserve correct domain behavior, user data, privacy guarantees, accessibility, localization, and calculation semantics.
- Replace weak layout, navigation, copy, hierarchy, settings placement, and interaction patterns when a clearer solution exists.
- Prefer familiar web conventions and direct task flows over preserving historical component behavior.
- When replacing a shared pattern, migrate related instances where practical instead of introducing a third variation.
- Consistency means consistency with this guide and the intended target system, not repetition of current design debt.
- A redesign may move, rename, regroup, combine, or remove redundant controls when the resulting feature remains discoverable and its behavior is preserved or deliberately improved.
- Do not add compatibility UI, duplicate entry points, or explanatory clutter solely to protect an obsolete interaction pattern. Use a short transition only when removing it immediately would cause users to lose work or access.

When current behavior and this guide disagree, follow this guide. Document any product or technical constraint that requires an exception and describe the user impact.

## 1. Start with the user's goal and scope

Before writing a component, record:

1. The user goal in one sentence.
2. Whether the feature belongs to a person, a saved chart, the signed-in user, this device, one page/view, an administrator, or the deployment.
3. Its navigation group and order.
4. Its prerequisites, such as a complete birth moment, authentication, a second person, or network access.
5. Which state must survive a redraw, route change, reload, sign-in, another device, export, or sharing.
6. Its loading, empty, partial-data, error, offline, and destructive states.
7. Its keyboard path and mobile layout.

Do not begin from a desired control such as “add a modal” or “add a menu item.” Choose the surface after the goal and scope are clear.

## 2. Use the canonical information architecture

Organize primary navigation around user goals:

| Area               | Order and grouping                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Person workspace   | **Birth record → Overview → Consultation → Charts → Interpretation → Timing & forecasts → Relationships → Location**                                                                                                                                                                                                                                                                                                                            |
| Person details     | **Edit birth record** from Overview and the person selector; route incomplete/new people here automatically                                                                                                                                                                                                                                                                                                                                     |
| Charts             | One direct destination; choose Natal, Draconic, Harmonic, Solar return, or Lunar return in the chart page header                                                                                                                                                                                                                                                                                                                                |
| Timing & forecasts | **Transits & Forecast** (Transits, Forecast) and **Progressions & Directions** (Timeline, Profections, Progressions, Solar Arc, Primary Directions); each is one rail entry whose sub-views are route links with `aria-current="page"` in one local navigation row (`ScrollingTabRow`) under a section heading, the same frame as Tools, each link keeping its route (#882, #1175, #2108); at 40rem and below the row becomes a labelled Select |
| Relationships      | Synastry, Composite                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Location           | Astrocartography; Local Space is configured inside Map settings rather than exposed as another destination                                                                                                                                                                                                                                                                                                                                      |
| Tools              | One **Tools** section: one rail entry that opens the first tool; Planetary cycles, Graphic ephemeris, Ephemeris research, Eclipses, Horary, Electional and Rectification are route links with `aria-current="page"` in one local navigation row (`ScrollingTabRow`) under a "Tools" page header, each link opening that tool's unchanged route and the tool keeping its own name as a section heading (#1139, #2108). No Tools subgroups        |
| Page exports       | Place exports beside the page title; use overflow only when necessary                                                                                                                                                                                                                                                                                                                                                                           |
| Documents          | Build custom PDF                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Data & backup      | Preferences → Data & privacy                                                                                                                                                                                                                                                                                                                                                                                                                    |

Birth record is first in the person workspace because the start of each horoscope is its birth record.

Apply these rules:

- A feature must have one canonical home. Shortcuts may point to it but must not create a second competing structure.
- Group by the task the user recognizes. Do not group by module name, data type, implementation package, or delivery order.
- Keep a menu to one dropdown level. Use noninteractive headings and separators inside a dropdown instead of flyouts within flyouts.
- Keep order stable. Put foundational inputs before outputs, common workflows before specialist workflows, and destructive/administrative actions away from ordinary creation paths.
- A global tool must not inherit person scope merely because a person was viewed recently. The sidebar is the same on every screen; person entries are disabled with **Select a person first** when no person is selected. A tool may name the person it uses (**Using Ada Lovelace**) only when that person actually affects the tool.
- A complete person opens on Overview. A new or incomplete person opens on Edit birth record until required data is complete.
- The current person's name is a searchable selector, not a static label. Switching people should preserve the current feature when its prerequisites are met.
- Route links use anchors. Buttons perform actions. A navigation action that is styled as a button stays an anchor: give it the shared button classes (for example `a.quiet`, `app.css`, #1048) or a `ButtonLink`, never a `<button>` with a click handler that changes the route. Same-page tabs use the tab pattern only when small panels are genuinely mutually exclusive. Chart views use ordinary route links; related sections inside one view use headings and in-page anchors. Route links do not use `role="tab"`. Section sub-views (Tools, Transits & Forecast, Progressions & Directions, Relationship Charts) follow this rule.
- Every page title must identify both the feature and its subject, for example **Natal chart · Ada Lovelace** or **Transits · Ada Lovelace**.
  - **Exception (#1064, 2026-11-05):** the **Home** title stays a plain "Home". Home is not about one person, so it has no subject. The Consultation title follows this rule and names the person as `Name's Consultation` (`Consultatie van Name` in Dutch), as the chart titles do.

When adding a feature, add typed metadata for its `scope`, `group`, `order`, `href`, prerequisites, settings mode, and export capabilities. Update route parsing, lazy loading, English and Dutch labels, active navigation, and relevant export registration together. An exhaustiveness test should fail when a user-facing route has no feature metadata.

### Target application shell

Use a collapsible workspace rail on wide screens and a drawer on smaller screens. The rail contains:

1. Brand and People.
2. Searchable person selector when a person is active.
3. Person workspace groups.
4. Tools and Documents.
5. Preferences, sync, and account controls anchored at the bottom.

The content header contains the page title, compact calculation basis, primary page action, and actions that affect only this page. It does not repeat global navigation.

Keep page exports with their page. Put Build PDF under Documents. Put full-data/CSV backup under Preferences → Data & privacy. Do not rebuild the current mixed Export menu in another component.

On calculated views, show the effective basis in a compact line such as **Tropical · Placidus · Modern rulers · Standard orbs**, with an **Edit** action. Carry that basis into reports, shared charts, and exports. Views that calculate with fixed shipped defaults or with a sender's settings (Horary, Electional, Rectification, Cycles, Event search, Eclipses, shared charts) show the basis line without an Edit action, because Preferences cannot change what they use; they pass `basisEditHref={null}` to `PageHeader`. The Edit action appears only where Preferences controls the calculation.

Overview is a task launchpad, not a generic dashboard. Show record readiness, essential natal context, current calculation basis, and a small set of real next actions. Do not add decorative metrics, charts without a decision purpose, or a feed of arbitrary recommendations.

Consultation is a separate, person-scoped screen for a live session: current transits, each active timing technique as of today, and a short, literal slice of chart highlights (shape, angular/luminary dignities, notable conditions) already shown in full elsewhere. The same "no decorative metrics, no invented recommendations" rule applies — every figure on it must be the same deterministic data its own canonical screen (Transits, Timing & forecasts, Charts) already computes, surfaced here only as a read-only summary with a link to that full view. It carries no settings surface and no date control of its own.

Add continuation actions only where they advance the current task: **Open interpretation** after a natal chart, **View transits** from Overview, **Compare with another person** from relationship work, and **Build PDF** from a completed report. Preserve the person and effective chart configuration across the transition.

Do not create separate beginner and expert modes. Keep common actions visible, reveal advanced controls progressively, offer meaningful presets, and support experts through search, remembered defaults, and keyboard access. Hiding whole features by mode makes the product harder to learn and support.

### Target chart page

Charts has one entry in the application rail. Do not list Natal, Draconic, Harmonic, Solar return, and Lunar return as a submenu and then repeat them as a pill or tab row on the page. Use one labelled **Chart type** pill button in the content header. The pill shows the current type and opens a card of exclusive choices (see **Pill buttons and cards** under Shared control anatomy). Changing it updates the route and page title, for example **Draconic chart · Ada Lovelace**.

The current on-screen chart sheet combines the dial, aspect matrix, emphasis grid, and degree strip in one tall SVG. Because the selection inspector follows that SVG, clicking something near the dial can place its explanation several panels below the click. Separate the on-screen renderers while retaining the combined chart sheet for SVG, PNG, and PDF export.

Use six task-oriented chart views instead of seven technical tabs or one very long document. They match `CHART_VIEWS` (`src/ui/chart-sections.ts:30`), the implementation plan and #976:

| View                     | Contents                                                                                                                                                    |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Wheel**                | Interactive chart dial with its Selection inspector beside it when space permits and immediately below otherwise. This is the default view.                 |
| **Aspects**              | Interactive aspect matrix with the selected aspect's facts and meaning adjacent, then the accessible aspect table and related aspect data.                  |
| **Matrix**               | The aspect matrix on its own, connected to the same selection contract as Aspects (`ChartView.tsx:1195`).                                                   |
| **Elements**             | Element and modality balance (emphasis) with its supporting summary (`ChartView.tsx:1205`).                                                                 |
| **Placements**           | Positions, Houses, and Derived points. Use visible section headings and a small in-page contents control only when the page still exceeds a few screenfuls. |
| **Patterns & condition** | Chart shape, degree distribution, dignities, and dispositors. Keep each explanatory visualization next to its supporting summary.                           |

These are route-level views with stable URLs and ordinary links, not ARIA tabs. Show one compact **Wheel · Aspects · Matrix · Elements · Placements · Patterns & condition** local navigation row on desktop. On narrow screens use the shared labelled **Chart view** Select. This is the only local chart navigation; do not add section tabs inside these views.

The Wheel view uses a responsive workbench. Below a `68rem` content container, the inspector appears immediately below the chart. At `68rem` and above, it occupies a restrained side column. The threshold comes from a `46rem` minimum chart, `20rem` minimum inspector, and `2rem` gap rather than a device category:

```text
┌ Natal chart · Ada Lovelace ───────────────────────────────────────┐
│ Chart type: (Natal ▾)   Tropical · Placidus · Modern             │
│                                              [Edit basis] [Export]│
├ Wheel ─── Aspects ─── Placements ─── Patterns & condition────────┤
│                                  │ Selected: Leo                  │
│         Interactive dial         │ Leo on the cusp of house 5     │
│                                  │ What it means…                 │
│                                  │ Related placements and aspects…│
└──────────────────────────────────┴────────────────────────────────┘
```

- Every interactive visualization owns one `SelectionInspector` directly after it in DOM order. Make the workbench an inline-size query container. Use one column below `68rem`; at `68rem` and above use `minmax(46rem, 1fr) minmax(20rem, 24rem)` with a `2rem` gap. No unrelated chart, table, export control, or settings panel may separate them, and the inspector may scroll inside itself (#817 owner decision). On desktop (`.selection-inspector`, `app.css:3200-3209`) the card sits on the wheel's row and overhangs it by one `--space-6` above and below (`margin-block`), and `contain: size` keeps its content out of the row height. The rationale is fold fit: the wheel keeps its height, a long selection never makes the page taller, and the card is capped at 24rem so the 46rem wheel fits a 1280×800 fold (`app.css:3186-3193`). Below `68rem` the inspector is in flow under the chart and does not scroll independently.
- Before a selection, the reserved inspector says **Select a planet, sign, house cusp, or aspect to explore it**. Reserve enough geometry to avoid a large page jump on first selection.
- After selection, show the selected name, exact facts, **What it means**, related connections, and Clear. For example, selecting Leo may show **Leo on the cusp of house 5** and its interpretation.
- Keep the inspector concise: show the most relevant corpus meanings first, retain an explicit **Show all meanings** disclosure for the rest, and place optional AI interpretation after the deterministic facts and corpus text rather than letting it displace them.
- Keep the selected mark visually emphasized and dim unrelated marks without hiding them. The inspector and accessible table must expose the same selection and allow keyboard users to select an equivalent row.
- Switching chart type preserves the current chart view when it exists. Missing concepts such as houses receive an inline explanation in the affected view.
- Keep the combined chart-sheet renderer for exports, where a complete printable artifact is useful. Compose separate dial, aspect-matrix, emphasis, and degree-strip renderers on screen from the same computed data.

The visualization layout may opt into the wide data shell (`.shell--wide`); the general-content shell and the wide shell are both `80rem` today (see the width policy under the reading measure rule), so the two-column state is decided by the workbench's own container width. Implement the layout in CSS rather than measuring it in JavaScript:

```css
.chart-workbench-shell {
  container: chart-workbench / inline-size;
}

.chart-workbench {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 2rem;
}

@container chart-workbench (min-width: 68rem) {
  .chart-workbench {
    grid-template-columns: minmax(46rem, 1fr) minmax(20rem, 24rem);
  }
}
```

## 3. Assign every setting an owner and lifetime

A setting belongs to the object whose behavior changes. Its location in the current component tree does not determine its scope.

| Scope                     | Use it for                                                                               | Edit it in                                                  | Persistence                                                        |
| ------------------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------ |
| Application/deployment    | Provider selection, service policy, feature availability, system limits                  | Deployment configuration or Admin                           | Server/configuration; application-wide                             |
| User/account              | Language, regional formatting, astrology-method defaults, default filters                | Global Preferences workspace                                | Local-first; sync across the user's devices when signed in         |
| Device/browser            | Theme, motion, density, symbol rendering, glyph variants, display-specific accessibility | Preferences → Appearance & accessibility; optional shortcut | This browser/device only                                           |
| Person                    | Name, birth facts, time accuracy, place, notes                                           | The person's Birth record                                   | IndexedDB operation log; optional account sync                     |
| Saved chart/configuration | House/zodiac/orb/display choices required to reproduce that chart                        | Chart Advanced settings                                     | Save with chart/share/export configuration                         |
| Page/view                 | Date, comparison target, filters, sort, section, expansion, temporary export choices     | Inline or page-specific Advanced settings                   | React state; URL when navigable/shareable; no implicit persistence |
| Request/security          | AI consent, destructive confirmation, authentication challenge                           | At the action                                               | Never a standing preference                                        |

Every setting definition must declare a stable key, `scope`, owner, default, persistence, sync behavior, editing surface, commit mode, reset target, serialization version, and whether the value is sensitive. Keep this metadata in one typed settings registry so a control cannot acquire persistence accidentally.

When a setting supports defaults and overrides, use this precedence:

1. Astraya's application default.
2. The user's default.
3. A saved-chart override.
4. A temporary view override.

Device presentation preferences apply alongside this chain. Person records do not participate in it: birth facts are inputs, not calculation defaults. The UI must identify the effective source and make Reset explicit: **Reset to my default** or **Reset to Astraya default**.

### Calculation profiles

Ship exactly three built-in calculation profiles:

| Profile and stable ID                            | Zodiac and houses                      | Rulers      | Bodies and points                                                                 | Aspects and orbs                                                                 |
| ------------------------------------------------ | -------------------------------------- | ----------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| **Modern Western** `modern-western-v1`           | Tropical · Placidus                    | Modern      | Mean lunar node; mean Lilith; Chiron shown; Fortune, Vertex, and midpoints hidden | Five major aspects; no minor or additional-target aspects; Astraya standard orbs |
| **Traditional Western** `traditional-western-v1` | Tropical · Whole Sign                  | Traditional | Mean lunar node; mean Lilith; Fortune shown; Chiron, Vertex, and midpoints hidden | Five major aspects; no minor or additional-target aspects; Astraya standard orbs |
| **Sidereal (Lahiri)** `sidereal-lahiri-v1`       | Sidereal, Lahiri ayanamsa · Whole Sign | Traditional | Mean lunar node; mean Lilith; Fortune, Chiron, Vertex, and midpoints hidden       | Five major aspects; no minor or additional-target aspects; Astraya standard orbs |

The five major aspects are conjunction, sextile, square, trine, and opposition. Astraya standard orbs are 7° for the non-sextile major aspects and 10° when a luminary participates; 4° for sextile and 5.5° with a luminary; a 2.5° minor-aspect value with minor aspects disabled; and a 0% scale adjustment. Describe these values as Astraya defaults rather than historical doctrine.

A calculation profile must assign every calculation and result-visibility value it owns. Selecting one copies that complete definition into the current draft. **Custom** is a derived label shown whenever any owned value differs; it is not a fourth built-in. Appearance values such as theme, symbol rendering, glyph weight and variants, density, motion, and wheel color remain outside calculation profiles.

Use immutable, versioned IDs and persist concrete effective values with saved, shared, or exported charts. A later profile revision receives a new ID so old results remain reproducible. Use **Sidereal (Lahiri)** in the interface; remove the pre-production `vedic` key without an alias when implementing this model.

Do not add a separate Hellenistic profile while it would resolve to the same owned values as Traditional Western. Add a built-in only when it represents a materially distinct, expert-reviewed calculation contract and can be named without implying unsupported methodology. Two labels must not produce identical built-in settings.

### 3.1 Person-specific data

Person scope is for facts and notes about one person. The UI must name the person and say that the change applies to them. Persist through the existing person operation log so offline behavior and optional sync remain consistent.

A person's chart calculation settings (house system, zodiac/ayanamsa, orb scale and orb rules, visible points, aspects, Lilith and node variants) and their rulership model are person data (#806). Store them on the person as the `calculationSettings` and `rulership` registers through the same operation log (rulership is its own register so the settings register keeps its version and older builds ignore it), so a client's chart is calculated the same way on every device and one client's choices never change another's chart. A new person receives a copy of the user's default calculation profile (§3.2) when created, by hand or by import. A person with no saved settings, such as one created by an older build, falls back to that profile live. A saved register this build cannot read, or one written by a newer version, must not be replaced by defaults: show a notice instead of drawing a chart.

Keep the rest of the user's methodology and presentation off the person: the orb library and its per-context source, glyph weight and variants, and the degree-symbol display stay user or device preferences (§3.2, §3.3). Reproducibility settings recorded with a saved, shared, or exported chart remain part of that chart.

### 3.2 User/account preferences

Use user scope for choices that express the reader's stable language or methodology across devices:

- Language and regional date/number formatting.
- Default rulership model (part of the default calculation profile; each person's own rulership is person data, §3.1).
- Default house system, zodiac/ayanamsa, orb profile, visible points, and aspects.
- Default transit-filter profile.

These preferences must work while signed out. Apply changes locally first. When profile sync exists and the user signs in, adopt or reconcile local and remote values explicitly. Do not make offline use depend on authentication and do not silently overwrite a newer local choice.

### 3.3 Device preferences

Use device scope for choices that reasonably differ by screen, operating system, browser, or input mode:

- System/light/dark theme.
- Reduced motion and interface density.
- Drawn, Unicode, or text symbols.
- Glyph weight and Uranus/Pluto variants.
- Which Advanced groups of the Extended settings drawer are open.

Store these locally and identify them as **This device**. A header toggle may provide fast access, but the same value must also have one canonical location under Preferences.

### 3.4 Chart and page settings

Chart calculation settings that affect reproducibility must travel with a saved/shared/exported chart. Advanced chart settings should offer clear actions:

- **Apply to this chart** changes the current chart.
- **Save as my default** changes the user's starting profile for future charts.
- **Reset** changes the draft to the documented default and does not commit it.
- **Cancel** discards every change made in the dialog.

A chart preset changes the current chart draft. It must not rewrite account defaults. If the preset includes a different rulership model or house system, store that as a chart override after Apply; change the account default only after a separate **Save as my default** action.

A small set of page inputs such as the target date, comparison person, table sort, and PDF contents belongs inline. When one result has several related configuration groups, such as Astrocartography line types, bodies, Local Space, and relocation, put the whole set in one staged page-settings dialog (a centred modal, or a right slide-over drawer as Map settings uses) and show its applied summary beside the result. Keep page state in component state unless Back/reload/share should reproduce it; in that case encode stable, non-sensitive state in the URL. Do not write page state to `localStorage` unless the user explicitly chooses **Set as default**.

### 3.5 Application and administrator settings

Deployment policy, service credentials, provider choice, feature rollout, organization limits, and administrator-only controls do not belong in user Preferences. Put editable policy on a dedicated Admin route and keep secrets in server/deployment configuration.

### 3.6 Privacy and consent

Consent authorizes the specific action described beside it. AI consent must remain unchecked and unpersisted for every new request. Never promote consent to a user preference, person field, or device flag.

## 4. Use a predictable settings surface

Global Preferences must use one stable, responsive route with these groups, shown as same-page tabs (`#/preferences/:section` deep-links to one):

1. **Appearance & accessibility:** language and regional formats, theme, symbols, glyph variants/weight, density, motion. (Language was a separate General group until #650, which held nothing else.)
2. **Astrology defaults:** rulership, calculation preset, house system, zodiac/ayanamsa, orbs, points/aspects, default filters.
3. **Data & privacy:** sync/account status, local-storage persistence, export, and account-data removal.

Every group must display its scope: **Your account** or **This device**. Application-wide controls belong to Admin and must be labelled there.

Preferences save immediately and display save/sync state inline. Each change updates the local source of truth first and then synchronizes account-scoped values in the background. Announce save or sync failure without reverting a valid offline change. Do not render Apply, Done, or Cancel for the whole workspace because there is no page-wide draft to commit or discard. A dedicated route provides room for durable defaults, synchronization, exports, destructive data actions, browser history, deep links, and a reliable mobile layout.

Use these surface rules:

- A small set of page-defining inputs stays inline. When one result has several related configuration groups, use one page-specific staged modal and keep a summary of the applied state on the page.
- A large set of reversible advanced page controls uses the shared `settings-card` modal.
- A staged modal must stage every control. **Apply** commits all changes; **Cancel**, Escape, close, and backdrop discard all changes; **Reset** modifies only the draft.
- The immediate-save Preferences workspace announces save or sync status and never contains a page-wide staged commit model.
- Do not put an immediately persisted reusable control inside a staged modal unless the parent supplies its draft value and commit callback.
- Use the shared `Disclosure` component for optional inline content that does not require interruption or a commit decision. It may use semantic `<details>/<summary>` internally, but it must not expose a bare browser disclosure triangle as its only affordance.
- A destructive action uses a dedicated confirmation dialog that names the object and consequence.
- Labels such as **This view**, **This chart**, **Ada Lovelace**, **Your account**, and **This device** must make reach and persistence clear before interaction.

### Astrocartography map settings

Astrocartography uses one **Map settings** right slide-over drawer (`StagedDialog` with `placement="right"`, `MapSettingsDialog.tsx:111`, #978), not a centred modal, for every control that changes the map. The page must not render separate inline fieldsets for Line types, Bodies, Local Space, and Relocation, and it must not add an **Extended** disclosure or a second dialog.

The page-level trigger sits near the map heading and includes a compact summary of the applied state, such as **4 line types · 10 bodies · Local Space off**. The applied summary is `MapBasisBadge` (`MapSettingsDialog.tsx:36`), drawn on the map card (`AstrocartographyView.tsx:348`). The dialog contains these visible groups in this order:

1. **Line types:** MC, IC, AC, and DC checkboxes with group-level All/Clear actions.
2. **Bodies:** checkboxes grouped under **Primary bodies** and **Additional bodies**. Keep both groups in the same scrollable form; “Additional bodies” replaces the vague “Extended” label.
3. **Local Space:** one staged checkbox and concise explanation.
4. **Relocation:** optional place/coordinates with a clear action, visually secondary to the line configuration.

Opening the drawer copies the applied configuration into a draft. **Apply to map** validates and commits the whole draft, closes the drawer, updates the summary, and starts one recalculation. **Reset** changes only the draft. **Cancel**, Escape, close, and backdrop discard it and restore focus to the trigger. Keep the last valid map visible and mark it as updating until the replacement is ready.

These are page/view settings. Do not persist them silently or mix account/device preferences into the drawer. Encode them in the URL only when reload, Back, bookmarking, or sharing is expected to reproduce the map.

### Filter and settings dialog benchmark: Change filters (#1508)

The **Change filters** dialog on the Transits page is the reference layout for every filter and settings screen. The owner approved the mockup on 2026-11-12 ("perfect"), with two corrections: the Transiting planets grid shows each of the 16 bodies once, and **All** and **Clear** sit in each card's header on the same line as the card title, for every grid. A new or reworked filter or settings dialog starts from this structure and states any departure on its issue.

Approved structure, top to bottom:

1. **Frame:** a dark dialog over a dimmed chart backdrop. The title **Change filters** sits at the left and a close control at the right.
2. **Preset row:** a segmented control with Important, Outer, Personal, All, and Custom.
3. **Orb tolerance row:** a segmented control with Tight, Balanced, and Wide. Balanced is the preset default.
4. **Card area:** two columns. **Aspects** (Hard, Soft, and Minor checkboxes with glyphs, a divider, then **Applying only**) sits beside **Transiting planets** (the 16 bodies, four columns). **Natal points** (the 16 bodies plus ASC and MC, four columns, in the current key order) is a full-width card below them.
5. **Footer:** **Reset to Default** and **Apply as Default** at the left; **Cancel** and **Apply** (primary) at the right.

Placement rules:

- A mode choice is a segmented row (§6), and the row states its default. Do not use a Select for a choice of two to four short options.
- A checkbox grid sits in its own card. The card header is one line holding the title at the left and the bulk actions (**All**, **Clear**) at the right. Bulk actions never move above the grid or into the body of the card.
- The footer orders actions secondary at the left and primary at the right. The primary action is the visually strongest control and is the last one in reading order.
- - The dialog is 1057px wide (the approved reference width, 75.5rem at the 14px root, capped to the viewport minus 2rem). Below that width the two cards stack to one column.
- Vertical rhythm is `--space-6` between the preset bar, the Orb tolerance label and the card grid.
- Checkbox rows in the grids are compact on desktop (24px) and return to 44px on touch layouts (§6, Shared control anatomy). **All** and **Clear** are smaller than the footer buttons and stay at the right edge of the card header.
- Glyphs beside the checkboxes follow the user's symbol preference (§4, Appearance & accessibility). Drawn SVG is the default; no glyph style is forced over a device setting.
- Controls that share a row (the segmented rows, the footer buttons) share one height and one bottom edge. They use the shared control height of the `standard` size variant (§6, Shared control anatomy) and no feature-specific height.

Measurable rules:

- On desktop the card area has two columns. The columns of one card area are equal in width.
- Grid columns inside a card are equal in width: four for the body grids.
- A card header is one line at every verified width where the card is wider than its title plus its bulk actions; the bulk actions stay at the right edge of the header.
- All footer buttons have one height. This height is the shared control height; the pixel value is taken from the approved mockup and recorded in the component, not repeated here.
- Equal bottom edges for the two cards in a row follow §10.1 rules 1 to 3 (stretch the row, no fixed heights).

Open items: none. Decided by the owner on 2026-11-12 (recorded on #1508): the natal point order stays in key order, the glyph style follows the symbol preference, and below 640px each segmented row stacks at full width with 44px segments.

### Disclosure pattern

Expandable reference content uses one shared `Disclosure` component. A disclosure trigger is a full-width interactive row containing:

- A clear text title; a domain glyph may support the title but never replace it.
- Optional secondary text describing what will open, such as **4 line meanings**.
- Explicit **Show meanings**/**Hide meanings**, **Show details**/**Hide details**, or equally specific action text.
- The standard trailing chevron, which rotates in the open state and is hidden from assistive technology.

The entire trigger row has a minimum 44px target, pointer affordance, border/surface treatment consistent with other controls, and distinct hover, focus-visible, active, and open states. Opening must not move focus. The panel is associated with its trigger, and the trigger exposes expanded state. Several disclosures may remain open when comparison is useful. In a multi-card row an open disclosure follows §10.1 rule 6: its card grows and the neighbouring cards keep their own height.

`<details>/<summary>` is an acceptable semantic implementation. Remove the native marker only after adding the shared chevron and explicit action wording. Do not ship a raw triangle beside a title, a glyph-only trigger, or a one-off accordion skin in a feature stylesheet.

In Astrocartography, **What the lines mean** remains below the map as reference content. Render one Disclosure per selected body with its glyph plus text name, selected-line count, and **Show meanings** action. Expanded content shows each selected line type and its explanation as a separated definition entry. Use the same component for Rectification candidate details and future expandable reference content.

## 5. Build each page around a clear hierarchy

Each page should render in this order when applicable:

1. Back/context link or compact breadcrumb.
2. One descriptive `<h1>` containing feature and subject.
3. A short context line for calculation basis, person, date, or scope.
4. Primary page inputs and the main action.
5. Status or summary metrics.
6. Result content.
7. Secondary actions and advanced settings.

The primary action must be visually strongest and appear near the inputs it submits. A long form should expose completion, dirty state, and a reachable Save action without forcing the user to scan to the bottom. Secondary and destructive actions must not compete with the primary action.

Use a reading measure near 68 characters for interpretation prose, and cap the text column of a text-heavy page (About, the Changelog) at about 75 characters (`--prose-measure`) while the shell stays at the Charts page width (#1176). Width policy today: both `--shell-max-width` and `--shell-max-width-wide` are `80rem` (`app.css:103-106`). `.shell--wide` is the opt-in hook for data views, kept for a future wider value. The chart workbench's two-column state comes from its own container width (`68rem`), not from the shell. Text-heavy pages cap the text column with `--prose-measure`. Do not solve both needs with one global maximum width.

### Choose the right way to split content

Do not solve every long page with another tab row, and do not force every related result into one continuous page. Use the smallest structure that keeps the user's current task and feedback together:

| Structure                        | Use when                                                                                                                                                       |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Route-level local view**       | The content is a substantial task or visualization, benefits from Back/bookmark/share, or would push its interaction feedback several screens away.            |
| **In-page section with anchor**  | The content forms one reading or analysis flow and remains understandable in sequence.                                                                         |
| **Tabs (same-page panels only)** | Two to four compact, mutually exclusive panels share one context and switching does not need its own URL or browser history (five for a period choice, below). |
| **Disclosure**                   | Optional explanation or secondary detail can open in place without interrupting the task.                                                                      |
| **Modal form**                   | Related settings must be reviewed and committed together while the result remains visible behind the dialog.                                                   |
| **Pagination/virtualization**    | Repeated data volume, rather than information architecture, makes a list or table long.                                                                        |

**Five tabs for a period choice (#1227, owner decision 2026-11-06).** The Forecast page offers its five periods (daily, weekly, monthly, yearly and other returns) as tabs under the Transits section's own route-link row. A period is one run of the same technique at a different scale, the five labels are short and fit one row above 40rem, where the five tabs show (at 40rem and below they would clip, so the same labelled Select as the section frame replaces the row, owner decision 2026-11-07), and showing one period at a time removes a scroll of nine tables, so this one choice may use five tabs. Any other tab row stays at two to four panels, and a second tab row under a section's route links is allowed only for a period choice of this kind. A route-link row under a section heading is navigation, not tabs, and has no count limit.

Split a page when it contains more than one dominant visualization with different selection contexts, when the result a control changes is no longer visible near that control, or when a secondary task routinely begins several screenfuls below the primary task. Keep each visualization's legend, selection feedback, and interpretation in the same view. Preserve context in the URL when moving between route-level local views.

A table that is wider than its frame scrolls sideways inside the shared `.data-table-scroll` frame, which draws a fade only on an edge that hides columns (#1076, #1229; owner decision 2026-11-06). A table that fits shows no fade, and a scrolled table shows the fade on one edge at its start and on the other at its end, never on both when it is at either end. Phones follow the same rule. Decide this once in that shared style; a page must not draw its own scroll cue.

## 6. Implement forms and controls semantically

Choose controls by the decision being made, not by whichever component a nearby screen already uses:

| Decision shape                                    | Required pattern                                                                                                                                                                                                                  |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Two to four short, exclusive choices              | Segmented control implemented as a labelled radio group. Selected, hover, focus, and disabled states must remain distinct in both themes (see the segmented rules below).                                                         |
| Two to five exclusive choices needing explanation | Radio option cards with a short title and one concise consequence per choice. The entire card may activate its radio.                                                                                                             |
| Five to twelve concise choices                    | Shared Select. Use a proven accessible popover primitive when the popup must match Astraya; retain a styled native fallback.                                                                                                      |
| A long or searchable choice list                  | Combobox with text filtering, result count, full keyboard navigation, and a clear no-results state.                                                                                                                               |
| Independent multiple choices                      | Checkbox group with a visible legend. For long groups, add group-level **Select all** and **Clear** actions and show a selected count.                                                                                            |
| Independent toggles as pills                      | Pill toggles with checkbox semantics: each pill is a checkbox, and several may be selected at once. Used for aspect-family and tone choices.                                                                                      |
| Immediate persistent on/off preference            | Switch with visible state text where ambiguity is possible.                                                                                                                                                                       |
| Boolean value inside a staged form                | Checkbox. A switch must not imply immediate application when the parent requires Apply.                                                                                                                                           |
| Date                                              | Shared `DateField` with direct keyboard entry, locale-aware display, ISO storage, validation, and an optional calendar button.                                                                                                    |
| Number with a meaningful increment                | Shared `NumberField` with the same field shell and one standard stepper. Define `min`, `max`, `step`, unit, and accessible Increase/Decrease labels.                                                                              |
| Active filters                                    | `FilterSummary` showing the preset/custom name, shown/total count, and one **Change filters** action. Keep a direct **Clear** action for zero results.                                                                            |
| Optional explanatory or reference content         | Shared `Disclosure` with a full-width title, content summary, explicit Show/Hide wording, trailing chevron, and visible interaction states.                                                                                       |
| Exclusive choice opened from a button             | Pill button showing the current value that opens a card of radio options. The card opens downward when the pill sits at the top of the page and upward at the bottom. On screens 640px and below the card becomes a bottom sheet. |

Use these mappings in the current product and in new work:

- **Chart type:** a labelled pill button in the chart header that shows the current type and opens a card of exclusive choices. The card opens downward because the pill sits at the top of the page, and becomes a bottom sheet on screens 640px and below. It replaces both the Charts submenu in the rail and the chart-type pill row, so the choices are listed once, in the card.
- **Consultation preset:** a labelled pill button that shows the current preset and opens a card of exclusive preset choices. It follows the same open direction and bottom-sheet rule as Chart type.
- **Chart view:** one row of six ordinary route links on desktop and one shared labelled Select on narrow screens. Preserve chart type and view in the URL; do not render these route links with tab semantics.
- **Primary Directions time key:** four-choice segmented control: Naibod, Ptolemy, Solar arc (RA), Natal solar rate. Put the rates caption (`timing-key-rates`) below the group. The labels wrap inside a rounded strip, not a full-radius pill, so a wrapped label does not cut the active corner (#2029, `app.css` L7642-7652).
- **Planetary rulers:** a segmented pill for Modern, Traditional, and Both. The default lives in Preferences → Astrology defaults. A chart Advanced settings dialog may stage a chart-only override, but it must not silently change the user's default.
- **Which transits to show:** visible compact preset choices for Important, Outer, Personal, and All; a summary such as **Important · 12 of 48 shown**; and one **Change filters** action. When advanced values differ from every preset, show **Custom · 12 of 48 shown**. Do not add a separate Show all button beside an All preset.
- **Advanced transit filters:** segmented Tight/Balanced/Wide orb choice, clearly grouped checkboxes for aspects and bodies, group-level All/Clear actions, and a sticky modal footer. Do not place the global Planetary rulers preference inside this staged dialog.
- **Astrocartography:** one Map settings right slide-over drawer (`StagedDialog`, #978) containing Line types, Primary and Additional bodies, Local Space, and Relocation. Show only the applied summary on the page and recalculate once after Apply.
- **Year and coordinate entry (#1064, 2026-11-05, documented exception):** year and decimal coordinate fields (Cycles, Eclipses, Horary, Electional, Rectification) stay text fields, not `NumberField`. Decimal and free-form entry needs a text field.

### Shared control anatomy

Every field and selection control must come from the shared component layer. A feature must not style a raw input merely because it sits outside an existing form grid.

- `TextField`, `DateField`, `NumberField`, `Select`, and `Combobox` share label placement, control height, padding, radius, border, surface, typography, focus ring, disabled treatment, help spacing, and error placement. Textarea height may differ; its surrounding anatomy does not.
- Checkbox and radio controls share one size, stroke, selected color, focus ring, label gap, disabled treatment, and minimum row target. A checkmark and radio dot communicate different semantics within the same visual family.
- Select triggers use the same field surface as text entry. Their chevron, clear action, popup radius, option padding, selected mark, and focus treatment come from the shared Select component.
- **Segmented control (#1508, owner decisions 2026-11-12).** The container is a pill: it uses the full-radius token `--radius-full` (`--radius-full` exists since PR #1625), and the options inside are fully rounded pills too. The pill radius applies to segmented containers, single-line inputs, selects, search fields, and every button listed under Shape: pill or rounded rectangle; multi-line fields and cards keep their own shapes. The active segment has a solid accent fill with the background-colour label, which passes contrast in both themes. A selected state must also stay distinguishable in forced-colours mode, so give the active segment an outline or a system colour and do not rely on a background-only fill. The outer strip keeps the standard control height on touch (44px) and its inner pills are smaller. Every segmented control uses the shared standard height.
- Checkbox rows may be compact (24px) on dense desktop dialogs and return to the 44px target on touch layouts.
- Use `standard` and, only for dense desktop data tools, `compact` size variants. Do not create feature-specific heights, radii, or padding. Compact controls return to standard sizing on coarse-pointer/touch layouts.
- Labels, required/optional state, units, help, errors, and character/range limits occupy defined slots in the `Field` component. Reserve error space where validation is likely so controls do not jump vertically.

Bind the root `color-scheme` to Astraya's effective light/dark theme so browser date/time affordances do not contradict an explicit app theme. Never scope the only input/select styling to `.field-grid` or another layout container.

`NumberField` keeps a real numeric input for keyboard and screen-reader semantics but suppresses browser-dependent visible spinners. When stepping is useful, render the shared trailing Decrease/Increase buttons in the same order, dimensions, icon style, hover/focus/pressed states, and boundary-disabled treatment everywhere. The buttons use accessible names such as **Decrease age** and **Increase age**; Arrow Down/Up performs the same step while the input has focus. On touch layouts each step button has a 44px target. If stepping is not meaningful, omit the buttons rather than showing a different spinner style. Preserve valid intermediate typing such as an empty value, minus sign, or decimal separator until blur/submit validation.

The shared date field must remain directly editable. The calendar opens from a separate, labelled button and is optional; typing and pasting a date must never require opening it. Store `YYYY-MM-DD` independently of the localized display value. Do not hand-build a calendar grid or listbox: use a mature accessible primitive and verify arrow keys, page/month movement, Escape, focus return, touch, zoom, screen readers, and both languages. A browser-native picker is the fallback when those requirements cannot be met.

- Use a `<form>` with native submit behavior when Enter should run the operation.
- Use `<fieldset>` and `<legend>` for related controls.
- Associate every label, help text, validation message, and unit with its field.
- Preserve entered data after validation or network failure.
- Put the error beside the field and provide an error summary with links when a long form contains several errors.
- State units and accepted formats before entry. Parse and format dates, numbers, coordinates, currency, and timezones through shared deterministic helpers.
- Disable a control only when interaction cannot succeed. Explain the prerequisite next to it and provide the recovery action.
- Mobile touch targets should be at least 44 by 44 CSS pixels.

#### Pill buttons and cards

Use this pattern for the Chart type and Consultation preset controls (§2, Target chart page) and for independent aspect-family and tone toggles.

- Pill radius is `--radius-full`. The label sits inline before its pill, for example **Chart type: [Draconic ▾]**.
- An exclusive choice pill opens a card of radio options anchored to it. Only one card is open at a time. Escape closes the card, a click outside closes it, and focus returns to the pill.
- The card opens downward when the pill sits at the top of the page (Chart type and Consultation preset). The Filters card below the instrument bar opens upward.
- On screens 640px and below, the card becomes a bottom sheet.
- Independent toggles are pills with checkbox semantics, so several may be selected at once. They are not radio buttons.
- The card uses the same surface and border tokens as the Filters card. Pills and cards use existing tokens only; do not add feature-specific colours, radii, or heights.

#### Shape: pill or rounded rectangle

Every single-line control is a pill with the `--radius-full` radius (owner decision on #1650, 2026-11-16: "pills everywhere"). Heights:

- Form action buttons, single-line fields and selects use the shared height of 2.75rem (the `--control-height` token; owner answers on #1600, 2026-11-15).
- Tabs, icon-only circles, and buttons in dense rows (table and settings rows) use the compact height of 2.25rem (owner answers on #1650, 2026-11-16).
- Touch layouts keep the 44px target for every one of these controls.

These are pills:

- Single-line text, number, date, time and password inputs, with `--space-4` horizontal padding so text, date-picker icons and steppers stay clear of the curved edge. A stacked label above the field aligns with the input text through the same inline padding.
- Native selects (label above the box, `appearance: none` with a drawn chevron inset like the text) and PillSelect pills.
- Every single-line search bar. This supersedes the earlier answer (A4) that only the Fixed Stars search is a pill.
- Segmented toggles, filter chips, badges and tags.
- Tabs (reverses A3, the underline style). The active tab has a solid accent fill with the background-colour label, as the segmented control does, and an outline so it stays distinguishable in forced-colours mode. Tab pills are 2.25rem.
- Every button, including Defaults, Cancel, Apply overlays, Save, Menu, toolbar actions, and icon-and-label buttons. Menu and popover trigger buttons (Export, Defaults, Techniques, person switcher) are pills too (reverses A2).
- Form action buttons such as Cancel, Apply overlays and Save in forms and drawers, at 2.75rem.
- Buttons in dense rows, such as table Copy CSV and Download CSV, "Show X on the wheel", and the Tight, Standard and Wide orb presets, at 2.25rem.
- The bulk All, Clear and None buttons beside section labels (PLANETS, MINOR PLANETS, POINTS) and the "Use the seven-star preset" button (#1545, P3).
- Export format buttons (AAF, JSON, CSV) on Birth record.
- Sortable table column headers, the left rail toggles, and the profile tile.

Icon-only buttons are circles, not pills and not the small radius: the close (×) button, the up and down reorder buttons, number steppers, show and hide password buttons, and previous and next step buttons. A circle has equal width and height: 2.25rem on desktop and the 44px target on touch screens. Use `--radius-full` for the circle, so the shape is a true circle at every size.

These keep the small radius (`--radius-sm`) and are not pills:

- Multi-line textareas.
- Checkboxes.
- Popover and menu panels, because full rounding on tall boxes turns them into ovals. Cards are not pills either: they use `--radius`, with one token set (see Radius under the design tokens).
- Bottom sheets (`rounded-t-2xl`).
- Menu items inside an open panel: the rows in the person switcher, the nav menu, the Export menu, and the PillSelect cards.

Multi-line, stacked, or tabular containers (popovers, drawers, radio description cards, accordions, and matrices) are rounded rectangles with an 8px to 12px radius. Keep these rounded:

- Multi-line radio option cards.
- Popovers, menus, and accordions. An open panel stays rounded, and its closed trigger is a pill (a PillSelect, or a menu or popover trigger button, reversed on 2026-11-16 under #1650). A popover or menu that opens over a card uses the PillSelect card surface (`--surface-hover` fill, 1px `--muted` border) and `--radius` (8px to 12px).
- Data grids and matrices, which keep straight vertical edges.
- Multi-line fields such as a notes textarea, at the small radius. Single-line fields such as Name are pills.

## 7. Design every state, including unhappy paths

Every data-bearing component must define:

- **Initial loading:** reserve final geometry with a content-shaped placeholder when latency is visible.
- **Recalculation:** retain the last valid result, mark the region `aria-busy`, and show that it is updating.
- **First-use empty:** explain the feature and provide its primary setup action.
- **Filter empty:** name the active filter and provide **Clear filters** or **Show all**.
- **Valid zero result:** say that calculation succeeded and suggest the relevant parameter to change.
- **Partial/degraded data:** render usable fields, identify missing fields, and avoid invented fallbacks.
- **Error:** explain what failed, preserve user input, and provide Retry or a corrective action.
- **Offline:** distinguish operations that remain local from those that require the network.
- **Success:** confirm durable actions without interrupting continued work.

Use a shared status component with `role="status"` and polite live announcements for progress/success, `role="alert"` for blocking failures, and `aria-busy` on the region being updated.

In code that component is `StatusMessage`. A message that needs a reason beside its headline passes the reason as `detail`, which renders a second line inside the same live region; never a second paragraph. Screens do not hand-roll a `<p>` or `<div>` carrying `role="status"` or `role="alert"`; `test/ui-status-message.test.tsx` fails on any new one (a ratchet, #1162), and the recorded exceptions below are allowlisted there.

**Recorded exception (#1162, decision S2):** the rows inside the birth-place search popup (searching with a spinner, no matches, search failed) keep their own markup and their `status` and `alert` roles. They are rows in a listbox popup with their own spacing, not messages for a result region. Any other popup row that reports its own state may follow the same exception only if it is recorded here.

**Recorded exceptions (#1211):** these keep their own markup and live-region role because each is not a result-region message, or its markup cannot be a single `<p>`.

- Chart selection bar (`ChartView`) and the update prompt (`PwaStatus`): the announcement carries an action button, so it cannot be a plain paragraph.
- Sync popover (`SyncBadge`): a labelled popover region with its own heading, detail and link.
- Note save state (`NoteSaveStatus`): a persistent empty-capable region wrapping the visible line, so an announcement fires when the line appears.
- Page-header export status (`PageHeader`) and the PDF builder build status (`PdfExportBuilder`): an always-present region with its own `status` look, tied to its button by `aria-describedby` (the builder), and sized for the title or action row.
- Contact-step announcement (`SelectionInspector`): an atomic polite region read aloud while stepping through contacts.

Every other `role="status"` or `role="alert"` message renders through `StatusMessage`.

## 8. Make dense data scannable

- Keep table headers visible for long scroll regions.
- Right-align degrees, orbs, ages, counts, costs, and other numeric measures; use tabular numerals.
- Give columns typed metadata for alignment and data kind. Do not style by column position.
- Offer a compact density for large result sets without shrinking touch targets on mobile.
- Keep copy, CSV, and export actions adjacent to the data they affect.
- Truncate only when the full value remains available through expansion, title, or an accessible detail view.
- Keep status, primary metric, and next action visible within the first screenful.

## 9. Preserve accessibility and keyboard behavior

- Use `<header>`, `<nav>`, `<main>`, `<section>`, `<article>`, headings, lists, tables, and forms according to meaning.
- Maintain one `<main>` and a working skip link.
- Keep focus order aligned with visual order.
- Every interactive element needs a visible high-contrast focus indicator.
- Native `<dialog>` is the default modal primitive. Give it an accessible title, contain focus, close on Escape, and restore focus to the trigger.
- Menus close on selection, outside interaction, Escape, focus departure, and route change. Escape restores focus to the trigger.
- Same-page tabs implement arrow-key navigation and selected-state semantics. Route navigation remains ordinary links. On route entry focus moves to the page h1, or in a section frame to the section's h1; changing sub-view within a section keeps focus on the control used.
- Icon-only controls require accessible names and visible tooltips or adjacent explanation when meaning is not universal.
- Charts must expose equivalent structured data. Decorative chart graphics remain hidden from assistive technology when the table is the accessible equivalent.
- Honor `prefers-reduced-motion`; motion must communicate state and never be required to understand it.

Do not treat an axe pass as proof of usability. Test keyboard flow, focus restoration, zoom, screen-reader announcements, and high-density content manually when the feature changes those behaviors.

## 10. Design responsively by content type

Use layout modes for reading, forms, visualizations, data tables, and builders. Prefer container queries when a component's available width matters more than the viewport.

Verify at least:

- 390×844 is the primary baseline (iPhone 12 to 17e class). 430px wide (Plus/Max class) is the secondary breakpoint.
- 768×1024 tablet.
- 1280×800 laptop.
- 1440×900 desktop.
- 3440×1440 ultra-wide.

This five-size matrix is the e2e viewport matrix. Mockups and owner visual checks use one narrower standard instead (§17.2): 390×844, 1280×800 and 3440×1440, each in light and dark.

At narrow widths, dropdown menus become in-flow panels, tables scroll within labelled containers, settings dialogs remain operable without hidden footer actions, and sticky regions must not consume most of a short viewport. At ultra-wide widths, prose remains readable and dense data may expand.

Fixed or edge-to-edge chrome (sticky headers, bottom action bars, full-screen dialogs) must respect the iOS safe area. `index.html` sets `viewport-fit=cover` (owner decision #2125, 2026-11-29). Pad sticky and fixed chrome with `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)`, and with `env(safe-area-inset-left)` and `env(safe-area-inset-right)` where it is full width.

### 10.1 Multi-card pages

These rules apply to every page that lays out more than one card, at every size listed above.

1. **Bottom row shares one bottom edge.** Cards that sit side by side in the bottom row of a grid end on the same bottom border line, so the page ends on one straight line. Stretch the row (`align-items: stretch`) and let the slack fall inside the card's own content; do not set a fixed height or a `min-height` to equalise neighbours.
2. **Shorter column is at least about 90% of the taller column.** Where two columns sit side by side, the shorter column's height must be at least about 90% of the taller column's height at the verified widths (390×844, 1280×800, 3440×1440). Meet this from content and the grid's column proportions. If a page cannot meet it from content alone, report the page and the shortfall; do not force heights to close the gap.

   **Documented exception (PDF builder, #1075).** The Documents PDF builder is exempt from the 90% rule by owner decision (2026-11-04). Every setting sits in the left column and the Export summary (`.pdf-summary-sticky`) sits at the top of the right column, so the summary is much shorter than the form and the columns are not balanced. The summary is a sticky panel that stays in view while the form scrolls; it sits beside the form only from the 64rem container breakpoint and stacks below the form on a phone. User impact: on wide screens the right column is mostly empty below the summary, and the user keeps the export contents in view as they choose sections. Measured at 1280×800: form column 1021px, summary 152px (15%); at 3440×1440 the same heights.

   **Documented exception (Primary Directions #1233 and Profections #1236, owner decision 2026-11-07).** The Primary Directions controls sit in a sticky panel beside the long results, and the Profections rulership choice sits in a short card beside its table and meanings. In both the side panel is much shorter than the results column, which is intended: the Primary Directions panel stays in view while the results scroll. As with the PDF builder, the columns are not balanced and the 90% rule does not apply to these two pairs.

   **Documented exception (Birth record, #1729, owner decision 2026-11-18).** On the birth record every card sizes to its content: rules 1 and 2 do not apply to it, and the columns end at different heights. This reverses the #895 shared-bottom-edge rule for this one page; Consultation and Horary keep it. Reason: the Location card used to take the left column's slack, so a long card filled with empty space and looked unfinished. Measured before the change at 1280×800: Location card 543.69px; at 390×844: 665.52px, with the Notes card ending 39.5px below its last field at both sizes.

3. **Sizes follow content.** A card is never forced to a different height just to match a neighbour. Equal bottom edges come from the shared grid, not from fixed heights.
4. **Grid edges match the content width.** The grid's left and right edges line up with the page's content width on every page.
5. **Use shared classes and tokens.** Multi-card layouts use the shared grid or card classes and design tokens only; no hard-coded hex, rgb, or hsl values.
6. **An open card does not stretch its neighbours (#1231, owner decision 2026-11-07).** When a card in a row opens (a `Disclosure`, an expanded section), the row stops stretching: the open card grows, and the cards beside it keep their own height instead of filling with whitespace. This is the expanded-state exception to rule 1, so the bottom edges differ only while a card is open and line up again when it closes. The 90% rule (rule 2) is judged with every card closed. The shared grid (`.consultation-grid`) applies this with one `:has(.primitive-disclosure.open)` rule (the birth record sizes to content, so it needs no such rule, #1729); a multi-card page that gains a `Disclosure` in a column adds its grid to that rule.

### 10.2 Tool-page layout

A tool page (a screen that takes inputs and returns results, such as Planetary cycles, Eclipses, Horary, Electional and Rectification) uses one pattern, already shipped by #896, #916 and #975 and used by #1051-#1054:

- At desktop widths the top zone is a 60/40 split: the form takes 60% and a side panel takes 40%. The grid is `minmax(0, 3fr) minmax(0, 2fr)` (`.tool-layout`, `app.css:927-940`, from `52rem`).
- The results run full width below that pair.
- On a phone the zones stack in the same order: form, panel, results.
- The §10.1 90% rule applies to the form/panel pair. The pair stretches to one bottom edge and is balanced by content, not by a fixed height (§10.1 rules 1 to 3).
- Link guidance: a link that leaves the page for another route is an anchor (§2). Use the shared button classes when it should look like a button.

**Documented exception (Horary, #1065).** Horary keeps the three-card layout shipped by #895 instead of the 60/40 form and side panel pair. Its side-by-side cards already keep the shorter card at least 90% of the taller (§10.1, checked by the #895 baseline), so the layout satisfies the balance rule without the tool-page grid, and moving it would add churn without a gain for the user. Horary therefore does not use `.tool-layout`. User impact: Horary reads as three cards rather than a form beside a panel, and the other tool pages keep the 60/40 split. Decided by the owner on #1065.

## 11. Use the design system rather than local styling

- Use the spacing, type, semantic-color, radius, elevation, and motion tokens in `app.css`.
- **Radius.** `--radius`, `--radius-sm`, `--radius-md` and `--radius-lg` cover boxes and cards. Every single-line control, every button (including icon-only circles), tabs, filter chips and badges use `--radius-full` (equal to 999px), per "Shape: pill or rounded rectangle" (#1650, 2026-11-16). Textareas, checkboxes, popover and menu panels keep `--radius-sm`, the box radii, or the bottom-sheet radius. Cards use `--radius`, with one token set for every card: `--radius` radius, `--space-4` padding on all four sides, a 1px `--line` border, the `--surface` fill, and a title in `--h2-size` at `--h2-weight`. A card holds no second card: a disclosure inside a card drops its own border, radius and fill (#1850, #1851, #1853, #1867).
- **Type scale (#1353).** The major-second scale in `:root` is `--text-xs` 0.79rem, `--text-sm` 0.889rem, `--text-base` 1rem, `--text-lg` 1.125rem, `--text-xl` 1.266rem and `--text-2xl` 1.424rem. Three further sizes have their own tokens, so no literal is needed for them: `--text-2xs` 0.75rem, `--text-caption` 0.85rem and `--text-md` 1.05rem.
- **Headings (#1354).** One h2 spec and one h3 spec apply to cards, prose and pages. The h2 is `--h2-size` (`--text-lg`, 1.125rem), `--h2-weight` 600 and `--h2-margin` 0. The h3 is `--h3-size` (`--text-base`, 1rem), `--h3-weight` 600 and `--h3-margin` 0. The six tokens are defined once in `:root` and every heading rule in `app.css` reads them. Prose h2 and h3 follow the same spec as cards (owner decision 2026-11-11: no prose exception). Space around a heading comes from the container's gap or from padding on the heading, never from heading margin.
  - **Exceptions** (identity only; none changes size, weight or margin): `.shell > h2` keeps its uppercase, 0.11em tracking and accent colour; `.birth-record-card h2` keeps its uppercase, 0.04em tracking and muted colour; `.prose h2` keeps its -0.015em tracking; `.focus-interpretation h3` and `.relationship-summary h3` keep their accent colour; `.pdf-summary-card h2` and `.page-header--section` h2 keep `--fg` colour and (page header) a 1.2 line height; `.admin-stack > h2` keeps its tight line height.
- **Monospace (#1359).** `--font-mono` (`ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`) is the only monospace family in `app.css`. It applies to `code` and `pre`. No other rule hard-codes a monospace family; tabular figures use `font-variant-numeric` on the inherited family.
- Keep layout spacing on the `--space-*` token scale unless visualization geometry requires a specialized value. The root font size is 14px (`app.css:339`, `font-size: 87.5%`), so the tokens resolve to 3.5, 7, 10.5, 14, 21, 28 and 42px (`--space-1` to `--space-12`, `app.css:98-104`). That scale is the grid; it is a 3.5px grid, not a 4px one.
- Use semantic state tokens for danger, warning, success, info, and focus. Astrology colors do not double as UI state colors.
- Use shared Button, Notice, Field, TextField, DateField, NumberField, Select, Checkbox, Radio, ChoiceGroup, OptionCards, FilterSummary, Disclosure, SelectionInspector, StatusMessage, EmptyState, DataTable, and settings-dialog primitives as they become available.
- Do not add hard-coded colors, shadows, arbitrary inline style objects, or one-off disabled/loading behavior in a feature component.
- **Chart and map geometry is exempt from the token rule (#1064, 2026-11-05).** Astrocartography map line colours and sign washes (`app.css` astrocartography rules) are chart and map geometry, not UI state or surface colour. They may keep their literal values. Astrology colours still do not double as UI state colours.
- Keep motion short and functional. Define hover, active, focus, disabled, busy, selected, and error states for every interactive component.
- Keep both light and dark themes complete. A new token or component state is unfinished until both are legible.
- No utility CSS framework (no Tailwind CSS) and no third-party icon library (no Lucide). Icons are inline SVG.
- Reference colours, spacing, and radii through the native CSS custom properties (for example `var(--surface)`). Component styles contain no literal values for them.

## 12. Keep language and formatting consistent

- All user-facing text lives in co-located `*.messages.ts` catalogues with English and Dutch parity.
- Use one term for one feature throughout navigation, headings, buttons, help, and errors.
- Use sentence case for page titles, menu items, labels, and buttons unless a proper name requires otherwise.
- Button labels describe the action and object: **Save birth record**, **Build PDF**, **Clear filters**.
- Avoid implementation words such as cache, payload, provider, register, or op-log in ordinary product copy.
- Pass the current locale into shared formatting helpers. Do not call browser-locale formatting ad hoc inside screens.
- Define and document the display timezone for every timestamp. Include units and use deterministic currency formatting.

## 13. Protect destructive and privacy-sensitive actions

- Prefer reversible deletion with Undo or restore.
- Permanent deletion must name what will be removed, describe sync/server consequences, and require an explicit destructive confirmation.
- Do not use color alone to identify destructive actions.
- Keep account removal, local-data removal, person deletion, and chart deletion distinct in language and consequence.
- Explain what leaves the device before a network/AI action and request consent at that action.

## 14. Preserve perceived performance

- A click must produce visual feedback immediately.
- Disable duplicate submissions while preserving the label context, for example **Building PDF…**.
- Use optimistic updates only when rollback is safe and understandable.
- Preserve the previous result while recalculating when stale data is clearly marked.
- Lazy-load route-scale features and heavy export/rendering libraries.
- Avoid layout shift by reserving chart, table, and status geometry.
- Do not add a spinner when a stable skeleton, progress label, or retained result communicates more.

## 15. Required implementation review for a new feature

Before considering a UI feature complete, verify:

- [ ] The design follows the target experience rather than copying known design debt from an existing screen.
- [ ] The goal, scope, owner, lifetime, persistence, sync, and reset behavior are documented.
- [ ] Navigation placement follows the canonical hierarchy and adds no third menu level.
- [ ] Chart types appear once in the page header; the six chart views use one route-level local navigation; every interactive chart places its Selection inspector directly after it in DOM order, beside it when space permits and immediately below otherwise.
- [ ] Page title identifies the feature and subject.
- [ ] Global, account, device, person, chart, page, and request state are not conflated.
- [ ] Apply, Cancel, Reset, Done, and Set as default have truthful behavior.
- [ ] Related page settings use one coherent form; no nested “Extended” or duplicate settings surface was added.
- [ ] Loading, empty, zero-result, partial-data, error, offline, and success states are handled.
- [ ] Primary, secondary, and destructive actions have clear visual hierarchy.
- [ ] Keyboard navigation, focus handling, semantic HTML, live announcements, and touch targets work.
- [ ] English and Dutch copy are complete and use existing product terminology.
- [ ] Dates, times, numbers, currencies, coordinates, and units use shared formatters.
- [ ] The control follows the decision matrix; no raw select/date styling or one-off choice pattern was added.
- [ ] Fields and selection controls use the shared anatomy, and numeric steppers use the standard NumberField buttons and keyboard behavior.
- [ ] Expandable content uses the shared Disclosure pattern and communicates what opens without relying on a triangle, glyph, or color.
- [ ] The feature works at the required viewport matrix in both themes.
- [ ] Meaningful page-specific export actions register and render in that page's content toolbar.
- [ ] Tests cover meaningful route/registry, keyboard/dialog, responsive-overflow, and state behavior affected by the change.
- [ ] Relevant `MAP.md` files and feature metadata are updated.
- [ ] `npm run check` passes without warnings.

If a feature cannot satisfy a rule because of a product or technical constraint, document the exception and its user impact in the change description. Do not silently introduce a second interaction model.

## 16. Validate the experience with real tasks

Code review and automated accessibility checks cannot establish whether the information architecture is intuitive. Before finalizing a major shell, navigation, settings, or workflow change, cover representative tasks with both a newer reader and an experienced astrology user in mind.

**Acceptance evidence.** A Playwright spec per user journey is the acceptance evidence (owner decision 2026-11-02, confirmed 2026-11-03). Real-user sessions are advisory: run them when useful, but they do not gate acceptance. The journeys:

1. Add a person and reach their natal chart.
2. Select a sign, body, house cusp, and aspect; confirm each meaning appears beside its visualization on a wide layout and directly below it on a narrow layout; then move among all six chart views (Wheel, Aspects, Matrix, Elements, Placements, and Patterns & condition) without losing chart context.
3. Enter a target date, change the Primary Directions time key, and filter transits without guessing which control to use.
4. Configure Astrocartography line types, bodies, Local Space, and relocation in one pass; expand a body's line meanings; then cancel another settings draft without changing the map.
5. Switch to another person and open the same feature.
6. Change one chart only, then separately change the user's default.
7. Export the current result, build a PDF, and create a full-data backup.
8. Recover from an incomplete record, zero-result filter, calculation failure, and offline network action.

Use these quality targets:

- The user can identify the active person, feature, and calculation basis within three seconds.
- Switching people takes at most two actions and does not require returning to the People list.
- Any primary feature is reachable without navigating through more than one expandable group.
- The primary action and current status are visible in the first screenful at 1280×800.
- An interactive visualization's selection feedback remains adjacent on wide layouts and immediately below on narrow layouts, with no unrelated module between them.
- Equivalent fields, selection controls, and number steppers are visually recognizable as the same component on every tested page.
- No user must guess whether a change applies to this view, chart, person, account, device, or application.
- Back, reload, and sharing preserve the state users reasonably expect them to preserve.

When product telemetry is appropriate, collect only privacy-respecting interaction events needed to answer a stated UX question, such as failed searches, abandoned setup, or repeated menu detours. Do not capture birth data, chart contents, free text, or astrology results. Prefer short usability sessions over permanent analytics when direct observation answers the question.

## 17. Shared rules for the UI redesign umbrella (#827)

These rules apply to every view issue in the redesign umbrella. View issues link here instead of restating them.

### 17.1 Tailwind-to-token mapping

The redesign specs use Tailwind-style class names. The project bans Tailwind (see section 11), so map each name to a token in `src/ui/app.css`. Each UI PR must record the mapping it used in its description.

| Spec name                                        | App token                         |
| ------------------------------------------------ | --------------------------------- |
| `border-neutral-800`, `border-white/10`          | `--line`                          |
| `bg-neutral-900/40`, `bg-neutral-900`            | `--surface` (low-opacity fill)    |
| canvas `#0b0d14`                                 | `--bg` (`#0b0c18`)                |
| `rounded-lg`                                     | `--radius`                        |
| `font-mono text-xs`                              | `--text-xs` with tabular-nums (G) |
| `text-neutral-400`                               | `--muted`                         |
| `border-b-2` route indicator                     | per #818                          |
| `max-w-2xl` (drawer maximum width, #824, D-824c) | `--drawer-max-width` (42rem)      |

### 17.2 Mockup gate

- Test sizes: 390×844, 1280×800, and 3440×1440. This is the one viewport standard for mockups and owner visual checks; the e2e viewport matrix keeps all five sizes in §10.
- Themes: light and dark.
- A static mockup must be reviewed and approved by the owner before any real build starts.
- Mockups are not committed to the repository.

### 17.3 Shared verification

Every UI PR in the umbrella must meet these checks:

- `npm run check` passes with zero warnings.
- `test/ui-primitive-enforcement.test.ts` passes.
- Every new user-facing string has both `en` and `nl` entries in its `*.messages.ts` catalogue.

### 17.4 Related issues

- Shared table style: #825.
- G = #826 (primitive and token gaps)
- Tab row: #818.
- Chart view: #817, #824.
