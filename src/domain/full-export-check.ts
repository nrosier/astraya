/**
 * Checks whether a full export's recorded natal calculations still reproduce (#582 follow-up).
 *
 * `verifyCalculationArtifact` was built and tested in isolation (#607-#609) but had no caller
 * anywhere in the app — #582's own stated goal, that an old result be "independently verified
 * after an ephemeris, timezone, or calculation-policy upgrade," had no UI surface at all. No
 * `CalculationArtifact` is ever persisted in the live app either: `chart.ts`'s own doc comment
 * explains why a `Chart` holds no computed positions, by design. The only durable artifact
 * anywhere is the one `full-export.ts` writes into a downloaded JSON file — so this is the one
 * place a result can honestly be checked against.
 *
 * Deliberately separate from `full-export-importer.ts`'s restore flow (#587), on purpose:
 * restore never trusts a `calculation` field for what it writes, and checking a file's
 * calculations is a different question from deciding whether to restore people from it — a
 * reader might want one without the other. This reads `calculation` straight off the file's own
 * raw, unvalidated `people` array (not the validated `FullExport`, which `validateFullExport`
 * deliberately never carries a `calculation` field on, for the same reason).
 *
 * No separate strict parser for `CalculationArtifact`'s own shape: `verifyCalculationArtifact`
 * already gates on a SHA-256 integrity check before it ever runs a real calculation, so a
 * malformed `moment`/`snapshot` almost always fails that comparison and comes back
 * `'inconsistent'` on its own. The one gap — a provenance shape missing the fields its own
 * `'changed'` diff reads — is caught per person rather than crashing the whole check.
 */
/**
 * @module full-export-check
 * @purpose Verifies each person's recorded CalculationArtifact in a full-export file against what the current engine actually produces, without restoring or writing anything.
 * @conventions Table comparison (#2132) is exact: the exported `natalChart` and `harmonicCharts` are compared, as canonical JSON, with rows rebuilt by `recomputeExportedTables` from the natal artifact's own recorded inputs; no tolerance. `reportExportCheck` folds the hash and table checks into the four outcomes verified, changed, tables-differ and unchecked. Reads `calculation` off the file's raw, unvalidated people array — `validateFullExport`'s own output never carries it. Each person's check runs independently inside its own try/catch, so one malformed artifact reports as an error for that person rather than failing the whole file.
 * @exports PersonCalculationCheck, TechniqueKind, CalculationCheckOutcome, ExportedTableName, TableCheck, TableCheckOutcome, ExportCheckOutcome, ExportCheckRow, checkExportedCalculations, checkExportedTechniques, checkExportedTables, reportExportCheck
 */
import {
  canonicalJson,
  verifyCalculationArtifact,
  type ArtifactVerification,
  type CalculationArtifact,
  type CalculationArtifactInputs,
  type ProvenanceDifference,
} from './calculation-artifact.js';
import { recomputeExportedTables, type FullExport } from './full-export.js';
import type { EphemerisProvider } from '../ephemeris/types.js';

export type CalculationCheckOutcome =
  /** No `calculation` field at all — expected for an export made without Web Crypto, or from before #582. */
  | { readonly kind: 'no-artifact' }
  /** The artifact's shape couldn't be checked at all; never surfaced as a crash. */
  | { readonly kind: 'error'; readonly message: string }
  | { readonly kind: 'verified' }
  /** The recorded inputs no longer hash to what the artifact itself claims — edited or damaged. */
  | { readonly kind: 'inconsistent' }
  | { readonly kind: 'changed'; readonly differences: readonly ProvenanceDifference[] };

export interface PersonCalculationCheck {
  readonly id: string;
  readonly displayName: string;
  /** Absent for the natal calculation; otherwise the technique this row checked (#2132). A horary row's `id` is the judgment id. */
  readonly technique?: TechniqueKind;
  readonly outcome: CalculationCheckOutcome;
}

