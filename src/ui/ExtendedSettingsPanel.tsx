/**
 * The chart's "Extended settings" (#52, #442): house system, zodiac and ayanamsa, which points are shown and
 * which take aspects, the orbs and minor aspects, the wheel colours, the planetary rulers and (as a device
 * preference) the symbols.
 *
 * Shown as a button that summarises what differs from the defaults and opens a right-anchored slide-over drawer
 * (#824, `StagedDialog` with `placement="right"`, 42rem at most, full width on a phone). Three kinds of setting
 * live in it, and the drawer says which is which: the calculation and display settings, the planetary rulers and
 * the custom formula points are edited in a local draft (every one needs a real recompute, so nothing is committed
 * per keystroke) and applied together with "Apply and redraw", or thrown away with Cancel, Escape or a click
 * outside (#806: the rulers and formula points belong to the person, like the other calculation settings); the
 * symbols are device preferences, previewed live (the chart behind the drawer shows them) and put back by Cancel,
 * kept by Apply or Save as my default.
 *
 * The categories are tabs on a wide screen and a labelled select below 40rem (`docs/ui/UI-UX_GUIDELINES.md` §2):
 * Profile and frame, Bodies, Orbs and aspects, Special points, Display and glyphs. Long astrological explanations sit behind
 * a Disclosure, not inline. A starting point (a preset) fills the profile settings of a tradition in one go and
 * shows "Custom" when the draft matches none.
 */
/**
 * @module ExtendedSettingsPanel
 * @purpose Renders the chart's "Extended settings" drawer: five tabbed categories (profile and frame, bodies, orbs and aspects, special points, display and glyphs), the object visibility matrix, the custom formula points, the chosen fixed stars (#803), the planetary rulers and the symbol device preference, with a pinned Apply/Cancel footer.
 * @conventions Calculation/display settings, rulers, formula points and chosen fixed stars are edited in a local draft and only committed via "Apply and redraw" (every change needs a real recompute); the symbols are a device preference previewed live and put back by Cancel. The drawer is `StagedDialog placement="right"`. Deep link (#1667): `?drawer=extended-settings` on the chart route opens it on load and closing removes `drawer` from the URL, via `useDrawerDeepLink`; Preferences never requests it. Tabs use the shared `Tabs` primitive, with a labelled Select below 40rem. Text comes from co-located `ExtendedSettingsPanel.messages.ts` via `useMessages()`.
 * @exports ExtendedSettingsPanel
 */
