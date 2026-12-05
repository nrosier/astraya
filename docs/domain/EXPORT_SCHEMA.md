# Astraya export schema reference

Issue #561. The source of truth is `src/domain/full-export.ts`'s own `FullExport`/`ExportedPerson`/`ExportedChart`
TypeScript interfaces; this is the readable copy, paired with a hand-authored JSON Schema at
`docs/schema/astraya-export.schema.json` for external tooling that isn't TypeScript.

## What this covers, and what it doesn't

This is the **documented, versioned Astraya JSON schema** half of #561's two acceptance paths. Birth records can
also be exchanged with other astrology programs as **AAF** (whose records begin with an `#A93` chunk), from the
AAF'97 specification; that is a separate format with its own mapping and limits, documented in
`docs/domain/AAF_INTERCHANGE.md` (#591). This document commits only to Astraya's own JSON schema being stable, versioned,
and backward-compatibility-tracked.

## Top-level shape

```ts
interface FullExport {
  format: 'astraya-export'; // FULL_EXPORT_FORMAT — identifies this as an Astraya export, never changes
  version: number; // FULL_EXPORT_VERSION — see "Compatibility policy" below
  exportedAt: string; // ISO 8601 instant
  app: { version: string }; // the Astraya release that produced this file
  preferences: {
    settings: ExtendedSettings; // chart/extended-settings.ts — the device's default calculation settings; a person without their own uses these (v3: see ExportedPerson.calculationSettings)
    rulership: 'modern' | 'traditional' | 'both'; // v4 (#806): the device's default rulership; a person's own is ExportedPerson.rulership
    symbolClass: string;
  };
  note: string; // human-readable summary of which settings were in force
  people: ExportedPerson[];
  research?: ExportedResearch; // #1194 — saved queries, pins and annotations; absent when there are none
  horary?: ExportedHorary; // #2090 — saved horary judgments and their record versions; absent when there are none
  techniques?: ExportedTechniques; // #2132 — replayable artifacts for returns, secondary progression, solar arc and horary; absent when none were built
}

// #1194 — live items only, so deleted queries and unpinned pins are not carried.
interface ExportedResearch {
  savedQueries: { id: string; name: string; definition: SavedQueryDefinition }[]; // src/store/saved-queries.ts
  pins: { id: string; target: PinTarget; annotation?: { revisions: ExportedNoteRevision[] } }[]; // src/store/pins.ts; the annotation carries every revision, forks included
  omittedUnreadable?: number; // live items this build could not read exactly and left out; present only above zero
}

interface ExportedPerson {
  id: string;
  displayName: string;
  placeLabel: string;
  timeAccuracy: 'recorded' | 'remembered' | 'approximate' | 'unknown'; // Person['timeAccuracy']
  notes: string;
  birth?: BirthMomentInput; // absent if the birth record is incomplete
  missing: string[]; // required fields the stored record lacks
  calculationSettings?: ExtendedSettings; // #806 (v3) — this person's own chart settings, which their charts below were computed with; absent in v2 files
  rulership?: 'modern' | 'traditional' | 'both'; // #806 (v4) — this person's own planetary rulers, which their charts below were computed with; absent in v2 and v3 files
  relocationPlaces?: RelocationPlace[]; // #587 — named alternate places (#559), absent if none are saved
  lifeEvents?: LifeEvent[]; // #1399 — dated life events { id, date, time?, label }, date-then-time order, at most 100; absent if none
  fixedStars?: ChosenFixedStar[]; // #860 — chosen catalogue fixed stars, absent if none are saved
  customPoints?: CustomPointDefinition[]; // #587 — custom formula points (#566), absent if none are saved
  natalChart?: ExportedChart; // absent if birth is incomplete, or chartError explains a failure
  harmonicCharts?: ExportedHarmonicChart[]; // named Varga charts, absent without usable houses
  chartError?: string;
  calculation?: CalculationArtifact; // #582 — natal inputs, provenance and SHA-256 fingerprints; see below
  birthNote?: { revisions: ExportedNoteRevision[] }; // #919 — every revision of the Birth Record note; `notes` is the head's text; absent if none
  consultationNotes?: { id: string; revisions: ExportedNoteRevision[] }[]; // #919 — Consultation notes, oldest first, keyed by note id; absent if none
}

// #919 — one immutable note revision: its text, the ids of the revisions it was written on top of, and its HLC timestamp.
interface ExportedNoteRevision {
  id: string;
  text: string;
  parents: string[];
  hlc: string;
}

interface ExportedHarmonicChart {
  key: string; // Varga preset key, currently D1/D9/D10
  label: string;
  harmonic: number;
  convention: string; // #725 — the preset's convention note, English; D10 says the classical odd/even sign restart is not applied
  source: {
    kind: 'radix';
    transform: 'longitude-times-n-mod-360';
    houses: 'whole-sign-from-harmonic-ascendant';
  };
  radixPositions: HarmonicPositionProvenanceRow[]; // each body’s radix and transformed longitudes
  chart: ExportedChart;
}

interface ExportedChart {
  sect: 'day' | 'night';
  positions: PositionRow[]; // chart-tables.ts's own row shapes — see that module for each row's fields; #724 adds optional `stationary`/`stationType`, present only with the station window on
  houses?: {
    cusps: HouseCuspRow[];
    angles: AngleRow[];
    derivedPoints: DerivedPointRow[];
  }; // absent if the birth time is unknown or the house system has no solution at this latitude
  aspects: AspectRow[];
  dignities: DignityRow[];
  dispositors: DispositorRow[];
  antiscia: AntisciaRow[]; // #556 — always computed, independent of any setting
  declinations: DeclinationContactRow[]; // #556 — always computed, independent of any setting
  midpointTree: MidpointTreeRow[]; // #556 — empty unless `dial90Visible` is set
  allMidpoints: AllMidpointsRow[]; // #555 — empty unless `midpointsVisible` is set
}
```

Every row type (`PositionRow`, `HouseCuspRow`, `AngleRow`, `DerivedPointRow`, `AspectRow`, `DignityRow`,
`DispositorRow`, `AntisciaRow`, `DeclinationContactRow`, `MidpointTreeRow`, `AllMidpointsRow`) is a flat object of
plain strings/numbers/booleans, defined and exported from `src/domain/chart-tables.ts`. This document does not
restate every field of every row type — that would duplicate (and risk drifting from) the TypeScript source; the
JSON Schema file does enumerate them structurally.

## Compatibility policy

`FULL_EXPORT_VERSION` is a plain integer, exported from `src/domain/full-export.ts`.

- **Additive, non-breaking change — no version bump required:** adding a new optional field to any existing
  interface, or a new row type gated behind its own setting (so an old reader simply doesn't recognise the key and
  ignores it). Most of this schema's growth so far has been this kind (e.g. #556/#555's `antiscia`/`declinations`/
  `midpointTree`/`allMidpoints` fields).
