/**
 * The Preferences workspace (#506/#510): durable account/device settings in one stable place,
 * per `docs/ui/UI-UX_GUIDELINES.md` §3's setting-scope model — a reader should never have to
 * remember that the rulers choice lives in a chart's Extended settings and the symbol class
 * lives in the header. Every control here is the *same* control other screens already use
 * (`RulershipSetting`, `SymbolSetting`, the language and theme `ChoiceGroup`s), writing the same
 * shared device/account preference those screens read — this page is one more place to reach
 * it, not a second source of truth for it.
 *
 * Three tabs (Appearance & accessibility / Astrology defaults / Data & privacy, #650): the page had
 * grown past a screenful per subsection, and the panels are mutually exclusive and share one
 * context, which is the guidelines' case for same-page tabs (§5). `#/preferences/:section` still
 * deep-links to a tab; switching tabs replaces the URL in place, so it adds no history entry. Language
 * sits under Appearance, with the other things that change how the app looks and reads.
 *
 * Full-data/CSV export lives under Data & privacy per the guidelines (not the header's Export
 * menu, where it still *also* lives today — moving it out of there, and moving Build PDF to a
 * Documents destination, is the remaining Phase 2 task this screen's existence unblocks, not
 * done in this slice).
 *
 * Restore (#587) and "Check a calculation file" (#582) are two separate actions, deliberately:
 * restoring people and verifying an old chart's calculation are different questions, and restore
 * never trusts a `calculation` field for what it writes. Check only ever reads a file and shows
 * results — it writes nothing, so it has no confirm step the way restore does.
 */
/**
 * @module ui/PreferencesView
 * @purpose Preferences workspace (#506/#510): Appearance & accessibility/Astrology defaults/Data & privacy as Cards with 60/40 rows (#966), each reusing the screen's own existing device/account-preference controls rather than duplicating them.
 * @conventions Every control is the same shared component/hook other screens already use (RulershipSetting.tsx, SymbolSetting.tsx, theme-dom.ts for the theme, locale.ts for the language) — this screen never reads or writes a setting's storage directly. Full-data export reuses domain/full-export.js's pure functions, the same ones AppNav.tsx's Export menu calls. "Check a calculation file" (#582) reuses validateFullExport for the same format/version errors Restore gives, but reads `calculation` off the raw parsed JSON directly, since the validated FullExport never carries that field.
 * @exports PreferencesView
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { aafToExportedPeople, isAafText, peopleToAaf } from '../domain/aaf-people.js';
import {
  buildFullExport,
  fullExportFilename,
  peopleAafFilename,
  peopleCsvFilename,
  peopleToCsv,
} from '../domain/full-export.js';
import { buildResearchExport, findMismatchedPin } from '../domain/research-export.js';
import {
  stageFullExportRestore,
  validateFullExport,
  type RestoreItem,
  type RestorePreview,
} from '../domain/full-export-importer.js';
import {
  checkExportedCalculations,
  checkExportedTechniques,
  type PersonCalculationCheck,
} from '../domain/full-export-check.js';
import type { ExistingHorary } from '../domain/horary-export.js';
import { APP_VERSION } from '../version.js';
import { PREFERENCES_SECTIONS, routeHref, type PreferencesSection } from './route.js';
import { replaceRoute } from './nav-history.js';
import { Tabs, tabPanelProps } from './primitives/Tabs.js';
import {
  DENSITY_CHOICES,
  isDensityChoice,
  isMotionChoice,
  MOTION_CHOICES,
  useDensity,
  useMotion,
} from './appearance-settings.js';
import { Button } from './primitives/Button.js';
import { Checkbox } from './primitives/Checkbox.js';
import { ConfirmDialog } from './primitives/ConfirmDialog.js';
import { ChoiceGroup } from './primitives/ChoiceGroup.js';
import { FileInput } from './primitives/FileInput.js';
import { importFileTooLargeText } from './import-file-limit.js';
import { Select } from './primitives/Select.js';
import { StatusMessage } from './primitives/StatusMessage.js';
import { downloadText } from './download.js';
import { useEphemerisProvider } from './EphemerisProviderContext.js';
import { CORPUS_LOCALES } from '../interpretation/schema.js';
import { isLocale, useLocale } from './locale.js';
import { useMessages } from './messages.js';
import { SortableTable } from './SortableTable.js';
import type { TableColumn } from './table-sort.js';
import { preferencesViewMessages } from './PreferencesView.messages.js';
import { DEFAULT_EXTENDED_SETTINGS } from '../chart/extended-settings.js';
import { readDefaultCalculationProfile, useDefaultCalculationProfile } from './default-calculation-profile.js';
import { ExtendedSettingsPanel } from './ExtendedSettingsPanel.js';
import { RulershipSetting } from './RulershipSetting.js';
import { OrbLibraryEditor } from './OrbLibraryEditor.js';
import { useOrbContextSource, useOrbLibrary } from './orb-library-store.js';
import { useRulershipChoice } from './rulership-setting.js';
import { SymbolSetting } from './SymbolSetting.js';
import { useOptionalStore } from './store-context.js';
import { applyTheme, readStoredTheme, writeStoredTheme } from './theme-dom.js';
import { isTheme, THEME_CYCLE, type Theme } from './theme.js';
import { useSymbolClass } from './symbol-setting.js';
import { PageHeader } from './PageHeader.js';
import { PreferencesRow } from './PreferencesRow.js';
import { useRegisterExports } from './export-registry.js';
import { failureText } from './api-error.js';
import { AccountTwoStepSignIn } from './AccountPanel.js';

interface ExportStatus {
  readonly kind: 'busy' | 'done' | 'error';
  readonly text: string;
}

/**
 * Puts focus on the open tab's panel when a link to that section was followed: on purpose, so a screen reader says
 * where it landed. The panel is labelled by its tab (#966 removed the repeated sub-heading). It does not scroll: the
 * tabs sit just above the panel, and scrolling it to the top would hide the page title and the tab strip.
 */