export type TechniqueKind = NonNullable<CalculationArtifact['technique']>['kind'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** `ArtifactVerification`'s discriminant is `status`; this module's is `kind` (room for `'no-artifact'`/`'error'`, which have no `status` counterpart). */
function toOutcome(verification: ArtifactVerification): CalculationCheckOutcome {
  switch (verification.status) {
    case 'verified':
      return { kind: 'verified' };
    case 'inconsistent':
      return { kind: 'inconsistent' };
    case 'changed':
      return { kind: 'changed', differences: verification.differences };
  }
}

async function checkOne(
  calculation: unknown,
  provider: EphemerisProvider,
  current: CalculationArtifactInputs,
): Promise<CalculationCheckOutcome> {
  try {
    // Same safety argument as the natal check: the input hash is compared before anything is recomputed.
    return toOutcome(await verifyCalculationArtifact(calculation as CalculationArtifact, provider, current));
  } catch (error) {
    return { kind: 'error', message: error instanceof Error ? error.message : String(error) };
  }
}

/** The technique an unvalidated artifact claims, or `undefined` when it names none this build knows. */
function techniqueKindOf(calculation: unknown): TechniqueKind | undefined {
  const technique = isRecord(calculation) && isRecord(calculation.technique) ? calculation.technique.kind : undefined;
  return typeof technique === 'string' && TECHNIQUE_KINDS.includes(technique as TechniqueKind)
    ? (technique as TechniqueKind)
    : undefined;
}

const TECHNIQUE_KINDS: readonly TechniqueKind[] = [
  'transit',
  'synastry',
  'primary-directions',
  'solar-return',
  'lunar-return',
  'secondary-progression',
  'solar-arc',
  'horary',
];

/**
 * Checks the optional `techniques` block (#2132) of a file's raw, unvalidated JSON, one row per recorded artifact:
 * each is recomputed from its own recorded inputs, so a return, progression, solar arc or horary result that this
 * engine no longer reproduces is reported for that technique alone. A file with no block gives no rows; a block that
 * is not the expected shape gives one `error` row rather than a crash. Names come from the validated `archive`.
 */
export async function checkExportedTechniques(
  archive: FullExport,
  rawFile: unknown,
  provider: EphemerisProvider,
  current: CalculationArtifactInputs,
): Promise<readonly PersonCalculationCheck[]> {
  const block = isRecord(rawFile) ? rawFile.techniques : undefined;
  if (block === undefined) return [];
  if (!isRecord(block) || !Array.isArray(block.people) || !Array.isArray(block.horary)) {
    return [
      { id: 'techniques', displayName: '', outcome: { kind: 'error', message: 'techniques is not a readable block' } },
    ];
  }
  const names = new Map(archive.people.map((person) => [person.id, person.displayName]));
  const checks: PersonCalculationCheck[] = [];
  const row = async (id: string, displayName: string, calculation: unknown): Promise<void> => {
    const technique = techniqueKindOf(calculation);
    checks.push({
      id,
      displayName,
      ...(technique === undefined ? {} : { technique }),
      outcome: calculation === undefined ? { kind: 'no-artifact' } : await checkOne(calculation, provider, current),
    });
  };
  for (const entry of block.people as readonly unknown[]) {
    if (!isRecord(entry) || typeof entry.id !== 'string' || !Array.isArray(entry.calculations)) {
      checks.push({
        id: 'techniques',
        displayName: '',
        outcome: { kind: 'error', message: 'a person entry is not readable' },
      });
      continue;
    }
    for (const calculation of entry.calculations as readonly unknown[]) {
      await row(entry.id, names.get(entry.id) ?? '', calculation);
    }
  }
  for (const entry of block.horary as readonly unknown[]) {
    if (!isRecord(entry) || typeof entry.id !== 'string') {
      checks.push({
        id: 'techniques',
        displayName: '',
        outcome: { kind: 'error', message: 'a horary entry is not readable' },
      });
      continue;
    }
    await row(entry.id, '', entry.calculation);
  }
  return checks;
}

/**
 * Checks every person's recorded natal `calculation`, if there is one, against what `provider`
 * actually computes for its own recorded inputs right now. `rawPeople` must be the same file's
 * untouched `people` array, in the same order as `archive.people` — `archive` only supplies the
 * trusted `id`/`displayName` to label each result with.
 */
export async function checkExportedCalculations(
  archive: FullExport,
  rawPeople: readonly unknown[],
  provider: EphemerisProvider,
  current: CalculationArtifactInputs,
): Promise<readonly PersonCalculationCheck[]> {
  const checks: PersonCalculationCheck[] = [];
  for (const [index, person] of archive.people.entries()) {
    const raw = rawPeople[index];
    const calculation = isRecord(raw) ? raw.calculation : undefined;
    if (calculation === undefined) {
      checks.push({ id: person.id, displayName: person.displayName, outcome: { kind: 'no-artifact' } });
      continue;
    }
    try {
      // Safe despite the cast: `verifyCalculationArtifact`'s first step hashes
      // `{moment, snapshot, technique}` and compares it against `fingerprint.inputHash` before
      // ever running a real calculation — a malformed shape either fails that comparison
      // (`'inconsistent'`) or throws here, caught below, rather than producing a plausible-
      // looking wrong verdict.
      const verification = await verifyCalculationArtifact(calculation as CalculationArtifact, provider, current);
      checks.push({ id: person.id, displayName: person.displayName, outcome: toOutcome(verification) });
    } catch (error) {
      checks.push({
        id: person.id,
        displayName: person.displayName,
        outcome: { kind: 'error', message: error instanceof Error ? error.message : String(error) },
      });
    }
  }
  return checks;
}

/** The exported tables the check compares (#2132, D3): the rows of the person's `natalChart` and of every `harmonicCharts` entry. */
export type ExportedTableName = 'natalChart' | 'harmonicCharts';

export type TableCheckOutcome =
  /** Every recorded table equals the rows recomputed from the recorded inputs. */
  | { readonly kind: 'verified' }
  /** At least one recorded table differs from the recomputed rows; names each one. */
  | { readonly kind: 'tables-differ'; readonly tables: readonly ExportedTableName[] }
  /** No table was recorded, or it could not be recomputed (no recorded inputs, or the engine refused them). */
  | { readonly kind: 'unchecked' };

export interface TableCheck {
  readonly id: string;
  readonly displayName: string;
  readonly outcome: TableCheckOutcome;
}

/** Exact equality of two JSON values: same canonical text, so key order never matters and nothing is rounded. */
function sameRows(recorded: unknown, recomputed: unknown): boolean {
  return canonicalJson(recorded) === canonicalJson(JSON.parse(JSON.stringify(recomputed)));
}

/**
 * Compares each person's exported `natalChart` and `harmonicCharts` exactly (#2132, D3) with the rows the current
 * engine builds from the natal artifact's recorded moment and snapshot, the same inputs `checkExportedCalculations`
 * recomputes from. A table the file does not hold is not compared; a person with none, or with no natal artifact to
 * take the inputs from, is `unchecked`. `rawPeople` is the file's untouched `people` array, in the order of `archive.people`.
 */
export async function checkExportedTables(
  archive: FullExport,
  rawPeople: readonly unknown[],
  provider: EphemerisProvider,
): Promise<readonly TableCheck[]> {
  const checks: TableCheck[] = [];
  for (const [index, person] of archive.people.entries()) {
    const raw = rawPeople[index];
    const label = { id: person.id, displayName: person.displayName };
    const natalChart = isRecord(raw) ? raw.natalChart : undefined;
    const harmonicCharts = isRecord(raw) ? raw.harmonicCharts : undefined;
    const calculation = isRecord(raw) ? raw.calculation : undefined;
    if ((natalChart === undefined && harmonicCharts === undefined) || !isRecord(calculation)) {
      checks.push({ ...label, outcome: { kind: 'unchecked' } });
      continue;
    }
    try {
      const artifact = calculation as unknown as CalculationArtifact;
      const rows = await recomputeExportedTables(artifact.moment, artifact.snapshot, person.timeAccuracy, provider);
      const differing: ExportedTableName[] = [];
      if (natalChart !== undefined && !sameRows(natalChart, rows.natalChart)) differing.push('natalChart');
      if (harmonicCharts !== undefined && !sameRows(harmonicCharts, rows.harmonicCharts ?? null)) {
        differing.push('harmonicCharts');
      }
      checks.push({
        ...label,
        outcome: differing.length === 0 ? { kind: 'verified' } : { kind: 'tables-differ', tables: differing },
      });
    } catch {
      checks.push({ ...label, outcome: { kind: 'unchecked' } });
    }
  }
  return checks;
}

/** The four outcomes reported per person and per technique (#2132, D4); nothing else is ever emitted. */
export type ExportCheckOutcome =
  /** The result hash reproduces and, for a natal row, the recorded tables equal the recomputed rows. */
  | { readonly kind: 'verified' }
  /** The result hash differs (or the recorded inputs no longer match their own hash); `differences` is the provenance that differs, empty when none moved. */
  | { readonly kind: 'changed'; readonly differences: readonly ProvenanceDifference[] }
  /** The hash reproduces but a recorded table differs; names which. */
  | { readonly kind: 'tables-differ'; readonly tables: readonly ExportedTableName[] }
  /** Nothing recorded to check, or the record could not be read. */
  | { readonly kind: 'unchecked' };

export interface ExportCheckRow {
  readonly id: string;
  readonly displayName: string;
  /** Absent for the natal row; the technique otherwise. */
  readonly technique?: TechniqueKind;
  readonly outcome: ExportCheckOutcome;
}

/**
 * Folds the hash checks and the table checks into one row per person and per technique, with one of four outcomes.
 * Precedence on a natal row: a changed hash first, then differing tables, then verified, and a natal row whose tables
 * were not recorded is `unchecked` even when its hash reproduces, because "hash and tables match" cannot be said.
 * A technique row has no tables in the file, so its hash alone decides it. A damaged record (`inconsistent`) is
 * `changed`, with no provenance difference to name; an unreadable one (`error`, `no-artifact`) is `unchecked`.
 */
export function reportExportCheck(
  calculations: readonly PersonCalculationCheck[],
  tables: readonly TableCheck[],
): readonly ExportCheckRow[] {
  const tableOf = new Map(tables.map((table) => [table.id, table.outcome]));
  return calculations.map((row): ExportCheckRow => {
    const base = {
      id: row.id,
      displayName: row.displayName,
      ...(row.technique === undefined ? {} : { technique: row.technique }),
    };
    const outcome = row.outcome;
    switch (outcome.kind) {
      case 'changed':
        return { ...base, outcome: { kind: 'changed', differences: outcome.differences } };
      case 'inconsistent':
        return { ...base, outcome: { kind: 'changed', differences: [] } };
      case 'error':
      case 'no-artifact':
        return { ...base, outcome: { kind: 'unchecked' } };
      case 'verified': {
        if (row.technique !== undefined) return { ...base, outcome: { kind: 'verified' } };
        const tableOutcome = tableOf.get(row.id) ?? { kind: 'unchecked' as const };
        return { ...base, outcome: tableOutcome };
      }
    }
  });
}