- **Breaking change — version bump required, and must be noted in this document's own changelog below:** removing
  a field, renaming a field, changing a field's type or required-ness, or changing the meaning of an existing value
  without changing its shape (e.g. a sign-index convention changing from 0-based to 1-based).
- **Changelog (#2087):** `AspectRow` (and so each `aspects` entry) gains optional `motion`, one of `applying`, `exact`,
  `separating` or `indeterminate`. It is additive, so the version stays v5. It is present only for `exact` (orb 0) and
  `indeterminate` (equal speeds, not exact) aspects; `applying` and `separating` aspects omit it and keep the boolean
  `applying` as before. An older reader ignores the key.
- **Restore** (#587). `src/domain/full-export-importer.ts` validates and stages a restore:
  `validateFullExport` strictly checks `format` and `version` — it accepts the versions in `SUPPORTED_IMPORT_VERSIONS`
  (2, 3 and 4) and rejects anything older or newer by name, never guessing; a v2 person has no settings of their own, so
  they take the file's `preferences.settings` (#806), and a v2 or v3 person has no rulership of their own, so they take
  the file's `preferences.rulership` — each is what their charts in that file were computed with — and the per-field shape of each `ExportedPerson`'s birth
  record, named places and custom points, reusing the same field readers `src/domain/person.ts` already applies
  to the op-log itself (not a second, looser validator), and rejects two people sharing one id or a person id
  that is itself a reserved register name (`__proto__`/`constructor`/`prototype`), rather than letting either
  reach `store.mutate` and fail in a way the preview never explained. It deliberately never validates or restores
  `natalChart`/`harmonicCharts`/`chartError`/`calculation`: the birth record is this file's own stated source of
  truth, and a chart is always recomputable, so restoring a stale computed chart from a file would be restoring
  exactly what this project refuses to treat as truth. A calculation snapshot arriving from outside the
  device (a share link) goes through `decodeCalculationSnapshot` (#717), which refuses an unsupported future
  version or an unregistered/out-of-range calculation field with a typed `SnapshotDecodeError`, and migrates
  v1/v2/unversioned payloads deterministically; `parseCalculationSnapshot`'s best-effort, field-by-field repair is
  kept only for a device's own saved default. The importer likewise fails closed and names what's unsupported.
  `stageFullExportRestore` then classifies each person new/updated/unchanged against this device's current
  people and builds the exact field-level mutations a restore would write, touching only fields that actually
  differ. A person already soft-deleted on this device (`store.state.deleted.people`) is classified
  `deletedLocally` instead of `new`: `deleted` is its own last-write-wins register (`fold.ts`), untouched by a
  restore, so writing every other field would not make them reappear — the preview says so rather than
  claiming a "new" person who, after confirming, stays invisible. The UI (`PreferencesView.tsx`, Data &
  privacy) previews this before writing anything, and applies it as one `store.mutate` call so the whole
  restore commits atomically (one IndexedDB transaction) or not at all.
- **Check** (#582 follow-up). `verifyCalculationArtifact` (`src/domain/calculation-artifact.ts`) existed and
  was tested in isolation but had no caller anywhere in the app — #582's own stated goal, verifying an old
  result after an ephemeris/timezone/policy upgrade, had no UI. `src/domain/full-export-check.ts`'s
  `checkExportedCalculations` is the one place that reads a `calculation` field at all, deliberately apart from
  restore: checking whether an old chart still reproduces is a different question from deciding whether to
  restore people from the same file, and restore's own validator never trusts that field for what it writes.
  It reads `calculation` straight off the file's raw, unvalidated `people` array (matched by index against
  `validateFullExport`'s trusted `id`/`displayName`), and relies on `verifyCalculationArtifact`'s own SHA-256
  integrity check — rather than a second parallel shape validator — to turn a malformed artifact into an
  `'inconsistent'` verdict or a caught, per-person `'error'`, never a crash. The UI (`PreferencesView.tsx`,
  Data & privacy, "Check a calculation file…") only ever reads a file and shows verified/changed/inconsistent/
  no-artifact/error per person — it writes nothing, so unlike Restore it has no confirm step.

## Version history

- **v1** (initial, #541-era): `format`, `version`, `exportedAt`, `app`, `preferences`, `note`, `people[]`, with
  each `ExportedChart` carrying `sect`/`positions`/`houses`/`aspects`/`dignities`/`dispositors`.
- **v2** (#561, this document): adds `antiscia`/`declinations`/`midpointTree`/`allMidpoints` to `ExportedChart`.
  These fields were actually added across two earlier changes in the same work session (#556, then #555) _without_
  a version bump — a lapse against the policy this document itself states. This bump corrects that retroactively
  (the shape a v1-labelled file could have had was already stale by the time this document was written) and is the
  first version bump made under the policy above, going forward. #557 later added optional `harmonicCharts` with
  radix-to-result position provenance for the named Varga presets; it is additive, so the version remains v2.
  #725 added `ExportedHarmonicChart.convention`, the preset's convention note (D10: no odd/even sign restart); additive, still v2.
  #582 added optional `ExportedPerson.calculation`, the natal chart's `CalculationArtifact`; also additive, still v2.
  #587 added optional `ExportedPerson.relocationPlaces`/`customPoints` — both read internally for chart
  computation since #559/#566 but never carried back out, so a restore built on an export missing them would
  have been lossy; also additive, still v2.
  #724 added the optional station-window and motion-score settings (`preferences.settings.stationWindow`/`motionScore`), the
  optional positions `stationary`/`stationType` fields, and a `note` disclosure, all present only while on; additive, still v2.
- **v3** (#806): chart calculation settings moved from the device onto the person, so `ExportedPerson` gains
  optional `calculationSettings` (the settings that person's `natalChart`/`harmonicCharts` were computed with), and
  `preferences.settings` now means the device's default profile rather than "every setting in force". The importer
  reads v2 and v3. Restoring writes a person's `calculationSettings` register only when it differs. An older
  build rejects a v3 file by version, and an older build reading the op log ignores the register (accepted, #806 D6;
  noted in the release notes).
- **v4** (#806): planetary rulers moved from the device onto the person too, as their own `rulership` register, so
  `ExportedPerson` gains optional `rulership` (the rulers that person's `natalChart`/`harmonicCharts` were computed
  with), and `preferences.rulership` now means the device's default rulership rather than "what the charts below were
  computed with" — a change of meaning, which is why this is a bump rather than an additive field. The importer reads
  v2, v3 and v4: a v2 or v3 person takes the file's `preferences.rulership`, exactly what their charts in that file
  were computed with. Restoring writes a person's `rulership` register only when it differs. An older build rejects a
  v4 file by version, so a build older than this one cannot restore it; an older build reading the op log ignores the
  `rulership` register and draws with its own device rulership (accepted, noted in the release notes). Reverting to an
  older build loses nothing: the registers stay in the log and are picked up again on upgrade.
  #919 added optional `ExportedPerson.birthNote` (every revision of the Birth Record note) and `ExportedPerson.consultationNotes`
  (each note's revisions, keyed by note id); both additive, so the version stays v4. An older reader ignores them and still
  sees the head text in `notes`. A restore writes only the revisions the store does not already hold, through the note
  mutation path, and never writes the legacy `person.notes` register.
  #1399 added optional `ExportedPerson.lifeEvents` (dated life events, written in date-then-time order and only when
  the person has some); additive, so there is no version bump and the export stays v4. An older importer ignores the
  field. The importer rejects a present but malformed list (more than 100 events, a repeated id, a bad date or time,
  an empty or over-long label) as malformed at `people[n].lifeEvents`; a file without the field leaves the stored
  events alone, and a list that equals the stored one writes nothing.
- **v5** (#2045): the midpoint-tree orb default moved from 1° to 0°15′ (Solar Fire's 1°00′ on the 360° circle, a
  quarter degree on the 90° dial). The shape is unchanged, but a `midpointTreeOrb` of exactly 1 in a person's
  `calculationSettings` (or, in a v2 file, in `preferences.settings`) now means different things by version: in a v2,
  v3 or v4 file it is the old default and is restored as 0.25; in a v5 file it is the user's own choice and is kept.
  Every other value is restored as written. That is a change of meaning, hence the bump. The importer reads v2 to v5.
  An older build rejects a v5 file by version. The per-chart `calculation` artifacts are snapshots and keep their
  stored orb in every version.

#1194 added the optional top-level `research` block (saved event-search queries, pins and
their annotations); additive, so the version stays v4. An older reader ignores it. Only live items are exported: a
deleted query, an unpinned pin and the annotation of one are left out, and so is an item this build cannot read
exactly (counted in `omittedUnreadable`). A restore adds only what the device lacks and never overwrites: a query or pin
whose id is already here is skipped, only the missing annotation revisions are written (oldest first, so forks survive),
and an item the reader deleted on the device is skipped and never brought back. Every write goes through the store's
own guards, so a malformed or over-limit entry refuses the whole file with a path. A pin id must be the one its target derives to (`k-` plus 80 bits of the SHA-256 of the pin identity); a file with a
mismatched id is refused with the path. A restored pin writes its target only, never a fresh tombstone write, so a backup
cannot undo an unpin made on another device, and an id erased on the device is never written back. Unknown keys in a
saved query definition are dropped. As for notes, restoring an annotation revision can change which text is shown as
the head, since a revision is stamped with its write time; every version stays visible.

#2090 added the optional top-level `horary` block (saved horary judgments). It is additive, so the version stays v5 and
no version bump is made. An older reader ignores the block, and a file with no judgments has no `horary` key at all.
Each judgment carries its own record version (3 today), separate from the export version. Only live, readable,
current-version judgments are exported, ordered by id; a judgment this build cannot read exactly, or one still on
record version 1 or 2, is left out and counted in `omittedUnreadable`. The record is written as stored: the summary is never
recomputed, so a reopened judgment shows what was judged when it was saved.

#2132 added the optional top-level `techniques` block (owner decision 2026-12-03: store technique artifacts in the full
export). It is additive, so the version stays v5, an older reader ignores it, and a file made without it, or in which no
artifact could be built, has no `techniques` key at all. `asOf` is the UTC date the targets were taken at (12:00 UT).
`people[]` holds, per person with a computed chart, the `CalculationArtifact`s of the solar return of that year, the first
lunar return from that date, the secondary progression (Naibod) and the solar arc directions (solar arc, x1, direct);
`horary[]` holds one artifact per exported horary judgment, cast at its question moment. Each artifact records the
settings the engine really used (`technique.effectiveSnapshot`) beside the requested `snapshot`: a progression only the
person's zodiac on default houses and orbs (#1935), a horary chart its own house system and the Lilly 1647 orbs. A
technique that cannot be built (no return in range, no Web Crypto) is left out. "Check a calculation file…" recomputes
each artifact from its own recorded inputs and reports it per technique: verified, changed (with the provenance that
differs), inconsistent or unreadable. The exported chart tables are still not compared.

The question text is written only when the user ticks "Include question text" in Preferences (off by default, Q1). When
it is held back, the judgment still exports and `questionsExcluded` counts the judgments whose text was left out. A
judgment with an empty question carries no `question` key either way.

Restore (#2090) adds what the device lacks and never changes what it already has. Its rules:

- **No overwrite.** A judgment whose id is already on the device is counted in `alreadyHere` and is left as it is.
- **No undelete.** A judgment the reader deleted on this device is counted in `deletedHere` and is never brought back.
- **No write-back of an erased judgment.** An id erased by a purge on this device is counted in `deletedHere` and is
  never written again.
- **The summary is never recomputed.** A restored judgment keeps the summary written in the file, exactly as the file
  holds it.
- **Version 1 and future-version records are skipped and counted** (Q3). A record on version 1 is counted in
  `skippedVersion1`; a version 2 record restores, re-written at version 3 with the solved flag absent (#2238); a record above version 3 is counted in `skippedFutureVersion`. Neither is refused, and the rest of
  the file still restores.
- **A reason text that no longer matches is skipped and counted** (Q5). Each practitioner reason is the canonical English
  text frozen at save time. If a reason in an older backup no longer matches the text its key now has, that judgment is
  counted in `skippedReasonChanged`, and the rest of the file still restores.
- **The save time does not travel.** A restored judgment is a new write, so it shows the restore date (Q4). No field
  carries the original save time.
- **Anything else that is malformed refuses the whole block**, with a path, before the store is touched: an unknown key,
  a repeated or non-`h-` id, a bad question, or a record the reader cannot read.

## Calculation artifact

`ExportedPerson.calculation` (#582) records what produced `natalChart`, defined in `src/domain/calculation-artifact.ts`:

- `moment` and `snapshot` — the complete inputs: the birth record, and the settings, rulers and custom points.
- `provenance` — the app and Swiss Ephemeris versions, the pinned SHA-256 of every ephemeris data file, the requested
  and effective house system (they differ when the engine falls back, e.g. Placidus inside a polar circle) with the
  engine's warning, and how the birth time became an instant: offset, its source (`manual`, `tzdb`, `lmt`), zone,
  calendar, DST alternatives, time warnings and the runtime's tzdb fingerprint.
- `fingerprint` — lower-case hex SHA-256 of a canonical JSON text (object keys sorted, `Map`s as key-sorted entry
  lists, `NaN`/`Infinity` as strings, `undefined` fields omitted): `snapshotHash` over the snapshot, `inputHash` over
  `{ moment, snapshot }`, and `resultHash` over the full computed `ChartData`, not over the exported rows.

The same inputs on the same engine, data files and tzdb give the same `resultHash`. It is absent when the exporting
browser had no Web Crypto (a non-secure context).

## Station window and motion score

Two optional settings (#724) are both **off by default**, and an absent field is the off state, so an export made with
both off is byte for byte what it was before they existed. Neither changes the Almuten or any other score.

- **`preferences.settings.stationWindow`** — `{ k }`, present only when the window is on. **This is an Astraya
  convention, not a cited rule.** Avelar & Ribeiro (2010) give the mean speeds (pp. 59–60) and define a station (p. 61)
  but give no speed threshold, so `k` (default 0.05) is chosen here, not taken from the source. A planet is stationary
  when `|longitudeSpeed| ≤ k × meanDailySpeed`, inclusive at the boundary. Mercury through Pluto qualify; the Sun, the
  Moon, nodes, Lilith, Chiron and asteroids never do.
- **`preferences.settings.motionScore`** — `true` only when on. Display-only: it adds scoring to the condition table and
  changes no calculated value.
- **Positions rows** — with the window on, a planet inside it has `stationary: true`, and `stationType: 'first' | 'second'`
  when the type can be told. A stationary planet whose type cannot be told has `stationary` alone. Rows are unchanged with
  the window off.
- **The note** — `note` gains a sentence naming the convention, its `k`, and the citations (mean speeds: A&R 2010, pp. 59–60;
  a station: p. 61; the motion score: p. 197) only while either setting is on.

**Method and citations, for a reader of the file:**

- Mean daily speeds (degrees per day): Saturn 0°02'01", Jupiter 0°04'59", Mars 0°31'27", Sun, Venus and Mercury each 0°59'08",
  Moon 13°10'36" — Avelar & Ribeiro (2010), pp. 59–60. Uranus, Neptune and Pluto have no figure in that book: their
  station detection uses 360 divided by the orbital period from the NASA Planetary Fact Sheet (30589, 59800 and 90560 days), a modern figure, not from
  Avelar & Ribeiro, and they never get a motion score.
- First and second stations: the first is the station a planet makes in direct motion, before its retrograde phase, and
  the second the one made in retrograde motion, before its direct phase (A&R 2010, p. 61). The type comes from the sign of
  the longitude acceleration at that moment.
- Motion score (A&R 2010, p. 197): direct +4, retrograde −5; a first station scores as retrograde, a second as direct;
  fast (faster than mean speed) +2, slow −2. The Sun and Moon get the speed points only, as decided for this app.
- The window threshold itself is uncited: it is an Astraya convention.

## How this is kept true

- `test/domain-full-export.test.ts` asserts `FullExport.version` matches `FULL_EXPORT_VERSION` and exercises every
  `ExportedChart` field's presence/absence rules (houses undefined, antiscia/declinations always present, midpoint
  fields gated on their settings).
- `docs/schema/astraya-export.schema.json` is the external-tooling-facing structural counterpart; keep both in
  step with `src/domain/full-export.ts`/`src/domain/chart-tables.ts` when either changes.
- `test/domain-full-export-importer.test.ts` exercises the restore side: `validateFullExport` against a real
  archive and against versions both older and newer than `FULL_EXPORT_VERSION`, malformed-field and
  duplicate/reserved-id rejection, `stageFullExportRestore`'s new/updated/unchanged/deletedLocally
  classification (including that a soft-deleted person's fields update without un-deleting them), and —
  against a real store — that a restore batch containing one malformed mutation commits none of it. A separate
  `describe` block in the same file asserts, structurally, that the version check imports `FULL_EXPORT_VERSION`
  and never references `calculation-snapshot.ts` — a numeric-mismatch test alone can't tell "the right
  constant" from "a wrong one that currently happens to share its value," which is exactly how #605 slipped
  through once already. `test/ui-PreferencesView.messages.test.ts` checks the restore strings' actual wording
  (pluralization, per-locale status words) in both `en` and `nl`, which key-parity and compile-time checks
  don't catch.
