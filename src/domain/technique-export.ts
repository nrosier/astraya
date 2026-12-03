/**
 * Technique calculation artifacts in the full export (#2132, owner decision 2026-12-03: "Add a technique block to the
 * full export"). The optional top-level `techniques` block stores, for each person with a computable chart, the
 * `CalculationArtifact` of the current solar return, the first lunar return from the export date, the secondary
 * progression and the solar arc directions at the export date, and for each saved horary judgment the artifact of its
 * question moment. `full-export-check.ts` recomputes each one from its own recorded inputs and reports per technique.
 *
 * Every artifact records what the engine actually computed with (`effectiveSnapshot`): a return and solar arc read the
 * person's own settings, a progression only the person's zodiac on default houses and orbs (#1935), horary its own
 * house system and the Lilly 1647 orbs. The block is additive: the export version stays 5, an older reader ignores it,
 * and a file built without it is byte-identical to what it always was.
 *
 * @module domain/technique-export
 * @purpose Builds the optional `techniques` block of the full export: replayable artifacts for returns, secondary progression, solar arc and saved horary judgments.
 * @conventions Opt-in by the caller, so an export made without it is unchanged. Targets are the UTC date of `now` at 12:00 UT, as the screens use. One technique failing (no return in range, no Web Crypto) is left out and never fails the export. Artifacts are built through `buildTechniqueArtifact`, so the recorded inputs are exactly what `verifyCalculationArtifact` replays.
 * @exports ExportedTechniques, ExportedPersonTechniques, ExportedHoraryTechnique, TechniqueSubject, buildTechniqueExport
 */
import { DEFAULT_RULERSHIP_CHOICE, type RulershipChoice } from '../astrology/rulership.js';
import { DEFAULT_EXTENDED_SETTINGS, type ExtendedSettings } from '../chart/extended-settings.js';
import type { EphemerisProvider } from '../ephemeris/types.js';
import type { BirthMomentInput } from '../time/types.js';
import {
  buildTechniqueArtifact,
  type CalculationArtifact,
  type CalculationArtifactInputs,
  type CalculationTechnique,
  type ChartSubject,
} from './calculation-artifact.js';
import { buildCalculationSnapshot, snapshotCalculationOptions } from './calculation-snapshot.js';
import { HORARY_ORB_CONFIG, computeHoraryChart } from './horary.js';
import type { ExportedHorary } from './horary-export.js';
import { computeLunarReturnChart, computeSolarReturnChart } from './return-chart.js';
import { computeSecondaryProgression } from './secondary-progression.js';
import { computeSolarArcDirections } from './solar-arc-directions.js';
import type { ChosenFixedStar, CustomPointDefinition } from './person.js';

export interface ExportedPersonTechniques {
  /** The person's id, as in `people[]`. */
  readonly id: string;
  readonly calculations: readonly CalculationArtifact[];
}

export interface ExportedHoraryTechnique {
  /** The saved judgment's id, as in `horary.judgments[]`. */
  readonly id: string;
  readonly calculation: CalculationArtifact;
}

export interface ExportedTechniques {
  /** The UTC date (YYYY-MM-DD) the return, progression and solar arc targets were taken at, 12:00 UT. */
  readonly asOf: string;
  readonly people: readonly ExportedPersonTechniques[];
  readonly horary: readonly ExportedHoraryTechnique[];
}

/** A person whose natal chart was computed, with the exact settings it was computed with. */
export interface TechniqueSubject {
  readonly id: string;
  readonly moment: BirthMomentInput;
  readonly settings: ExtendedSettings;
  readonly rulership: RulershipChoice;
  readonly customPoints: readonly CustomPointDefinition[] | undefined;
  readonly fixedStars: readonly ChosenFixedStar[] | undefined;
}