import { Checkbox } from './primitives/Checkbox.js';
import { NumberField } from './primitives/NumberField.js';
import { StagedDialog } from './primitives/StagedDialog.js';
import { AdvancedGroup } from './primitives/AdvancedGroup.js';
import { Badge } from './primitives/Badge.js';
import { tabPanelProps, Tabs } from './primitives/Tabs.js';
import { Disclosure } from './primitives/Disclosure.js';
import { formatDecimal, todayInputValue } from './format.js';
import { useCallback, useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { ASPECTS, DEFAULT_ORB_CONFIG } from '../astrology/aspects.js';
import { ayanamsaByKey, AYANAMSAS, USER_AYANAMSA_ID } from '../astrology/ayanamsas.js';
import { HOUSE_SYSTEMS } from '../astrology/houses.js';
import {
  CALCULATION_SCHEME_IDS,
  CALCULATION_SCHEMES,
  matchCalculationScheme,
  type CalculationSchemeId,
} from '../astrology/calculation-scheme.js';
import {
  CITED_ORB_PRESET_IDS,
  ORB_PROFILE_IDS,
  ORB_PROFILES,
  citedPresetSettings,
  isCitedOrbPresetId,
  matchCitedOrbPreset,
  matchOrbProfile,
  type OrbProfileId,
} from '../astrology/orb-profiles.js';
import { DEFAULT_FORTUNE_FORMULA } from '../astrology/arabic-parts.js';
import { DEFAULT_RULERSHIP_CHOICE, type RulershipChoice } from '../astrology/rulership.js';
import { isStationWindowK, STATION_WINDOW_DEFAULT_K } from '../astrology/planetary-condition.js';
import { DWARF_OPT_IN_BODIES } from '../astrology/bodies.js';
import { aspectDisplayName, bodyDisplayName } from './astro-names.messages.js';
import {
  applyCalculationProfile,
  withoutOrbRules,
  CALCULATION_PROFILE_IDS,
  CALCULATION_PROFILES,
  matchCalculationProfile,
  type CalculationProfileId,
} from '../chart/calculation-profiles.js';
import {
  canonicalParanEvents,
  DEFAULT_EXTENDED_SETTINGS,
  DEFAULT_FIXED_STAR_PARANS,
  FIXED_STAR_PARAN_ORB_MAX,
  isParanOrb,
  withDwarfBodies,
  withMotionScore,
  withPolarMc,
  withoutFixedStarParans,
  withoutStationWindow,
  type ExtendedSettings,
} from '../chart/extended-settings.js';
import { ANGLE_EVENTS } from '../astrology/fixed-stars.js';
import {
  isInterpreted,
  matchObjectPolicyPreset,
  OBJECT_POLICY_PRESET_IDS,
  PRESET_OBJECT_POLICIES,
  type ObjectKey,
  type ObjectPolicy,
  withInterpreted,
} from '../chart/object-policy.js';
import type { ChosenFixedStar, CustomPointDefinition } from '../domain/person.js';
import { sameChosenStars } from './fixed-star-draft.js';
import { FixedStarPicker } from './FixedStarPicker.js';
import { fixedStarPickerMessages } from './FixedStarPicker.messages.js';
import { loadStarCatalogue, type LoadedStarCatalogue } from './star-catalogue-source.js';
import type { FormulaProblem } from './custom-point-problem.js';
import { useDefaultCalculationProfile } from './default-calculation-profile.js';
import { extendedSettingsPanelMessages } from './ExtendedSettingsPanel.messages.js';
import { changedSettings, sameSettings } from './extended-settings-summary.js';
import { orbRulesDraftFrom, orbRulesFromDraft, withOrbRules, type OrbRulesDraft } from './orb-rules-draft.js';
import { OrbRulesFields } from './OrbRulesFields.js';
import { useExclusiveOpen } from './use-exclusive-open.js';
import { revealHiddenTrigger, useDrawerDeepLink } from './use-drawer-deep-link.js';
import { useLocale } from './locale.js';
import { useMessages } from './messages.js';
import { Button } from './primitives/Button.js';
import { StatusMessage } from './primitives/StatusMessage.js';
import { ChoiceGroup } from './primitives/ChoiceGroup.js';
import { OptionCards } from './primitives/OptionCards.js';
import { Select } from './primitives/Select.js';
import { UserAyanamsaFields } from './UserAyanamsaFields.js';
import { TextField } from './primitives/TextField.js';
import { SortableTable } from './SortableTable.js';
import type { TableColumn } from './table-sort.js';
import { RulershipSetting } from './RulershipSetting.js';
import { SymbolSetting } from './SymbolSetting.js';
import { useAdvancedGroupOpen } from './advanced-groups-setting.js';
import { customisedCount, ORB_SCALE_SEGMENTS, type CountTab } from './settings-groups.js';
import { useGlyphVariants, type GlyphLook } from './glyph-variant-setting.js';
import { useSymbolClass } from './symbol-setting.js';
import { VARIANT_BODIES } from '../chart/glyph-variants.js';
import type { SymbolClass } from '../chart/symbol-class.js';
import { DEFAULT_POLAR_MC } from '../ephemeris/polar-mc.js';
import type { EphemerisProvider } from '../ephemeris/types.js';

const MINOR_ASPECTS = ASPECTS.filter((aspect) => aspect.family === 'minor');
/** The decile, septile and novile (#1184): chosen one by one, never part of the "all minor" set. */
const HIGHER_HARMONIC_ASPECTS = ASPECTS.filter((aspect) => aspect.family === 'higher-harmonic');

const LAHIRI_AYANAMSA_ID = ayanamsaByKey('lahiri')?.id ?? AYANAMSAS[0]?.id ?? 1;

const PLANET_KEYS: readonly ObjectKey[] = [
  'sun',
  'moon',
  'mercury',
  'venus',
  'mars',
  'jupiter',
  'saturn',
  'uranus',
  'neptune',
  'pluto',
];
const ASTEROID_KEYS: readonly ObjectKey[] = ['ceres', 'pallas', 'juno', 'vesta'];
const POINT_KEYS: readonly ObjectKey[] = ['vertex', 'partOfFortune', 'partOfSpirit'];

/** The house systems the first screen offers (#856): Placidus and Whole Sign, plus whichever is selected. */
const FIRST_SCREEN_HOUSE_SYSTEMS: readonly string[] = ['P', 'W'];

const NO_POINTS: readonly CustomPointDefinition[] = [];
const NO_STARS: readonly ChosenFixedStar[] = [];

/** The four drawer categories, in the order a chart is set up (#824). */
/** The one dropdown in the footer (#1544): the Defaults menu. */
const DEFAULTS_KEY = 'defaults';

const CATEGORIES = ['profile', 'bodies', 'orbs', 'special', 'display'] as const;
type Category = (typeof CATEGORIES)[number];

function lilithPointKey(variant: ExtendedSettings['lilithVariant']): ObjectKey {
  return variant === 'true' ? 'osculatingLilith' : variant === 'interpolated' ? 'interpolatedLilith' : 'meanLilith';
}

function nodePointKey(variant: ExtendedSettings['nodeVariant']): ObjectKey {
  return variant === 'true' ? 'trueNode' : 'meanNode';
}

const HOUSE_SYSTEM_CODES = HOUSE_SYSTEMS.map((system) => system.code);
const AYANAMSA_IDS = AYANAMSAS.map((ayanamsa) => ayanamsa.id);

/** Fetches every house-system/ayanamsa display name once, falling back to the machine key while pending. */
function useNameLookup<T extends number | string>(
  ids: readonly T[],
  fetchName: ((id: T) => Promise<string>) | undefined,
): ReadonlyMap<T, string> {
  const [names, setNames] = useState<ReadonlyMap<T, string>>(new Map());

  useEffect(() => {
    if (fetchName === undefined) return undefined;
    const effect = { cancelled: false };
    void Promise.all(ids.map((id) => fetchName(id).then((name): readonly [T, string] => [id, name])))
      .then((entries) => {
        if (!effect.cancelled) setNames(new Map(entries));
      })
      // Names are cosmetic labels; the machine key already shown is a fine fallback on failure.
      .catch(() => undefined);
    return () => {
      effect.cancelled = true;
    };
  }, [ids, fetchName]);

  return names;
}

/** The device preferences the card can change live, as they were when it opened. */
interface DeviceSnapshot {
  readonly symbolClass: SymbolClass;
  readonly look: GlyphLook;
}

/** One row of the visibility matrix (#824). */
interface MatrixRow {
  readonly key: ObjectKey;
  readonly label: string;
  readonly group: MatrixGroup;
}

/** The three groups the visibility matrix's rows sit under (#1544). */
type MatrixGroup = 'planets' | 'asteroids' | 'points';

/** A formula point as the drawer holds it: saved, new, or marked for removal, until Apply commits the list. */
interface FormulaDraftRow {
  readonly key: string;
  readonly id: string;
  readonly name: string;
  readonly formula: string;
  readonly enabled: boolean;
  /** True for a point saved on the person and not yet removed in the draft. */
  readonly saved: boolean;
  /** True for a point the drawer added and Apply has yet to save. */
  readonly added: boolean;
  /** True for a saved point marked for removal in the draft; Apply deletes it. */
  readonly removed: boolean;
}

export function ExtendedSettingsPanel({
  value,
  rulership,
  onRedraw,
  provider,
  customPoints = NO_POINTS,
  onCustomPointsChange,
  checkFormula,
  fixedStars = NO_STARS,
  onFixedStarsChange,
  loadCatalogue = loadStarCatalogue,
  openRequest,
}: {
  readonly value: ExtendedSettings;
  /** The planetary rulers the drawer opens with (#806): the person's own, or the device default when editing that. */
  readonly rulership: RulershipChoice;
  /** Receives the settings and the rulers together. May return a promise (a person's settings are saved asynchronously): a rejection keeps the drawer open and says so. */
  readonly onRedraw: (next: ExtendedSettings, rulers: RulershipChoice) => void | Promise<void>;
  readonly provider: EphemerisProvider;
  /** The person's saved custom formula points (#566, #824). Edited in the drawer's draft and committed by Apply. */
  readonly customPoints?: readonly CustomPointDefinition[] | undefined;
  /** Receives the whole point list on Apply, once it is saved as one atomic register. Omitted: the drawer shows no formula section. */
  readonly onCustomPointsChange?: ((next: readonly CustomPointDefinition[]) => Promise<void>) | undefined;
  /** Checks one formula against the chart's own identifiers (#824); undefined when it is usable. */
  readonly checkFormula?: ((formula: string) => FormulaProblem | undefined) | undefined;
  /** The person's chosen fixed stars (#803). Edited in the drawer's draft and committed by Apply (D-803e). */
  readonly fixedStars?: readonly ChosenFixedStar[] | undefined;
  /** Receives the whole chosen-star list on Apply, saved as one register. Omitted: the drawer shows no star picker. */
  readonly onFixedStarsChange?: ((next: readonly ChosenFixedStar[]) => Promise<void>) | undefined;
  /** Loads the shipped star catalogue for the picker; the same-origin `sefstars.txt` unless a test passes its own. */
  readonly loadCatalogue?: (() => Promise<LoadedStarCatalogue>) | undefined;
  /**
   * A counter another part of the chart screen raises to open the drawer on the Special points tab (#815: the link
   * that replaced the inline formula editor). Each new value opens it once; the value it starts with opens nothing.
   */
  readonly openRequest?: number | undefined;
}): React.JSX.Element {
  const [draft, setDraft] = useState<ExtendedSettings>(value);
  // The practitioner's own orb rules (#590) are typed as strings and only become settings when every entry parses,
  // so a half-typed number never reaches the chart. `draft.orbRules` is not read; `effective` below is the draft.
  const [rulesText, setRulesText] = useState<OrbRulesDraft>(() => orbRulesDraftFrom(value.orbRules));
  // Custom minor aspects (#1544): display-only, so choosing it never writes a setting. A set that matches no preset shows it too.
  const [collapsedGroups, setCollapsedGroups] = useState<ReadonlySet<MatrixGroup>>(new Set());
  const [minorCustomOpen, setMinorCustomOpen] = useState(() => minorSetFor(value.enabledMinorAspects) === 'custom');
  const minorSetShown = minorCustomOpen ? 'custom' : minorSetFor(draft.enabledMinorAspects);
  // The planetary rulers are edited in the draft with everything else and written only on Apply (#806).
  const [rulers, setRulers] = useState<RulershipChoice>(rulership);
  // The formula points are staged in the draft too: a pending add or remove is saved only by Apply (#824, D-824b).
  const [formulaRows, setFormulaRows] = useState<readonly FormulaDraftRow[]>(() => formulaRowsFrom(customPoints));
  const [pointName, setPointName] = useState('');
  const [pointFormula, setPointFormula] = useState('');
  const [pointShown, setPointShown] = useState(true);
  const [pointError, setPointError] = useState<string | undefined>();
  // The chosen fixed stars are staged the same way (#803, D-803e): Apply writes the whole list to the person at once.
  const [starDraft, setStarDraft] = useState<readonly ChosenFixedStar[]>(fixedStars);
  // The device preferences edited in the drawer (symbols) take effect as they are changed, so the chart
  // behind it previews them; what they were when the drawer opened is kept so Cancel can put them back.
  const [atOpen, setAtOpen] = useState<DeviceSnapshot | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<Category>('profile');
  const triggerRef = useRef<HTMLButtonElement>(null);
  const t = useMessages(extendedSettingsPanelMessages);
  const starT = useMessages(fixedStarPickerMessages);
  const [locale] = useLocale();
  const [savedDefault, setDefaultCalculationProfile] = useDefaultCalculationProfile();
  const [symbolClass, setSymbolClass] = useSymbolClass();
  const [look, setVariant, setWeight] = useGlyphVariants();
  const tabsId = useId();

  const houseSystemNames = useNameLookup(
    HOUSE_SYSTEM_CODES,
    useCallback((code: string) => provider.houseSystemName(code), [provider]),
  );
  const ayanamsaNames = useNameLookup(
    AYANAMSA_IDS,
    useCallback((id: number) => provider.ayanamsaName(id), [provider]),
  );

  const patch = (partial: Partial<ExtendedSettings>): void => {
    setDraft((current) => ({ ...current, ...partial }));
  };

  /** Puts a whole settings value (and its orb rules) into the draft, the one way every reset and quick-pick does. */
  const replaceDraft = (next: ExtendedSettings): void => {
    setDraft(next);
    setRulesText(orbRulesDraftFrom(next.orbRules));
    setMinorCustomOpen(false);
  };

  /** One object's whole policy, replaced atomically — never a hybrid of two partial patches racing each other. */
  const setObjectPolicy = (key: ObjectKey, next: Partial<ObjectPolicy>): void => {
    patch({ objectPolicies: { ...draft.objectPolicies, [key]: { ...draft.objectPolicies[key], ...next } } });
  };

  /** Whether the report reads this object (#721). */
  const setInterpreted = (key: ObjectKey, interpreted: boolean): void => {
    patch({
      objectPolicies: { ...draft.objectPolicies, [key]: withInterpreted(draft.objectPolicies[key], interpreted) },
    });
  };

  /** Group-level "All"/"Clear" (#585), matching `TransitFilterPanel.tsx`'s own established pattern for a long checkbox group. */
  const setGroupPolicy = (keys: readonly ObjectKey[], policy: ObjectPolicy): void => {
    const updates: Partial<Record<ObjectKey, ObjectPolicy>> = {};
    // "All" reads every object again; "Clear" only hides and unlinks, leaving what the report reads as it was (#721).
    for (const key of keys)
      updates[key] = withInterpreted(policy, policy.visible ? true : isInterpreted(draft.objectPolicies[key]));
    patch({ objectPolicies: { ...draft.objectPolicies, ...updates } });
  };

  /** Group-level "None" (#1544): hides, unlinks and takes the report off every object in the group; "Clear" leaves Reports alone. */
  const setGroupNone = (keys: readonly ObjectKey[]): void => {
    const updates: Partial<Record<ObjectKey, ObjectPolicy>> = {};
    for (const key of keys) updates[key] = withInterpreted({ visible: false, aspectParticipant: false }, false);
    patch({ objectPolicies: { ...draft.objectPolicies, ...updates } });
  };

  /** Named object-visibility preset (#585) — applies a complete `ObjectPolicies` snapshot, the same atomic-replace pattern `chooseProfile` uses for a calculation profile. */
  const choosePreset = (id: string): void => {
    if (!(OBJECT_POLICY_PRESET_IDS as readonly string[]).includes(id)) return;
    patch({ objectPolicies: PRESET_OBJECT_POLICIES[id as (typeof OBJECT_POLICY_PRESET_IDS)[number]] });
  };

  /** The visibility matrix's rows (#824), in the order the card lists them: planets, minor planets, Chiron, Lilith, the nodes, the points. */
  const matrixRows: readonly MatrixRow[] = [
    ...PLANET_KEYS.map((key) => ({ key, label: bodyDisplayName(key, locale), group: 'planets' as const })),
    ...ASTEROID_KEYS.map((key) => ({ key, label: bodyDisplayName(key, locale), group: 'asteroids' as const })),
    { key: 'chiron' as const, label: t.chiron, group: 'asteroids' as const },
    { key: lilithPointKey(draft.lilithVariant), label: t.lilithObjectName, group: 'points' as const },
    { key: nodePointKey(draft.nodeVariant), label: t.lunarNodesObjectName, group: 'points' as const },
    ...POINT_KEYS.map((key) => ({
      key,
      label: key === 'vertex' ? t.vertex : key === 'partOfFortune' ? t.partOfFortune : t.spirit,
      group: 'points' as const,
    })),
  ];

  /** The matrix's three columns as inline checkboxes, so a whole column can be read or set in one pass (#824). */
  const matrixColumns: readonly TableColumn<MatrixRow>[] = [
    { key: 'object', label: t.matrixObjectColumn, valueOf: (row) => row.label, sortable: false },
    {
      key: 'visible',
      label: t.matrixVisibleColumn,
      align: 'center',
      sortable: false,
      valueOf: (row) => draft.objectPolicies[row.key].visible,
      renderCell: (row) => (
        <Checkbox
          hideLabel
          label={t.objectVisibleLabel(row.label)}
          checked={draft.objectPolicies[row.key].visible}
          onChange={(value) => {
            setObjectPolicy(row.key, { visible: value });
          }}
        />
      ),
    },
    {
      key: 'aspects',
      label: t.matrixAspectsColumn,
      align: 'center',
      sortable: false,
      valueOf: (row) => draft.objectPolicies[row.key].aspectParticipant,
      renderCell: (row) => (
        <Checkbox
          hideLabel
          label={t.objectParticipatesLabel(row.label)}
          checked={draft.objectPolicies[row.key].aspectParticipant}
          onChange={(value) => {
            setObjectPolicy(row.key, { aspectParticipant: value });
          }}
        />
      ),
    },
    {
      key: 'reports',
      label: t.matrixReportsColumn,
      labelHelp: { text: t.matrixReportsHelp },
      align: 'center',
      sortable: false,
      valueOf: (row) => isInterpreted(draft.objectPolicies[row.key]),
      renderCell: (row) => (
        <Checkbox
          hideLabel
          label={t.objectInterpretedLabel(row.label)}
          checked={isInterpreted(draft.objectPolicies[row.key])}
          onChange={(value) => {
            setInterpreted(row.key, value);
          }}
        />
      ),
    },
  ];

  /** Sets one column for every row of the matrix at once (#824); the other two columns stay as they are. */
  const setColumn = (column: 'visible' | 'aspects' | 'reports', on: boolean): void => {
    const updates: Partial<Record<ObjectKey, ObjectPolicy>> = {};
    for (const { key } of matrixRows) {
      const policy = draft.objectPolicies[key];
      updates[key] =
        column === 'visible'
          ? withInterpreted({ ...policy, visible: on }, isInterpreted(policy))
          : column === 'aspects'
            ? withInterpreted({ ...policy, aspectParticipant: on }, isInterpreted(policy))
            : withInterpreted(policy, on);
    }
    patch({ objectPolicies: { ...draft.objectPolicies, ...updates } });
  };
  const everyRow = (read: (policy: ObjectPolicy) => boolean): boolean =>
    matrixRows.every((row) => read(draft.objectPolicies[row.key]));

  const groupLabels: Readonly<Record<MatrixGroup, string>> = {
    planets: t.planetsGroupLabel,
    asteroids: t.asteroidsGroupLabel,
    points: t.pointsGroupLabel,
  };

  /** A group's header row (#1544): a collapse toggle with the group's name, and its All / Clear / None (the long-list convention, `docs/ui/UI-UX_GUIDELINES.md`). */
  const groupHeader = (group: string): React.JSX.Element => {
    const id = group as MatrixGroup;
    const legend = groupLabels[id];
    const keys = matrixRows.filter((row) => row.group === id).map((row) => row.key);
    const collapsed = collapsedGroups.has(id);
    return (
      <div className="settings-card-matrix-actions" role="group" aria-label={legend}>
        <Button
          variant="plain"
          className="settings-card-matrix-group-toggle"
          aria-expanded={!collapsed}
          onClick={() => {
            setCollapsedGroups((current) => {
              const next = new Set(current);
              if (!next.delete(id)) next.add(id);
              return next;
            });
          }}
        >
          <span aria-hidden="true">{collapsed ? '▸ ' : '▾ '}</span>
          {legend}
        </Button>
        <Button
          size="compact"
          shape="capsule"
          onClick={() => {
            setGroupPolicy(keys, { visible: true, aspectParticipant: true });
          }}
        >
          {t.groupAll}
        </Button>
        <Button
          size="compact"
          shape="capsule"
          onClick={() => {
            setGroupPolicy(keys, { visible: false, aspectParticipant: false });
          }}
        >
          {t.groupClear}
        </Button>
        <Button
          size="compact"
          shape="capsule"
          onClick={() => {
            setGroupNone(keys);
          }}
        >
          {t.groupNone}
        </Button>
      </div>
    );
  };

  const setMinorAspect = (key: string, enabled: boolean): void => {
    patch({
      enabledMinorAspects: enabled
        ? [...draft.enabledMinorAspects, key]
        : draft.enabledMinorAspects.filter((enabledKey) => enabledKey !== key),
    });
  };

  const openCard = (): void => {
    replaceDraft(value);
    setRulers(rulership);
    setFormulaRows(formulaRowsFrom(customPoints));
    setStarDraft(fixedStars);
    setPointError(undefined);
    setAtOpen({ symbolClass, look });
    setOpen(true);
  };

  /**
   * Closes the drawer; the browser returns focus to the trigger. Whatever was not applied is dropped — including the
   * device preferences previewed in it (#510), unless `keepDevice` says they were saved.
   */
  const closeCard = (keepDevice = false): void => {
    if (!keepDevice && atOpen !== undefined) {
      setSymbolClass(atOpen.symbolClass);
      setWeight(atOpen.look.weight);
      for (const body of VARIANT_BODIES) setVariant(body, atOpen.look[body]);
    }
    setOpen(false);
    setApplyFailed(false);
    replaceDraft(value);
    setRulers(rulership);
    setFormulaRows(formulaRowsFrom(customPoints));
    setStarDraft(fixedStars);
    setPointError(undefined);
    setAtOpen(undefined);
  };

  // The drawer deep link (#1667): `?drawer=extended-settings` on the chart route opens it on the default tab on load, and closing removes the parameter.
  const deepLink = useDrawerDeepLink('extended-settings');
  const openOnDeepLink = useEffectEvent((): void => {
    revealHiddenTrigger(triggerRef.current);
    openCard();
  });
  useEffect(() => {
    if (deepLink.requested) openOnDeepLink();
  }, [deepLink.requested]);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open && deepLink.requested) deepLink.clear();
    wasOpen.current = open;
  }, [open, deepLink]);

  // An outside request (#815) opens the drawer on the Special points tab, where the formula points now live (#1544). When the trigger is hidden inside the
  // collapsed "Chart actions" panel (40rem and below), that panel is opened first, so the dialog has a box to show in.
  const handledRequest = useRef(openRequest);
  const openOnSpecial = useEffectEvent((): void => {
    revealHiddenTrigger(triggerRef.current);
    openCard();
    setCategory('special');
  });
  useEffect(() => {
    if (openRequest === undefined || openRequest === handledRequest.current) return;
    handledRequest.current = openRequest;
    openOnSpecial();
  }, [openRequest]);

  // A changed value from outside resets the draft while the drawer is closed; leaving the page is StagedDialog's job.
  useEffect(() => {
    if (!open) {
      replaceDraft(value);
      setRulers(rulership);
      setFormulaRows(formulaRowsFrom(customPoints));
      setStarDraft(fixedStars);
    }
  }, [value, rulership, customPoints, fixedStars, open]);

  const parsedRules = orbRulesFromDraft(rulesText);
  const rulesValid = parsedRules !== undefined;
  // What Apply and Save as my default would use: the draft with its typed orb rules turned into real ones.
  const effective = withOrbRules(draft, parsedRules);
  const currentProfile = matchCalculationProfile(effective, rulers);
  const currentObjectPreset = matchObjectPolicyPreset(draft.objectPolicies);
  const currentOrbProfile = effective.orbRules === undefined ? matchOrbProfile(draft.orbScalePercent) : undefined;
  const currentCitedPreset = matchCitedOrbPreset(draft.orbScalePercent, effective.orbRules);
  const currentScheme =
    currentOrbProfile === undefined ? undefined : matchCalculationScheme(draft.boundsScheme, currentOrbProfile);
  // The Advanced groups (#856): open or closed is a device preference; a closed group says how many of its values
  // differ from the active profile's baseline. Nothing here touches the draft, so Apply keeps every hidden value.
  const [profileAdvancedOpen, setProfileAdvancedOpen] = useAdvancedGroupOpen('profile');
  const [specialAdvancedOpen, setSpecialAdvancedOpen] = useAdvancedGroupOpen('special');
  const advancedSummary = (tab: CountTab, extra = 0): string | undefined => {
    const count = customisedCount(tab, effective, extra);
    return count === 0 ? undefined : t.advancedCustomised(String(count));
  };
  const deviceChanged =
    atOpen !== undefined &&
    (symbolClass !== atOpen.symbolClass ||
      look.weight !== atOpen.look.weight ||
      VARIANT_BODIES.some((body) => look[body] !== atOpen.look[body]));
  const formulasChanged = !sameFormulas(formulaRows, customPoints);
  const starsChanged = onFixedStarsChange !== undefined && !sameChosenStars(starDraft, fixedStars);
  const dirty =
    !sameSettings(effective, value) || rulers !== rulership || deviceChanged || formulasChanged || starsChanged;

  const [applyFailed, setApplyFailed] = useState(false);
  const apply = (): void => {
    setApplyFailed(false);
    const finish = (): void => {
      setOpen(false);
      setAtOpen(undefined);
    };
    const outcome = onRedraw(effective, rulers);
    // The formula points are saved with the settings: they are a person's register like the rest.
    const pointsSave =
      formulasChanged && onCustomPointsChange !== undefined
        ? onCustomPointsChange(stagedPoints(formulaRows))
        : undefined;
    // So are the chosen fixed stars (#803): one register, written as one batch.
    const starsSave = starsChanged ? onFixedStarsChange(starDraft) : undefined;
    // A synchronous redraw closes the drawer at once; an asynchronous save closes it only once it is written.
    if (outcome === undefined && pointsSave === undefined && starsSave === undefined) {
      finish();
      return;
    }
    void Promise.all([outcome, pointsSave, starsSave]).then(finish, () => {
      setApplyFailed(true);
    });
  };

  /** "Save as my default" (#510): remembers the draft and rulers as this device's default for new people (#806) — never redraws the chart currently open and writes nothing on the person, which stay Apply's job alone. */
  const saveAsDefault = (): void => {
    // One batch: the profile and the rulers are written in one durable commit (#1066).
    setDefaultCalculationProfile(effective, rulers);
    closeCard(true);
  };

  /** Both resets name their target (#510): the draft and the rulers go back to that one profile, not to a mix. */
  const resetTo = (settings: ExtendedSettings, targetRulership: RulershipChoice): void => {
    replaceDraft(settings);
    setRulers(targetRulership);
  };

  const chooseProfile = (id: string): void => {
    if (!(CALCULATION_PROFILE_IDS as readonly string[]).includes(id)) return;
    const profileId = id as CalculationProfileId;
    replaceDraft(applyCalculationProfile(effective, profileId));
    setRulers(CALCULATION_PROFILES[profileId].rulership);
  };

  /** Named orb-scale quick-pick (#543) — only ever touches `orbScalePercent`, never any other field, unlike `chooseProfile`. */
  const chooseOrbProfile = (id: string): void => {
    if (isCitedOrbPresetId(id)) {
      // A cited preset is its moieties at scale 0 and replaces any rules of the card's own (#590).
      const preset = citedPresetSettings(id);
      replaceDraft(
        withOrbRules(
          { ...effective, orbScalePercent: preset.scalePercent },
          { aspectOrbs: {}, bodyOrbs: preset.bodyOrbs },
        ),
      );
      return;
    }
    if (!(ORB_PROFILE_IDS as readonly string[]).includes(id)) return;
    const profileId = id as OrbProfileId;
    replaceDraft({ ...withoutOrbRules(effective), orbScalePercent: ORB_PROFILES[profileId].config.scalePercent });
  };

  /** Named traditional scheme quick-pick (#549) — sets bounds table and orb scale together, the one coherent unit a scheme bundle actually is. */
  const chooseScheme = (id: string): void => {
    if (!(CALCULATION_SCHEME_IDS as readonly string[]).includes(id)) return;
    const schemeId = id as CalculationSchemeId;
    const scheme = CALCULATION_SCHEMES[schemeId];
    replaceDraft({
      ...withoutOrbRules(effective),
      boundsScheme: scheme.boundsScheme,
      orbScalePercent: ORB_PROFILES[scheme.orbProfileId].config.scalePercent,
    });
  };

  /** Stages a new formula point in the draft (#824, D-824b); nothing is saved until Apply. */
  const addFormulaPoint = (): void => {
    const name = pointName.trim();
    const formula = pointFormula.trim();
    if (name === '' || formula === '') return;
    if (formulaRows.some((row) => !row.removed && row.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      setPointError(t.formulaDuplicateName);
      return;
    }
    const problem = checkFormula?.(formula);
    if (problem !== undefined) {
      setPointError(
        problem.kind === 'redundant' ? t.formulaRedundant(problem.name) : t.formulaInvalid(problem.message),
      );
      return;
    }
    setFormulaRows((rows) => [
      ...rows,
      {
        key: `new-${String(rows.length)}-${name}`,
        id: `new-${String(rows.length)}-${name}`,
        name,
        formula,
        enabled: pointShown,
        saved: false,
        added: true,
        removed: false,
      },
    ]);
    setPointName('');
    setPointFormula('');
    setPointShown(true);
    setPointError(undefined);
  };

  /** Marks a point for removal in the draft (#824): a saved point is removed on Apply, a new one is dropped at once. */
  const removeFormulaPoint = (key: string): void => {
    setFormulaRows((rows) =>
      rows.flatMap((row) => {
        if (row.key !== key) return [row];
        return row.added ? [] : [{ ...row, removed: true }];
      }),
    );
  };

  /** Puts a marked-for-removal saved point back into the draft. */
  const keepFormulaPoint = (key: string): void => {
    setFormulaRows((rows) => rows.map((row) => (row.key === key ? { ...row, removed: false } : row)));
  };

  const setFormulaMode = (key: string, shown: boolean): void => {
    setFormulaRows((rows) => rows.map((row) => (row.key === key ? { ...row, enabled: shown } : row)));
  };

  const ayanamsaId = draft.zodiac.kind === 'sidereal' ? draft.zodiac.ayanamsa : undefined;

  // Choosing User-defined (#1407) starts from the current ayanamsa's mean value today, so the chart does not move
  // until the reader changes the date or the degrees.
  const chooseUserAyanamsa = async (fromMode: number): Promise<void> => {
    const referenceDate = todayInputValue();
    const [year, month, day] = referenceDate.split('-').map(Number);
    if (year === undefined || month === undefined || day === undefined) return;
    const jd = await provider.julianDay(year, month, day, 0);
    const degrees = await provider.ayanamsa(jd, fromMode, { mean: true });
    patch({ zodiac: { kind: 'sidereal', ayanamsa: USER_AYANAMSA_ID, user: { referenceDate, degrees } } });
  };

  // What the trigger says: how many settings differ from the defaults, never which ones (the drawer names them).
  const changeCount = changedSettings(value).length;
  const triggerLabel = changeCount === 0 ? t.heading : `${t.heading}: ${t.triggerChanged(String(changeCount))}`;

  // The orbs now in force, so the slider's percentage is not the only thing said about them.
  const factor = 1 + draft.orbScalePercent / 100;
  const orb = (degrees: number): string => formatDecimal(degrees * factor, 1, locale);

  const categoryLabels: Record<Category, string> = {
    profile: t.tabProfile,
    bodies: t.tabBodies,
    orbs: t.tabOrbs,
    special: t.tabSpecial,
    display: t.tabDisplay,
  };
  const categoryTabs = CATEGORIES.map((key) => ({ key, label: categoryLabels[key] }));

  const defaults = useExclusiveOpen<typeof DEFAULTS_KEY>('extended-settings-defaults');
  const defaultsOpen = defaults.open === DEFAULTS_KEY;
  const defaultsMenuId = useId();

  /** The footer's three controls (#1544): a Defaults menu (Save as my default, Reset to my default) on the left, Cancel and Apply on the right. */
  const footer = (
    <>
      <div className="settings-card-footer-group">
        <div
          ref={defaults.groupRef(DEFAULTS_KEY)}
          className="settings-card-defaults"
          onBlur={(event) => {
            defaults.onGroupBlur(DEFAULTS_KEY, event);
          }}
          onKeyDown={(event) => {
            // Escape closes the menu only, not the drawer around it.
            if (event.key === 'Escape' && defaultsOpen) event.preventDefault();
          }}
        >
          <Button
            ref={defaults.buttonRef(DEFAULTS_KEY)}
            shape="capsule"
            aria-haspopup="true"
            aria-expanded={defaultsOpen}
            aria-controls={defaultsOpen ? defaultsMenuId : undefined}
            onClick={() => {
              defaults.toggle(DEFAULTS_KEY);
            }}
          >
            {t.defaultsMenuButton}
            <span aria-hidden="true"> ▾</span>
          </Button>
          {defaultsOpen && (
            <div
              id={defaultsMenuId}
              className="settings-card-defaults-menu"
              role="group"
              aria-label={t.defaultsMenuButton}
            >
              <Button
                variant="plain"
                className="settings-card-defaults-item"
                disabled={!dirty || !rulesValid}
                aria-label={dirty ? t.saveAsDefaultButton : `${t.saveAsDefaultButton} — ${t.nothingChanged}`}
                title={t.saveAsDefaultHint}
                onClick={() => {
                  defaults.close();
                  saveAsDefault();
                }}
              >
                {t.saveAsDefaultButton}
              </Button>
              {savedDefault !== undefined ? (
                <Button
                  variant="plain"
                  className="settings-card-defaults-item"
                  onClick={() => {
                    defaults.close();
                    resetTo(savedDefault.settings, savedDefault.rulership);
                  }}
                >
                  {t.resetToMyDefaultButton}
                </Button>
              ) : (
                <Button
                  variant="plain"
                  className="settings-card-defaults-item"
                  title={t.resetNoDefaultHint}
                  onClick={() => {
                    defaults.close();
                    resetTo(DEFAULT_EXTENDED_SETTINGS, DEFAULT_RULERSHIP_CHOICE);
                  }}
                >
                  {t.resetToMyDefaultButton}
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="settings-card-footer-group">
        <Button
          shape="capsule"
          className="primitive-button-form-action"
          onClick={() => {
            closeCard();
          }}
        >
          {t.cancelButton}
        </Button>
        <Button
          shape="capsule"
          className="primitive-button-form-action"
          variant="primary"

          disabled={!dirty || !rulesValid}
          aria-label={dirty ? t.applyButton : `${t.applyButton} — ${t.nothingChanged}`}
          onClick={apply}
        >
          {t.applyButton}
        </Button>
      </div>
    </>
  );

  return (
    <div className="extended-settings">
      <Button
        variant="plain"
        ref={triggerRef}
        className="extended-settings-trigger"
        aria-haspopup="dialog"
        aria-label={triggerLabel}
        title={triggerLabel}
        onClick={openCard}
      >
        <span className="extended-settings-trigger-name">{t.heading}</span>
        {changeCount > 0 && (
          <span className="extended-settings-trigger-count">{t.triggerChanged(String(changeCount))}</span>
        )}
      </Button>

      <StagedDialog
        open={open}
        heading={t.heading}
        closeLabel={t.closeLabel}
        placement="right"
        phoneSheet
        dialogClassName="settings-card drawer-fit"
        onDiscard={() => {
          closeCard();
        }}
        returnFocusTo={triggerRef}
        footer={footer}
        subheader={
          <div className="settings-drawer-tabs">
            <div className="settings-drawer-tabs-wide">
              <Tabs
                idBase={tabsId}
                label={t.drawerTabsLabel}
                items={categoryTabs}
                active={category}
                onSelect={setCategory}
              />
            </div>
            <div className="settings-drawer-tabs-narrow">
              <Select
                label={t.categoryLabel}
                value={category}
                options={categoryTabs.map((tab) => ({ value: tab.key, label: tab.label }))}
                onChange={(value) => {
                  if (isCategory(value)) setCategory(value);
                }}
              />
            </div>
          </div>
        }
      >
        {applyFailed && <StatusMessage kind="error">{t.applyFailed}</StatusMessage>}
        <p className="hint">{t.scopeNote}</p>
        <p className="hint">{t.appliesOnApply}</p>

        <div className="settings-drawer-panel">
          <div {...tabPanelProps(tabsId, 'profile')} hidden={category !== 'profile'}>
            <>
              <fieldset className="field-group settings-card-group">
                <legend>{t.presetLabel}</legend>
                <OptionCards
                  label={t.presetLabel}
                  value={currentProfile ?? 'custom'}
                  options={[
                    ...(currentProfile === undefined
                      ? [{ value: 'custom', title: t.presetOptions.custom, consequence: t.presetNotes.custom }]
                      : []),
                    ...CALCULATION_PROFILE_IDS.map((id) => ({
                      value: id,
                      title: t.presetOptions[id],
                      consequence: t.presetNotes[id],
                    })),
                  ]}
                  onChange={chooseProfile}
                />
                {currentProfile !== undefined && CALCULATION_PROFILES[currentProfile].rulership !== rulership && (
                  <p className="hint">
                    {t.presetRulership(t.rulershipNames[CALCULATION_PROFILES[currentProfile].rulership])}
                  </p>
                )}
              </fieldset>

              <fieldset className="field-group settings-card-group">
                <legend>{t.zodiacHousesLegend}</legend>
                <p className="hint">{t.zodiacFrameSubtitle}</p>

                {/* Zodiac */}
                <div className="settings-card-block">
                  <ChoiceGroup
                    label={t.zodiacLegend}
                    segmented
                    showLabel
                    value={draft.zodiac.kind}
                    options={[
                      { value: 'tropical', label: t.tropical },
                      { value: 'sidereal', label: t.sidereal },
                    ]}
                    onChange={(value) => {
                      patch({
                        zodiac:
                          value === 'sidereal'
                            ? { kind: 'sidereal', ayanamsa: LAHIRI_AYANAMSA_ID }
                            : { kind: 'tropical' },
                      });
                    }}
                  />
                  <Disclosure title={t.aboutZodiac} showLabel={t.showDetails} hideLabel={t.hideDetails}>
                    <p className="settings-card-note">
                      {draft.zodiac.kind === 'tropical' ? t.tropicalDescription : t.siderealDescription}
                    </p>
                  </Disclosure>
                </div>

                {draft.zodiac.kind === 'sidereal' && (
                  <div className="settings-card-indent settings-card-block">
                    <Select
                      label={t.ayanamsaLabel}
                      value={String(ayanamsaId)}
                      options={[
                        ...AYANAMSAS.map((ayanamsa) => ({
                          value: String(ayanamsa.id),
                          label: ayanamsaNames.get(ayanamsa.id) ?? ayanamsa.key,
                        })),
                        { value: String(USER_AYANAMSA_ID), label: t.userAyanamsaOption },
                      ]}
                      onChange={(value) => {
                        const mode = Number(value);
                        if (mode !== USER_AYANAMSA_ID) {
                          patch({ zodiac: { kind: 'sidereal', ayanamsa: mode } });
                        } else if (ayanamsaId !== undefined && ayanamsaId !== USER_AYANAMSA_ID) {
                          void chooseUserAyanamsa(ayanamsaId);
                        }
                      }}
                    />
                    {draft.zodiac.kind === 'sidereal' && draft.zodiac.user !== undefined && (
                      <UserAyanamsaFields
                        value={draft.zodiac.user}
                        onChange={(user) => {
                          patch({ zodiac: { kind: 'sidereal', ayanamsa: USER_AYANAMSA_ID, user } });
                        }}
                      />
                    )}
                  </div>
                )}

                {/* House System */}
                <div className="settings-card-block">
                  <Select
                    label={t.houseSystemLegend}
                    value={draft.houseSystem}
                    options={HOUSE_SYSTEMS.filter(
                      (system) => FIRST_SCREEN_HOUSE_SYSTEMS.includes(system.code) || system.code === draft.houseSystem,
                    ).map((system) => ({
                      value: system.code,
                      label: houseSystemNames.get(system.code) ?? system.key,
                    }))}
                    onChange={(value) => {
                      patch({ houseSystem: value });
                    }}
                  />
                  <Disclosure title={t.aboutHouseSystem} showLabel={t.showDetails} hideLabel={t.hideDetails}>
                    <p className="settings-card-note">{t.houseSystemDescription(draft.houseSystem)}</p>
                  </Disclosure>
                </div>
              </fieldset>

              <fieldset className="field-group settings-card-group">
                <legend>{t.rulersLegend}</legend>
                <p className="hint">{t.rulersSubtitle}</p>
                <RulershipSetting value={rulers} onChange={setRulers} showExplanation={false} />
                <p className="settings-card-note">
                  {/* Display reactive description based on rulers choice */}
                  {rulers === 'modern' && t.modernRulersDescription}
                  {rulers === 'traditional' && t.traditionalRulersDescription}
                  {rulers === 'both' && t.coRulersDescription}
                </p>
              </fieldset>

              <AdvancedGroup
                title={t.advancedTitle.profile}
                summary={advancedSummary('profile')}
                showLabel={t.showDetails}
                hideLabel={t.hideDetails}
                open={profileAdvancedOpen}
                onOpenChange={setProfileAdvancedOpen}
              >
                <fieldset className="field-group settings-card-group">
                  <legend>{t.allHouseSystemsLegend}</legend>
                  <Select
                    label={t.allHouseSystemsLabel}
                    value={draft.houseSystem}
                    options={HOUSE_SYSTEMS.map((system) => ({
                      value: system.code,
                      label: houseSystemNames.get(system.code) ?? system.key,
                    }))}
                    onChange={(value) => {
                      patch({ houseSystem: value });
                    }}
                  />
                </fieldset>

                <fieldset className="field-group settings-card-group">
                  <legend>{t.polarMcLegend}</legend>
                  <p className="hint">{t.polarMcHint}</p>
                  <ChoiceGroup
                    label={t.polarMcLabel}
                    value={draft.polarMc ?? DEFAULT_POLAR_MC}
                    options={[
                      { value: 'towardsEquator', label: t.polarMcTowardsEquator },
                      { value: 'aboveHorizon', label: t.polarMcAboveHorizon },
                    ]}
                    onChange={(value) => {
                      if (value === 'towardsEquator' || value === 'aboveHorizon')
                        setDraft((current) => withPolarMc(current, value));
                    }}
                  />
                </fieldset>

                <fieldset className="field-group settings-card-group">
                  <legend>{t.schemeLegend}</legend>
                  <p className="hint">{t.schemeHint}</p>
                  <OptionCards
                    label={t.schemeLabel}
                    value={currentScheme ?? 'custom'}
                    options={[
                      ...(currentScheme === undefined
                        ? [{ value: 'custom', title: t.schemeOptions.custom, consequence: t.schemeNotes.custom }]
                        : []),
                      ...CALCULATION_SCHEME_IDS.map((id) => ({
                        value: id,
                        title: CALCULATION_SCHEMES[id].name,
                        consequence: CALCULATION_SCHEMES[id].description,
                      })),
                    ]}
                    onChange={chooseScheme}
                  />
                </fieldset>
              </AdvancedGroup>
            </>
          </div>

          <div {...tabPanelProps(tabsId, 'bodies')} hidden={category !== 'bodies'}>
            <>
              <fieldset className="field-group settings-card-group">
                <legend>{t.matrixLegend}</legend>
                <div className="settings-card-block">
                  <OptionCards
                    label={t.objectPresetLabel}
                    value={currentObjectPreset ?? 'custom'}
                    options={[
                      ...(currentObjectPreset === undefined
                        ? [
                            {
                              value: 'custom',
                              title: t.objectPresetOptions.custom,
                              consequence: t.objectPresetNotes.custom,
                            },
                          ]
                        : []),
                      ...OBJECT_POLICY_PRESET_IDS.map((id) => ({
                        value: id,
                        title: t.objectPresetOptions[id],
                        consequence: t.objectPresetNotes[id],
                      })),
                    ]}
                    onChange={choosePreset}
                  />
                </div>
                <StatusMessage kind="success">
                  {t.objectVisibleCount(
                    String(Object.values(draft.objectPolicies).filter((policy) => policy.visible).length),
                    String(Object.keys(draft.objectPolicies).length),
                  )}
                </StatusMessage>
                <div className="settings-card-matrix-bulk" role="group" aria-label={t.matrixBulkLabel}>
                  <Checkbox
                    label={t.matrixAllVisible}
                    checked={everyRow((policy) => policy.visible)}
                    onChange={(on) => {
                      setColumn('visible', on);
                    }}
                  />
                  <Checkbox
                    label={t.matrixAllAspects}
                    checked={everyRow((policy) => policy.aspectParticipant)}
                    onChange={(on) => {
                      setColumn('aspects', on);
                    }}
                  />
                  <Checkbox
                    label={t.matrixAllReports}
                    checked={everyRow(isInterpreted)}
                    onChange={(on) => {
                      setColumn('reports', on);
                    }}
                  />
                </div>
                <SortableTable
                  caption={t.matrixLegend}
                  columns={matrixColumns}
                  rows={matrixRows}
                  getRowKey={(row) => row.key}
                  rowGroups={{ of: (row) => row.group, header: groupHeader, collapsed: collapsedGroups }}
                />
                <Disclosure title={t.aboutPoints} showLabel={t.showDetails} hideLabel={t.hideDetails}>
                  <p className="hint">{t.vertexHelp}</p>
                  <p className="hint">{t.spiritHelp}</p>
                  <p className="hint">{t.aspectsToHint}</p>
                </Disclosure>
              </fieldset>

              <fieldset className="field-group settings-card-group">
                <legend>{t.dwarfBodiesLegend}</legend>
                <p className="hint">{t.dwarfBodiesHint}</p>
                {DWARF_OPT_IN_BODIES.map((body) => (
                  <Checkbox
                    key={body.key}
                    label={bodyDisplayName(body.key, locale)}
                    checked={draft.dwarfBodies?.includes(body.key) === true}
                    onChange={(on) => {
                      setDraft((current) =>
                        withDwarfBodies(
                          current,
                          on
                            ? [...(current.dwarfBodies ?? []), body.key]
                            : (current.dwarfBodies ?? []).filter((key) => key !== body.key),
                        ),
                      );
                    }}
                  />
                ))}
              </fieldset>
            </>
          </div>

          <div {...tabPanelProps(tabsId, 'orbs')} hidden={category !== 'orbs'}>
            <>
              <fieldset className="field-group settings-card-group">
                <legend>{t.aspectsLegend}</legend>
                {advancedSummary('orbs') !== undefined && (
                  <p className="hint settings-card-customised">{advancedSummary('orbs')}</p>
                )}
                <div className="settings-card-block">
                  <label>
                    {t.scaleLabel}
                    {draft.orbScalePercent > 0 ? '+' : ''}
                    {draft.orbScalePercent}%
                    <input
                      type="range"
                      aria-label={t.orbScaleAriaLabel}
                      min={-90}
                      max={90}
                      step={10}
                      value={draft.orbScalePercent}
                      onChange={(event) => {
                        patch({ orbScalePercent: Number(event.target.value) });
                      }}
                    />
                  </label>
                  <div className="settings-card-orb-chips" role="group" aria-label={t.orbScaleSegmentLabel}>
                    {ORB_SCALE_SEGMENTS.map((segment) => (
                      <Button
                        key={segment.value}
                        variant="quiet"
                        size="compact"
                        shape="capsule"
                        aria-pressed={draft.orbScalePercent === segment.percent}
                        onClick={() => {
                          replaceDraft({ ...withoutOrbRules(effective), orbScalePercent: segment.percent });
                        }}
                      >
                        {t.orbScaleChips[segment.value]}
                      </Button>
                    ))}
                  </div>
                </div>
                <div className="settings-card-block">
                  <OptionCards
                    label={t.orbProfileLabel}
                    value={currentCitedPreset ?? currentOrbProfile ?? 'custom'}
                    options={[
                      ...(currentOrbProfile === undefined && currentCitedPreset === undefined
                        ? [
                            {
                              value: 'custom',
                              title: t.orbProfileOptions.custom,
                              consequence: t.orbProfileNotes.custom,
                            },
                          ]
                        : []),
                      ...ORB_PROFILE_IDS.map((id) => ({
                        value: id,
                        title: t.orbProfileOptions[id],
                        consequence: t.orbProfileNotes[id],
                      })),
                      ...CITED_ORB_PRESET_IDS.map((id) => ({
                        value: id,
                        title: t.citedOrbPresetOptions[id],
                        consequence: t.citedOrbPresetSummaries[id],
                      })),
                    ]}
                    onChange={chooseOrbProfile}
                  />
                  {CITED_ORB_PRESET_IDS.map((id) => (
                    <Disclosure
                      key={id}
                      title={t.citedOrbPresetOptions[id]}
                      showLabel={t.showDetails}
                      hideLabel={t.hideDetails}
                    >
                      <p className="settings-card-note">{t.citedOrbPresetNotes[id]}</p>
                    </Disclosure>
                  ))}
                </div>
                {effective.orbRules === undefined && (
                  <p className="hint" aria-live="polite">
                    {t.orbPreview(
                      orb(DEFAULT_ORB_CONFIG.majorOrb.base),
                      orb(DEFAULT_ORB_CONFIG.majorOrb.base + DEFAULT_ORB_CONFIG.majorOrb.luminaryBonus),
                      orb(DEFAULT_ORB_CONFIG.sextileOrb.base),
                      orb(DEFAULT_ORB_CONFIG.sextileOrb.base + DEFAULT_ORB_CONFIG.sextileOrb.luminaryBonus),
                      orb(DEFAULT_ORB_CONFIG.minorOrb),
                    )}
                  </p>
                )}
                <OrbRulesFields draft={rulesText} onChange={setRulesText} />
                {!rulesValid && <StatusMessage kind="error">{t.orbRulesInvalid}</StatusMessage>}
                <div className="settings-card-block">
                  <p>{t.minorAspectsLegend}</p>
                  <div className="settings-card-minor-set">
                    <ChoiceGroup
                      label={t.minorSetLabel}
                      segmented
                      value={minorSetShown}
                      options={[
                        { value: 'off', label: t.minorSetOptions.off },
                        { value: 'quintiles', label: t.minorSetOptions.quintiles },
                        { value: 'all', label: t.minorSetOptions.all },
                        { value: 'custom', label: t.minorSetOptions.custom },
                      ]}
                      onChange={(value) => {
                        // Custom only opens the checklist; it writes no setting until an item is ticked.
                        setMinorCustomOpen(value === 'custom');
                        if (value === 'off') patch({ enabledMinorAspects: [] });
                        else if (value === 'quintiles') patch({ enabledMinorAspects: MINOR_SET_QUINTILES });
                        else if (value === 'all') patch({ enabledMinorAspects: MINOR_ASPECTS.map((a) => a.key) });
                      }}
                    />
                  </div>
                  {minorSetShown === 'custom' && (
                    <fieldset className="field-group settings-card-minor-checklist">
                      <legend>{t.minorChooseEach}</legend>
                      {[...MINOR_ASPECTS, ...HIGHER_HARMONIC_ASPECTS].map((aspect) => (
                        <Checkbox
                          key={aspect.key}
                          label={`${aspectAngleLabel(aspect.angle)} ${aspectDisplayName(aspect.key, locale)}`}
                          checked={draft.enabledMinorAspects.includes(aspect.key)}
                          onChange={(value) => {
                            setMinorAspect(aspect.key, value);
                          }}
                        />
                      ))}
                    </fieldset>
                  )}
                </div>
              </fieldset>
            </>
          </div>

          <div {...tabPanelProps(tabsId, 'special')} hidden={category !== 'special'}>
            <>
              <fieldset className="field-group settings-card-group">
                <legend>{t.bodiesLegend}</legend>
                <Checkbox
                  label={t.midpoints}
                  checked={draft.midpointsVisible}
                  onChange={(value) => {
                    patch({ midpointsVisible: value });
                  }}
                />
              </fieldset>

              <AdvancedGroup
                title={t.advancedTitle.special}
                summary={advancedSummary('special')}
                showLabel={t.showDetails}
                hideLabel={t.hideDetails}
                open={specialAdvancedOpen}
                onOpenChange={setSpecialAdvancedOpen}
              >
                <fieldset className="field-group settings-card-group">
                  <legend>{t.specialVariantsLegend}</legend>
                  <div className="settings-card-indent">
                    <div className="settings-card-choice-line">
                      <span>{t.lilithLabel}</span>
                      <ChoiceGroup
                        label={t.lilithModelAriaLabel}
                        segmented
                        value={draft.lilithVariant}
                        options={[
                          { value: 'mean', label: t.mean },
                          { value: 'true', label: t.true },
                          { value: 'interpolated', label: t.interpolated },
                        ]}
                        onChange={(value) => {
                          if (value === 'mean' || value === 'true' || value === 'interpolated')
                            patch({ lilithVariant: value });
                        }}
                      />
                    </div>
                    <Disclosure title={t.aboutSpecial} showLabel={t.showDetails} hideLabel={t.hideDetails}>
                      <p className="hint">{t.lilithHelp}</p>
                      <p className="hint">{t.chironHelp}</p>
                      <p className="hint">{t.nodeHelp}</p>
                    </Disclosure>
                  </div>
                  <div className="settings-card-indent">
                    <div className="settings-card-choice-line">
                      <span>{t.lunarNodesLabel}</span>
                      <ChoiceGroup
                        label={t.lunarNodeModelAriaLabel}
                        segmented
                        value={draft.nodeVariant}
                        options={[
                          { value: 'mean', label: t.mean },
                          { value: 'true', label: t.true },
                        ]}
                        onChange={(value) => {
                          if (value === 'mean' || value === 'true') patch({ nodeVariant: value });
                        }}
                      />
                    </div>
                  </div>
                  <div className="settings-card-indent">
                    <div className="settings-card-choice-line">
                      <ChoiceGroup
                        label={t.fortuneFormulaLabel}
                        showLabel
                        value={draft.fortuneFormula ?? DEFAULT_FORTUNE_FORMULA}
                        options={[
                          { value: 'sect-reversed', label: t.fortuneSectReversed },
                          { value: 'same-day-and-night', label: t.fortuneSameDayAndNight },
                        ]}
                        onChange={(value) => {
                          if (value === 'sect-reversed' || value === 'same-day-and-night') {
                            patch({ fortuneFormula: value });
                          }
                        }}
                      />
                    </div>
                  </div>
                  <div className="settings-card-indent">
                    <Checkbox
                      label={t.antiscia}
                      checked={draft.antisciaVisible}
                      onChange={(value) => {
                        patch({ antisciaVisible: value });
                      }}
                    />
                    <div className="settings-card-indent">
                      <NumberField
                        label={t.antisciaMaxOrbLabel}
                        value={String(draft.antisciaMaxOrb)}
                        min={0}
                        max={10}
                        step={0.5}
                        decreaseLabel={t.antisciaMaxOrbDecreaseLabel}
                        increaseLabel={t.antisciaMaxOrbIncreaseLabel}
                        onChange={(value) => {
                          const parsed = Number(value);
                          if (value !== '' && Number.isFinite(parsed) && parsed >= 0) patch({ antisciaMaxOrb: parsed });
                        }}
                      />
                    </div>
                    <p className="hint settings-card-indent">{t.antisciaHint}</p>
                  </div>
                  <div className="settings-card-indent">
                    <Checkbox
                      label={t.declination}
                      checked={draft.declinationVisible}
                      onChange={(value) => {
                        patch({ declinationVisible: value });
                      }}
                    />
                    <div className="settings-card-indent">
                      <NumberField
                        label={t.declinationMaxOrbLabel}
                        value={String(draft.declinationMaxOrb)}
                        min={0}
                        max={10}
                        step={0.5}
                        decreaseLabel={t.declinationMaxOrbDecreaseLabel}
                        increaseLabel={t.declinationMaxOrbIncreaseLabel}
                        onChange={(value) => {
                          const parsed = Number(value);
                          if (value !== '' && Number.isFinite(parsed) && parsed >= 0)
                            patch({ declinationMaxOrb: parsed });
                        }}
                      />
                    </div>
                    <p className="hint settings-card-indent">{t.declinationHint}</p>
                  </div>
                  <div className="settings-card-indent">
                    <Checkbox
                      label={t.dial90}
                      checked={draft.dial90Visible}
                      onChange={(value) => {
                        patch({ dial90Visible: value });
                      }}
                    />
                    <div className="settings-card-indent">
                      <NumberField
                        label={t.midpointTreeOrbLabel}
                        value={String(draft.midpointTreeOrb)}
                        min={0}
                        max={10}
                        step={0.25}
                        decreaseLabel={t.midpointTreeOrbDecreaseLabel}
                        increaseLabel={t.midpointTreeOrbIncreaseLabel}
                        onChange={(value) => {
                          const parsed = Number(value);
                          if (value !== '' && Number.isFinite(parsed) && parsed >= 0)
                            patch({ midpointTreeOrb: parsed });
                        }}
                      />
                    </div>
                    <p className="hint settings-card-indent">{t.dial90Hint}</p>
                  </div>
                </fieldset>

                <fieldset className="field-group settings-card-group">
                  <legend>{t.paransLegend}</legend>
                  <Checkbox
                    label={t.paransLabel}
                    checked={draft.fixedStarParans !== undefined}
                    onChange={(value) => {
                      setDraft((current) =>
                        value
                          ? { ...current, fixedStarParans: DEFAULT_FIXED_STAR_PARANS }
                          : withoutFixedStarParans(current),
                      );
                    }}
                  />
                  <p className="hint settings-card-indent">{t.paransHint}</p>
                  {draft.fixedStarParans !== undefined && (
                    <div className="settings-card-indent">
                      <NumberField
                        label={t.paranOrbLabel}
                        value={String(draft.fixedStarParans.orb)}
                        min={0}
                        max={FIXED_STAR_PARAN_ORB_MAX}
                        step={0.5}
                        decreaseLabel={t.paranOrbDecreaseLabel}
                        increaseLabel={t.paranOrbIncreaseLabel}
                        onChange={(value) => {
                          const parsed = Number(value);
                          const current = draft.fixedStarParans;
                          // Rounded to four places so a stepper's float arithmetic never leaves a stray tail in the draft.
                          if (current !== undefined && value !== '' && isParanOrb(parsed)) {
                            patch({ fixedStarParans: { ...current, orb: Math.round(parsed * 10000) / 10000 } });
                          }
                        }}
                      />
                      <p className="hint">{t.paranOrbHint}</p>
                      <fieldset className="field-group">
                        <legend>{t.paranEventsLegend}</legend>
                        {ANGLE_EVENTS.map((event) => (
                          <Checkbox
                            key={event}
                            label={t.paranEvents[event]}
                            checked={draft.fixedStarParans?.events.includes(event) === true}
                            onChange={(checked) => {
                              const current = draft.fixedStarParans;
                              if (current === undefined) return;
                              const next = checked
                                ? canonicalParanEvents([...current.events, event])
                                : current.events.filter((candidate) => candidate !== event);
                              patch({ fixedStarParans: { ...current, events: next } });
                            }}
                          />
                        ))}
                      </fieldset>
                    </div>
                  )}
                </fieldset>

                <fieldset className="field-group settings-card-group">
                  <legend>{t.motionLegend}</legend>
                  <Disclosure title={t.aboutMotion} showLabel={t.showDetails} hideLabel={t.hideDetails}>
                    <p className="hint">{t.motionHint}</p>
                    <p className="hint">{t.stationWindowHint}</p>
                    <p className="hint">{t.motionScoreHint}</p>
                  </Disclosure>
                  <Checkbox
                    label={t.stationWindowLabel}
                    checked={draft.stationWindow !== undefined}
                    onChange={(value) => {
                      setDraft((current) =>
                        value
                          ? { ...current, stationWindow: { k: current.stationWindow?.k ?? STATION_WINDOW_DEFAULT_K } }
                          : withoutStationWindow(current),
                      );
                    }}
                  />
                  {draft.stationWindow !== undefined && (
                    <div className="settings-card-indent">
                      <NumberField
                        label={t.stationWindowKLabel}
                        value={String(draft.stationWindow.k)}
                        min={0.01}
                        max={1}
                        step={0.01}
                        decreaseLabel={t.stationWindowKDecreaseLabel}
                        increaseLabel={t.stationWindowKIncreaseLabel}
                        onChange={(value) => {
                          const parsed = Number(value);
                          // Rounded to four places so a stepper's float arithmetic (0.05 + 0.01) never leaves a stray tail in the draft.
                          if (value !== '' && isStationWindowK(parsed)) {
                            patch({ stationWindow: { k: Math.round(parsed * 10000) / 10000 } });
                          }
                        }}
                      />
                    </div>
                  )}
                  <Checkbox
                    label={t.motionScoreLabel}
                    checked={draft.motionScore === true}
                    onChange={(value) => {
                      setDraft((current) => withMotionScore(current, value));
                    }}
                  />
                </fieldset>
              </AdvancedGroup>

              {onFixedStarsChange !== undefined && (
                <fieldset className="field-group settings-card-group">
                  <legend>{starT.heading}</legend>
                  <p className="hint">{starT.staged}</p>
                  {open && (
                    <FixedStarPicker
                      stars={starDraft}
                      saved={fixedStars}
                      onChange={setStarDraft}
                      loadCatalogue={loadCatalogue}
                    />
                  )}
                </fieldset>
              )}

              {onCustomPointsChange !== undefined && (
                <fieldset className="field-group settings-card-group">
                  <legend>{t.formulaHeading}</legend>
                  <p className="hint">{t.formulaStaged}</p>
                  <FormulaPointsSection
                    rows={formulaRows}
                    name={pointName}
                    formula={pointFormula}
                    shown={pointShown}
                    error={pointError}
                    onName={setPointName}
                    onFormula={setPointFormula}
                    onShown={setPointShown}
                    onAdd={addFormulaPoint}
                    onRemove={removeFormulaPoint}
                    onKeep={keepFormulaPoint}
                    onMode={setFormulaMode}
                    t={t}
                  />
                </fieldset>
              )}
            </>
          </div>

          <div {...tabPanelProps(tabsId, 'display')} hidden={category !== 'display'}>
            <>
              <fieldset className="field-group settings-card-group">
                <legend>{t.wheelLegend}</legend>
                <Checkbox
                  label={t.rainbowColorZodiac}
                  checked={draft.rainbowZodiac}
                  onChange={(value) => {
                    patch({ rainbowZodiac: value });
                  }}
                />
              </fieldset>

              <fieldset className="field-group settings-card-group">
                <legend>{t.symbolsFrameSubtitle}</legend>
                <Badge>{t.livePreview}</Badge>
                <p className="hint settings-card-tag">{t.devicePreview}</p>
                <SymbolSetting />
              </fieldset>
            </>
          </div>
        </div>
      </StagedDialog>
    </div>
  );
}

/** An aspect angle as degrees, with arcminutes when it is not whole (the septile, 360/7, reads 51°26'). */
function aspectAngleLabel(angle: number): string {
  if (Number.isInteger(angle)) return `${String(angle)}°`;
  const totalMinutes = Math.round(angle * 60);
  return `${String(Math.floor(totalMinutes / 60))}°${String(totalMinutes % 60).padStart(2, '0')}'`;
}

/** The quintile minor aspects, the "Quintiles" minor set (#824). */
const MINOR_SET_QUINTILES: readonly string[] = MINOR_ASPECTS.filter(
  (aspect) => aspect.angle === 72 || aspect.angle === 144,
).map((aspect) => aspect.key);

/** Which minor set the enabled aspects match, or `custom` when they match none. */
function minorSetFor(enabled: readonly string[]): 'off' | 'quintiles' | 'all' | 'custom' {
  const keys = [...enabled].sort().join(',');
  if (keys === '') return 'off';
  if (keys === [...MINOR_SET_QUINTILES].sort().join(',')) return 'quintiles';
  if (
    keys ===
    MINOR_ASPECTS.map((a) => a.key)
      .sort()
      .join(',')
  )
    return 'all';
  return 'custom';
}

function isCategory(value: string): value is Category {
  return (CATEGORIES as readonly string[]).includes(value);
}

/** The drawer's formula rows from the saved points: every saved point starts as saved, none marked. */
function formulaRowsFrom(points: readonly CustomPointDefinition[]): readonly FormulaDraftRow[] {
  return points.map((point) => ({
    key: point.id,
    id: point.id,
    name: point.name,
    formula: point.formula,
    enabled: point.enabled !== false,
    saved: true,
    added: false,
    removed: false,
  }));
}

/** Whether the drawer's formula list differs from the saved one (a pending add, edit or removal). */
function sameFormulas(rows: readonly FormulaDraftRow[], saved: readonly CustomPointDefinition[]): boolean {
  return JSON.stringify(stagedPoints(rows)) === JSON.stringify(savedAsDraft(saved));
}

function savedAsDraft(points: readonly CustomPointDefinition[]): readonly CustomPointDefinition[] {
  return points.map((point) => ({
    id: point.id,
    name: point.name,
    formula: point.formula,
    ...(point.enabled === false ? { enabled: false } : {}),
  }));
}

/** The point list Apply saves: every saved point not marked for removal, then the added ones, in draft order. */
function stagedPoints(rows: readonly FormulaDraftRow[]): readonly CustomPointDefinition[] {
  return rows
    .filter((row) => !row.removed)
    .map((row) => ({
      id: row.id,
      name: row.name,
      formula: row.formula,
      ...(row.enabled ? {} : { enabled: false }),
    }));
}

/**
 * The formula points section of the Special points tab (#824): the name and formula inputs, the Show/Aspect choice,
 * the add button, and a compact list where a pending add or removal is labelled as a draft until Apply.
 */
function FormulaPointsSection({
  rows,
  name,
  formula,
  shown,
  error,
  onName,
  onFormula,
  onShown,
  onAdd,
  onRemove,
  onKeep,
  onMode,
  t,
}: {
  readonly rows: readonly FormulaDraftRow[];
  readonly name: string;
  readonly formula: string;
  readonly shown: boolean;
  readonly error: string | undefined;
  readonly onName: (value: string) => void;
  readonly onFormula: (value: string) => void;
  readonly onShown: (value: boolean) => void;
  readonly onAdd: () => void;
  readonly onRemove: (key: string) => void;
  readonly onKeep: (key: string) => void;
  readonly onMode: (key: string, shown: boolean) => void;
  readonly t: (typeof extendedSettingsPanelMessages)['en'];
}): React.JSX.Element {
  const columns: readonly TableColumn<FormulaDraftRow>[] = [
    {
      key: 'name',
      label: t.formulaColumnName,
      sortable: false,
      valueOf: (row) => row.name,
      renderCell: (row) => (
        <>
          {row.name} {row.added && <span className="settings-card-draft-tag">{t.formulaDraftTag}</span>}
          {row.removed && <span className="settings-card-draft-tag">{t.formulaRemovedTag}</span>}
        </>
      ),
    },
    { key: 'formula', label: t.formulaColumnFormula, sortable: false, valueOf: (row) => row.formula },
    {
      key: 'mode',
      label: t.formulaColumnMode,
      sortable: false,
      valueOf: (row) => row.enabled,
      renderCell: (row) =>
        row.removed ? null : (
          <ChoiceGroup
            label={`${t.formulaModeLabel}: ${row.name}`}
            segmented
            value={row.enabled ? 'show' : 'hidden'}
            options={[
              { value: 'show', label: t.formulaModeShow },
              { value: 'hidden', label: t.formulaModeHidden },
            ]}
            onChange={(value) => {
              onMode(row.key, value === 'show');
            }}
          />
        ),
    },
    {
      key: 'action',
      label: t.formulaColumnAction,
      sortable: false,
      valueOf: (row) => row.name,
      renderCell: (row) =>
        row.removed ? (
          <Button
            onClick={() => {
              onKeep(row.key);
            }}
          >
            {t.formulaKeep(row.name)}
          </Button>
        ) : (
          <Button
            onClick={() => {
              onRemove(row.key);
            }}
          >
            {t.formulaRemove(row.name)}
          </Button>
        ),
    },
  ];
  return (
    <div className="settings-card-block">
      <div className="settings-card-formula-add">
        <TextField label={t.formulaColumnName} value={name} onChange={onName} />
        <TextField label={t.formulaColumnFormula} value={formula} onChange={onFormula} />
        <ChoiceGroup
          label={t.formulaModeLabel}
          segmented
          showLabel
          value={shown ? 'show' : 'hidden'}
          options={[
            { value: 'show', label: t.formulaModeShow },
            { value: 'hidden', label: t.formulaModeHidden },
          ]}
          onChange={(value) => {
            onShown(value === 'show');
          }}
        />
        <Button
          className="primitive-button-form-action"
          onClick={onAdd}
          disabled={name.trim() === '' || formula.trim() === ''}
        >
          {t.formulaAdd}
        </Button>
      </div>
      {error !== undefined && <StatusMessage kind="error">{error}</StatusMessage>}
      {rows.length === 0 ? (
        <p className="hint">{t.formulaEmpty}</p>
      ) : (
        <SortableTable caption={t.formulaListCaption} columns={columns} rows={rows} getRowKey={(row) => row.key} />
      )}
    </div>
  );
}