function focusSection(section: PreferencesSection): void {
  document.getElementById(`preferences-panel-${section}`)?.focus({ preventScroll: true });
}

export function PreferencesView({
  section,
}: { readonly section?: PreferencesSection | undefined } = {}): React.JSX.Element {
  const t = useMessages(preferencesViewMessages);
  const [motion, setMotion] = useMotion();
  const [density, setDensity] = useDensity();
  const store = useOptionalStore();
  const { provider } = useEphemerisProvider();
  // The device default rulership (#806): what a new person starts with, and what a screen with no single person shows.
  const [rulership, setRulership] = useRulershipChoice();
  // The chart-setup editor here edits the device's default profile (#806): the starting point for a person who has
  // not saved settings of their own. A person's own settings are changed on that person's chart screens.
  const [savedDefault, saveDefault] = useDefaultCalculationProfile();
  const extendedSettings = savedDefault?.settings ?? DEFAULT_EXTENDED_SETTINGS;
  // A person an import creates receives a copy of these (#806), as a person added by hand does.
  const newPersonDefaults = { settings: extendedSettings, rulership };
  const orbLibrary = useOrbLibrary();
  const orbSources = useOrbContextSource();
  const [symbolClass] = useSymbolClass();
  // The interface language is a shared store (locale.ts), so every place that reads it stays in step with this control.
  const [locale, setLocale] = useLocale();
  const [theme, setTheme] = useState<Theme>(() => readStoredTheme());
  const [status, setStatus] = useState<ExportStatus | undefined>(undefined);
  // Question text is confidential (#2090), so it leaves the export only when the reader ticks this; off by default.
  const [includeHoraryQuestions, setIncludeHoraryQuestions] = useState(false);
  const [preview, setPreview] = useState<RestorePreview | undefined>(undefined);
  const [restoring, setRestoring] = useState(false);
  // Count the files chosen for restore and for the calculation check, so only the last one acts (#2113).
  const restoreSelection = useRef(0);
  const checkSelection = useRef(0);
  const [restoreSourceName, setRestoreSourceName] = useState<string | undefined>(undefined);
  // The restore summary shown in the confirmation dialog, or undefined while it is closed; Apply restore gets focus back.
  const [confirmingRestore, setConfirmingRestore] = useState<string>();
  const restoreTrigger = useRef<HTMLElement | null>(null);
  const [checks, setChecks] = useState<readonly PersonCalculationCheck[] | undefined>(undefined);
  // Two near-identical result tables can be on screen at once (restore, then check, or vice versa); each has its
  // own caption, so a reader is not left telling them apart by column header text alone.
  const restoreColumns = useMemo<readonly TableColumn<RestoreItem>[]>(
    () => [
      {
        key: 'name',
        label: t.restoreNameColumn,
        valueOf: (item) => (item.displayName === '' ? t.restoreNoName : item.displayName),
      },
      { key: 'status', label: t.restoreStatusColumn, valueOf: (item) => t.restoreStatusWord[item.status] },
    ],
    [t],
  );
  const checkColumns = useMemo<readonly TableColumn<PersonCalculationCheck>[]>(
    () => [
      {
        key: 'name',
        label: t.restoreNameColumn,
        valueOf: (check) =>
          check.technique === undefined
            ? check.displayName === ''
              ? t.restoreNoName
              : check.displayName
            : t.checkTechniqueRow(check.displayName, check.technique),
      },
      {
        key: 'result',
        label: t.checkResultColumn,
        valueOf: (check) =>
          check.technique === undefined ? t.checkResult(check.outcome) : t.checkTechniqueResult(check.outcome),
      },
    ],
    [t],
  );

  // An action may return a note to add after "exported" (the horary counts of #2090); the others return nothing.
  const run = (what: string, action: () => Promise<string | undefined> | string | undefined): void => {
    setStatus({ kind: 'busy', text: t.exportPreparing(what) });
    void Promise.resolve()
      .then(action)
      .then((note) => {
        setStatus({ kind: 'done', text: note === undefined ? t.exportDone(what) : `${t.exportDone(what)} ${note}` });
      })
      .catch((error: unknown) => {
        setStatus({ kind: 'error', text: t.exportFailed(error instanceof Error ? error.message : String(error)) });
      });
  };

  const exportEverything = (): void => {
    run(t.exportEverythingName, async () => {
      if (provider === undefined) throw new Error(t.exportNeedsEngine);
      if (store === undefined) throw new Error(t.exportNeedsStore);
      const now = new Date();
      // This device's own default calculation settings (#541) — not a fixed claim about
      // "application defaults" that would go stale once a user has customized anything.
      const settings = readDefaultCalculationProfile()?.settings ?? DEFAULT_EXTENDED_SETTINGS;
      const archive = await buildFullExport({
        people: [...store.state.people.values()],
        provider,
        appVersion: APP_VERSION,
        settings,
        rulership,
        symbolClass,
        now,
        notes: store.state,
        research: buildResearchExport(store.state),
        horaryJudgments: store.state.horaryJudgments,
        includeHoraryQuestions,
        includeTechniques: true,
      });
      downloadText(fullExportFilename(now), `${JSON.stringify(archive, null, 2)}\n`, 'application/json');
      // Question text held back and judgments that could not be read exactly are counted, so the reader is told.
      const excluded = archive.horary?.questionsExcluded ?? 0;
      const unreadable = archive.horary?.omittedUnreadable ?? 0;
      const note = [
        excluded > 0 ? t.horaryQuestionsExcluded(excluded) : '',
        unreadable > 0 ? t.horaryUnreadableLeftOut(unreadable) : '',
      ]
        .filter((line) => line !== '')
        .join(' ');
      return note === '' ? undefined : note;
    });
  };

  const exportPeopleAaf = (): void => {
    if (store === undefined) {
      setStatus({ kind: 'error', text: t.exportNeedsStore });
      return;
    }
    const { text, skipped } = peopleToAaf([...store.state.people.values()]);
    downloadText(peopleAafFilename(new Date()), text, 'text/plain');
    // AAF needs a date and a place, so a person without them cannot be written; the status says who was left out.
    const done = t.exportDone(t.exportPeopleAafName);
    setStatus({ kind: 'done', text: skipped.length === 0 ? done : `${done} ${t.exportAafSkipped(skipped.length)}` });
  };

  const exportPeopleCsv = (): void => {
    run(t.exportPeopleName, () => {
      if (store === undefined) throw new Error(t.exportNeedsStore);
      const now = new Date();
      downloadText(peopleCsvFilename(now), peopleToCsv([...store.state.people.values()]), 'text/csv');
    });
  };

  // The Data & privacy downloads, also in the header Export menu, disabled exactly as their body buttons are (#887).
  const exportNeedsStore = store === undefined;
  useRegisterExports(
    [
      { key: 'everything', label: t.exportEverything, run: exportEverything },
      { key: 'people-csv', label: t.exportPeopleCsv, run: exportPeopleCsv },
      { key: 'people-aaf', label: t.exportPeopleAaf, run: exportPeopleAaf },
    ].map((item) => ({ ...item, disabled: exportNeedsStore })),
  );

  // What this device already holds of the horary judgments, for the restore to skip (#2090); read, never written.
  const existingHorary = (): ExistingHorary => ({
    judgments: store?.state.horaryJudgments ?? new Map(),
    deleted: { judgments: store?.state.deleted.horaryJudgments ?? new Map() },
    erased: { judgments: store?.state.erased.horaryJudgments ?? new Set() },
  });

  // Validate and stage only — nothing is written here. `confirmRestore` below is the one
  // place that calls `store.mutate`, and it does so once, for every person's mutations
  // flattened into a single batch, so the whole restore commits atomically or not at all.
  const onRestoreFileChosen = (file: File | undefined): void => {
    if (file === undefined) return;
    if (store === undefined) {
      setStatus({ kind: 'error', text: t.exportNeedsStore });
      return;
    }
    restoreSelection.current += 1;
    const generation = restoreSelection.current;
    setPreview(undefined);
    setRestoreSourceName(undefined);
    const tooLarge = importFileTooLargeText(file, locale);
    if (tooLarge !== undefined) {
      setStatus({ kind: 'error', text: tooLarge });
      return;
    }
    setStatus({ kind: 'busy', text: t.restorePreparing });
    void file
      .text()
      .then(async (text) => {
        if (generation !== restoreSelection.current) return;
        // An AAF file (#591) is staged through the same reviewed restore as a full export.
        if (isAafText(text)) {
          const { people, errors } = aafToExportedPeople(text);
          const staged = stageFullExportRestore(
            { people },
            store.state.people,
            store.state.deleted.people,
            newPersonDefaults,
            store.state,
            store.state,
          );
          setPreview(staged);
          setRestoreSourceName(file.name);
          const firstError = errors[0];
          setStatus({
            kind: 'done',
            text:
              firstError === undefined
                ? t.restoreReadyToReview
                : `${t.restoreReadyToReview} ${t.restoreAafErrors(errors.length, `line ${String(firstError.line)}: ${firstError.message}`)}`,
          });
          return;
        }
        let parsed: unknown;
        try {
          parsed = JSON.parse(text);
        } catch {
          throw new Error(t.restoreInvalidJson);
        }
        const result = validateFullExport(parsed);
        if (!result.ok) throw new Error(t.restoreInvalid(result.error));
        // A pin id must be the one its own target derives to; this is asynchronous, so it is checked here, once.
        const mismatch =
          result.value.research === undefined ? undefined : await findMismatchedPin(result.value.research);
        if (generation !== restoreSelection.current) return;
        if (mismatch !== undefined) {
          throw new Error(
            t.restoreInvalid({ kind: 'malformed', path: mismatch, reason: 'is not the id its own event derives to' }),
          );
        }
        const staged = stageFullExportRestore(
          result.value,
          store.state.people,
          store.state.deleted.people,
          newPersonDefaults,
          store.state,
          store.state,
          existingHorary(),
        );
        setPreview(staged);
        setRestoreSourceName(file.name);
        // The counts themselves are shown once, inside the preview panel below (`restoreStaged`)
        // — this status line only has to say there's something to look at, not repeat it.
        setStatus({ kind: 'done', text: t.restoreReadyToReview });
      })
      .catch((error: unknown) => {
        if (generation !== restoreSelection.current) return;
        setStatus({ kind: 'error', text: failureText(error) });
      });
  };

  // First call (`confirmed` false) only opens the confirmation dialog with the summary text; the dialog's confirm calls it again with `true`.
  const confirmRestore = (confirmed: boolean): void => {
    if (preview === undefined || store === undefined) return;
    // People, research and saved horary judgments commit together in this one batch (#2090), so a restore is all or nothing.
    const horaryMutations = preview.horary?.mutations ?? [];
    const mutations = [
      ...preview.items.flatMap((item) => item.mutations),
      ...(preview.research?.mutations ?? []),
      ...horaryMutations,
    ];
    if (mutations.length === 0) {
      restoreSelection.current += 1;
      setPreview(undefined);
      setRestoreSourceName(undefined);
      setStatus({ kind: 'done', text: t.restoreNothingToApply });
      return;
    }
    const peopleMutations = preview.items.some((item) => item.mutations.length > 0);
    const research = preview.research;
    const horaryCount = preview.horary?.newJudgments ?? 0;
    const researchHasMutations = research !== undefined && research.mutations.length > 0;
    const baseConfirm =
      research !== undefined && !peopleMutations
        ? t.restoreResearchConfirm(research)
        : t.restoreConfirm(
            preview.newCount,
            preview.updatedCount,
            preview.deletedLocallyCount,
            researchHasMutations ? t.restoreResearchAlso(research) : '',
          );
    const confirmText =
      !peopleMutations && !researchHasMutations
        ? t.restoreHoraryConfirm(horaryCount)
        : horaryCount > 0
          ? `${baseConfirm} ${t.restoreHoraryAlso(horaryCount)}`
          : baseConfirm;
    if (!confirmed) {
      setConfirmingRestore(confirmText);
      return;
    }
    setRestoring(true);
    setStatus({ kind: 'busy', text: t.restoreApplying });
    void store
      .mutate(mutations)
      .then(() => {
        restoreSelection.current += 1;
        setPreview(undefined);
        setRestoreSourceName(undefined);
        // #1921: after an import, open the people list with no person selected, so the user picks or searches.
        window.location.hash = '#/people';
        setStatus({
          kind: 'done',
          text: `${t.restoreApplied(preview.newCount, preview.updatedCount, preview.deletedLocallyCount)}${researchHasMutations ? ` ${t.restoreResearchApplied(research)}` : ''}${horaryCount > 0 ? ` ${t.restoreHoraryApplied(horaryCount)}` : ''}`,
        });
      })
      .catch((error: unknown) => {
        setStatus({ kind: 'error', text: t.restoreFailed(error instanceof Error ? error.message : String(error)) });
      })
      .finally(() => {
        setRestoring(false);
      });
  };

  // Reads a calculation file and checks it (#582) — never writes anything, so there is no
  // confirm step, unlike restore. Reads `calculation` off the *raw* parsed JSON, not off
  // `validateFullExport`'s own result, which deliberately never carries that field through.
  const onCheckFileChosen = (file: File | undefined): void => {
    if (file === undefined) return;
    if (provider === undefined) {
      setStatus({ kind: 'error', text: t.exportNeedsEngine });
      return;
    }
    checkSelection.current += 1;
    const generation = checkSelection.current;
    setChecks(undefined);
    const tooLarge = importFileTooLargeText(file, locale);
    if (tooLarge !== undefined) {
      setStatus({ kind: 'error', text: tooLarge });
      return;
    }
    setStatus({ kind: 'busy', text: t.checkPreparing });
    void file
      .text()
      .then(async (text) => {
        if (generation !== checkSelection.current) return;
        let parsed: unknown;
        try {
          parsed = JSON.parse(text);
        } catch {
          throw new Error(t.restoreInvalidJson);
        }
        const result = validateFullExport(parsed);
        if (!result.ok) throw new Error(t.restoreInvalid(result.error));
        const rawPeople =
          typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as { people?: unknown }).people)
            ? (parsed as { people: readonly unknown[] }).people
            : [];
        const current = { astrayaVersion: APP_VERSION, swephVersion: await provider.version() };
        if (generation !== checkSelection.current) return;
        const results = [
          ...(await checkExportedCalculations(result.value, rawPeople, provider, current)),
          ...(await checkExportedTechniques(result.value, parsed, provider, current)),
        ];
        if (generation !== checkSelection.current) return;
        setChecks(results);
        const counts = { verified: 0, changed: 0, inconsistent: 0, 'no-artifact': 0, error: 0 };
        for (const { outcome } of results) counts[outcome.kind] += 1;
        setStatus({
          kind: 'done',
          text: t.checkStaged(
            counts.verified,
            counts.changed,
            counts.inconsistent,
            counts['no-artifact'],
            counts.error,
            results.some((row) => row.technique !== undefined),
          ),
        });
      })
      .catch((error: unknown) => {
        if (generation !== checkSelection.current) return;
        setStatus({ kind: 'error', text: t.checkFailed(error instanceof Error ? error.message : String(error)) });
      });
  };

  // Set by a tab switch, so the effect below does not pull focus off the tab the reader is on (#650). A link to a
  // section (the other way the section changes) is followed on purpose and does move focus to the panel heading.
  const switchedByTab = useRef(false);
  useEffect(() => {
    if (switchedByTab.current) {
      switchedByTab.current = false;
      return;
    }
    if (section !== undefined) focusSection(section);
  }, [section]);

  const tabItems = PREFERENCES_SECTIONS.map((key) => ({ key, label: t.tabLabels[key] }));
  // A tab switch is a view of one page, not a page (it adds no history entry); a link to a section opens its tab.
  const active: PreferencesSection = section ?? PREFERENCES_SECTIONS[0];
  const selectTab = (next: PreferencesSection): void => {
    switchedByTab.current = true;
    replaceRoute(routeHref({ kind: 'preferences', section: next }));
  };

  return (
    <main className="shell">
      <PageHeader title={t.heading} subtitle={t.intro} />

      <Tabs idBase="preferences" label={t.tablistLabel} items={tabItems} active={active} onSelect={selectTab} />

      <div {...tabPanelProps('preferences', active)} className="preferences-panel">
        <p className="hint preferences-scope">{t.scope[active]}</p>

        {active === 'appearance' && (
          <>
            <div className="preferences-grid">
              <section className="preferences-card" aria-labelledby="preferences-card-interface">
                <h2 id="preferences-card-interface" className="preferences-card-title">
                  {t.cardInterface}
                </h2>
                <PreferencesRow title={t.languageTitle} info={t.languageLabel} infoLabel={t.infoLabel(t.languageTitle)}>
                  <ChoiceGroup
                    label={t.languageTitle}
                    value={locale}
                    segmented
                    options={CORPUS_LOCALES.map((code) => ({ value: code, label: code.toUpperCase() }))}
                    onChange={(value) => {
                      if (isLocale(value)) setLocale(value);
                    }}
                  />
                </PreferencesRow>
                <PreferencesRow title={t.themeTitle} info={t.themeLabel} infoLabel={t.infoLabel(t.themeTitle)}>
                  <ChoiceGroup
                    label={t.themeTitle}
                    value={theme}
                    segmented
                    options={THEME_CYCLE.map((choice) => ({ value: choice, label: t.themeOptions[choice] }))}
                    onChange={(value) => {
                      if (!isTheme(value)) return;
                      writeStoredTheme(value);
                      applyTheme(value);
                      setTheme(value);
                    }}
                  />
                </PreferencesRow>
                <PreferencesRow title={t.motionLabel} info={t.motionHint} infoLabel={t.infoLabel(t.motionLabel)}>
                  <Select
                    label={t.motionLabel}
                    hideLabel
                    value={motion}
                    options={MOTION_CHOICES.map((choice) => ({ value: choice, label: t.motionOptions[choice] }))}
                    onChange={(value) => {
                      if (isMotionChoice(value)) setMotion(value);
                    }}
                  />
                </PreferencesRow>
                <PreferencesRow title={t.densityLabel} info={t.densityHint} infoLabel={t.infoLabel(t.densityLabel)}>
                  <Select
                    label={t.densityLabel}
                    hideLabel
                    value={density}
                    options={DENSITY_CHOICES.map((choice) => ({ value: choice, label: t.densityOptions[choice] }))}
                    onChange={(value) => {
                      if (isDensityChoice(value)) setDensity(value);
                    }}
                  />
                </PreferencesRow>
              </section>

              <section className="preferences-card" aria-labelledby="preferences-card-symbols">
                <h2 id="preferences-card-symbols" className="preferences-card-title">
                  {t.cardSymbols}
                </h2>
                <SymbolSetting rows />
              </section>
            </div>
          </>
        )}

        {active === 'astrology' && (
          <>
            <section className="preferences-card" aria-labelledby="preferences-card-rulership">
              <h2 id="preferences-card-rulership" className="preferences-card-title">
                {t.cardRulership}
              </h2>
              <p className="hint">{t.rulersSubtitle}</p>
              <div className="preferences-rulership">
                <RulershipSetting
                  value={rulership}
                  onChange={(choice) => {
                    setRulership(choice);
                    if (savedDefault !== undefined) saveDefault(savedDefault.settings, choice);
                  }}
                />
              </div>
            </section>

            <section className="preferences-card" aria-labelledby="preferences-card-orbs">
              <h2 id="preferences-card-orbs" className="preferences-card-title">
                {t.cardOrbs}
              </h2>
              <OrbLibraryEditor profiles={orbLibrary.profiles} sources={orbSources} />

              {/* The chart-setup editor (#563): the same ExtendedSettingsPanel every chart screen
          already uses, reachable here as its own dedicated entry point rather than only hidden
          behind a chart's own "Extended settings" trigger — one place to review every
          calculation-affecting setting before computing, per the audit's own ask. Bound to the
          device's default profile (#806): what a person starts from until they save settings of their own. */}
              <p className="hint">{t.chartSetupSubtitle}</p>
              {provider === undefined ? (
                <p className="hint">{t.chartSetupNeedsEngine}</p>
              ) : (
                <ExtendedSettingsPanel
                  value={extendedSettings}
                  rulership={rulership}
                  onRedraw={(next, rulers) => {
                    setRulership(rulers);
                    saveDefault(next, rulers);
                  }}
                  provider={provider}
                />
              )}
            </section>
          </>
        )}

        {active === 'data' && (
          <>
            <section className="preferences-card" aria-labelledby="preferences-card-export">
              <h2 id="preferences-card-export" className="preferences-card-title">
                {t.cardExport}
              </h2>
              <p className="hint">{t.exportEverythingHint}</p>
              <Checkbox
                label={t.horaryQuestionsLabel}
                description={t.horaryQuestionsHelp}
                checked={includeHoraryQuestions}
                onChange={setIncludeHoraryQuestions}
              />
              <div className="preferences-action-group">
                <Button
                  variant="plain"
                  type="button"
                  disabled={store === undefined}
                  aria-label={store === undefined ? `${t.exportEverything} — ${t.exportNeedsStore}` : undefined}
                  onClick={exportEverything}
                >
                  {t.exportEverything}
                </Button>
                <Button
                  variant="plain"
                  type="button"
                  disabled={store === undefined}
                  aria-label={store === undefined ? `${t.exportPeopleCsv} — ${t.exportNeedsStore}` : undefined}
                  onClick={exportPeopleCsv}
                >
                  {t.exportPeopleCsv}
                </Button>
                <Button
                  variant="plain"
                  type="button"
                  disabled={store === undefined}
                  aria-label={store === undefined ? `${t.exportPeopleAaf} — ${t.exportNeedsStore}` : undefined}
                  onClick={exportPeopleAaf}
                >
                  {t.exportPeopleAaf}
                </Button>
              </div>
            </section>

            <section className="preferences-card" aria-labelledby="preferences-card-import">
              <h2 id="preferences-card-import" className="preferences-card-title">
                {t.cardImport}
              </h2>
              <p className="hint">{t.restoreHint}</p>
              <div className="preferences-action-group">
                <FileInput
                  buttonLabel={t.restoreFromFile}
                  accept="application/json,.json,.aaf,text/plain"
                  disabled={store === undefined || restoring}
                  disabledReason={t.exportNeedsStore}
                  primary
                  onChange={onRestoreFileChosen}
                />
              </div>
              {preview !== undefined && (
                <div>
                  {restoreSourceName !== undefined && (
                    <p className="hint">{t.restoreFromFileName(restoreSourceName)}</p>
                  )}
                  <p>
                    {t.restoreStaged(
                      preview.newCount,
                      preview.updatedCount,
                      preview.unchangedCount,
                      preview.deletedLocallyCount,
                    )}
                  </p>
                  {preview.research !== undefined && <p>{t.restoreResearchStaged(preview.research)}</p>}
                  {preview.horary !== undefined && <p>{t.restoreHoraryStaged(preview.horary)}</p>}
                  <SortableTable
                    wrap
                    caption={t.restorePreviewHeading}
                    columns={restoreColumns}
                    rows={preview.items}
                    getRowKey={(item) => item.id}
                  />
                  <div className="preferences-action-group">
                    <Button
                      variant="primary"
                      busy={restoring}
                      busyLabel={t.restoreApplying}
                      onClick={(event) => {
                        restoreTrigger.current = event.currentTarget;
                        confirmRestore(false);
                      }}
                    >
                      {t.restoreApply}
                    </Button>
                  </div>
                </div>
              )}
              <p className="hint">{t.checkHint}</p>
              <div className="preferences-action-group">
                <FileInput
                  buttonLabel={t.checkFromFile}
                  accept="application/json"
                  disabled={provider === undefined}
                  disabledReason={t.exportNeedsEngine}
                  onChange={onCheckFileChosen}
                />
              </div>
              {checks !== undefined && (
                <SortableTable
                  wrap
                  caption={t.checkResultsHeading}
                  columns={checkColumns}
                  rows={checks}
                  getRowKey={(check) =>
                    `${check.technique ?? 'natal'}:${check.id}:${check.outcome.kind === 'error' ? check.outcome.message : ''}`
                  }
                />
              )}
            </section>

            <AccountTwoStepSignIn />

            {status !== undefined && (
              <StatusMessage
                kind={status.kind === 'busy' ? 'loading' : status.kind === 'done' ? 'success' : 'error'}
                className="preferences-export-status"
              >
                {status.text}
              </StatusMessage>
            )}
          </>
        )}
      </div>
      <ConfirmDialog
        open={confirmingRestore !== undefined}
        heading={t.restoreConfirmHeading}
        body={confirmingRestore ?? ''}
        confirmLabel={t.restoreConfirmButton}
        tone="primary"
        returnFocusTo={restoreTrigger}
        onCancel={() => {
          setConfirmingRestore(undefined);
        }}
        onConfirm={() => {
          setConfirmingRestore(undefined);
          confirmRestore(true);
        }}
      />
    </main>
  );
}