async function personArtifacts(
  subject: TechniqueSubject,
  year: number,
  targetJd: number,
  provider: EphemerisProvider,
  inputs: CalculationArtifactInputs,
): Promise<readonly CalculationArtifact[]> {
  const requested = buildCalculationSnapshot(
    subject.settings,
    subject.rulership,
    subject.customPoints ?? [],
    subject.fixedStars ?? [],
  );
  // Progressions read only the person's zodiac; houses, orbs and rulers stay at the engine defaults (#1935).
  const progressionBasis = buildCalculationSnapshot(
    { ...DEFAULT_EXTENDED_SETTINGS, zodiac: subject.settings.zodiac },
    DEFAULT_RULERSHIP_CHOICE,
  );
  const options = snapshotCalculationOptions(requested);
  const build = (technique: CalculationTechnique, chart: ChartSubject, result: unknown): Promise<CalculationArtifact> =>
    buildTechniqueArtifact(requested, subject.moment, technique, chart, result, inputs);

  const attempts: readonly (() => Promise<CalculationArtifact>)[] = [
    async () => {
      const data = await computeSolarReturnChart(subject.moment, year, provider, options);
      return build({ kind: 'solar-return', year, effectiveSnapshot: requested }, data.chart, data);
    },
    async () => {
      const data = await computeLunarReturnChart(subject.moment, targetJd, provider, options);
      return build({ kind: 'lunar-return', fromJd: targetJd, effectiveSnapshot: requested }, data.chart, data);
    },
    async () => {
      const data = await computeSecondaryProgression(subject.moment, targetJd, provider, {
        mcMethod: 'naibod',
        zodiac: progressionBasis.settings.zodiac,
      });
      return build(
        { kind: 'secondary-progression', targetJd, mcMethod: 'naibod', effectiveSnapshot: progressionBasis },
        data,
        data,
      );
    },
    async () => {
      const data = await computeSolarArcDirections(subject.moment, targetJd, provider, {
        ...options,
        arcKind: 'solar',
        arcMultiplier: 1,
        converse: false,
      });
      return build(
        {
          kind: 'solar-arc',
          targetJd,
          arcKind: 'solar',
          arcMultiplier: 1,
          converse: false,
          effectiveSnapshot: requested,
        },
        data,
        data,
      );
    },
  ];
  const artifacts: CalculationArtifact[] = [];
  for (const attempt of attempts) {
    try {
      artifacts.push(await attempt());
    } catch {
      // No return in range, or no Web Crypto: this technique is left out, never a reason to fail the export.
    }
  }
  return artifacts;
}

async function horaryArtifacts(
  horary: ExportedHorary,
  provider: EphemerisProvider,
  inputs: CalculationArtifactInputs,
): Promise<readonly ExportedHoraryTechnique[]> {
  const exported: ExportedHoraryTechnique[] = [];
  for (const judgment of horary.judgments) {
    const { civil, coordinates, houseSystem } = judgment.record;
    const moment: BirthMomentInput = { civil, coordinates };
    try {
      const chart = await computeHoraryChart(moment, provider, houseSystem);
      const snapshot = buildCalculationSnapshot(
        { ...DEFAULT_EXTENDED_SETTINGS, houseSystem },
        DEFAULT_RULERSHIP_CHOICE,
      );
      const calculation = await buildTechniqueArtifact(
        snapshot,
        moment,
        { kind: 'horary', houseSystem, orbConfig: HORARY_ORB_CONFIG },
        chart.data,
        chart,
        inputs,
      );
      exported.push({ id: judgment.id, calculation });
    } catch {
      // Left out, as above.
    }
  }
  return exported;
}

/** The `techniques` block, or `undefined` when no artifact could be built (so the key is absent and the file reads as it always did). */
export async function buildTechniqueExport(params: {
  readonly subjects: readonly TechniqueSubject[];
  readonly horary: ExportedHorary | undefined;
  readonly provider: EphemerisProvider;
  readonly appVersion: string;
  readonly now: Date;
}): Promise<ExportedTechniques | undefined> {
  const year = params.now.getUTCFullYear();
  const month = params.now.getUTCMonth() + 1;
  const day = params.now.getUTCDate();
  const targetJd = await params.provider.julianDayFromUtc(year, month, day, 12, 0, 0);
  const inputs: CalculationArtifactInputs = {
    astrayaVersion: params.appVersion,
    swephVersion: await params.provider.version(),
  };
  const people: ExportedPersonTechniques[] = [];
  for (const subject of params.subjects) {
    const calculations = await personArtifacts(subject, year, targetJd, params.provider, inputs);
    if (calculations.length > 0) people.push({ id: subject.id, calculations });
  }
  const horary = params.horary === undefined ? [] : await horaryArtifacts(params.horary, params.provider, inputs);
  if (people.length === 0 && horary.length === 0) return undefined;
  const pad = (value: number): string => String(value).padStart(2, '0');
  return { asOf: `${String(year).padStart(4, '0')}-${pad(month)}-${pad(day)}`, people, horary };
}
