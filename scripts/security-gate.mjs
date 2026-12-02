#!/usr/bin/env node
/**
 * Pull-request security gate (#2128). Reads the SARIF files the Grype and Trivy steps of
 * .github/workflows/security-scan.yml write and fails when a pull request brings a NEW finding that policy gates:
 *   - any Trivy secret result, and
 *   - any Grype or Trivy result whose rule `security-severity` is 7.0 or more and that names a fixed version.
 * A finding is identified by its `ruleId` plus the first `physicalLocation.artifactLocation.uri`. A finding is
 * accepted only by an entry of the reviewed baseline (.github/security-baseline.json) that matches that identity and
 * has an owner, a reason and an unexpired `expires` date (YYYY-MM-DD). The scanners keep their own exit settings; the
 * gate only reads their output. Documented in docs/ops/SECURITY-SCANS.md.
 *
 * Usage: node scripts/security-gate.mjs --baseline <file> <sarif>...
 *
 * Exit codes:
 *   0  clean, or every gated finding is covered by an unexpired baseline entry
 *   1  one or more new gated findings (one `::error::` line each)
 *   2  a report is missing or unreadable (never treated as clean)
 *   3  the baseline is missing, invalid, holds an unreviewed placeholder ("OWNER TO SUPPLY" or no expiry), or holds
 *      an expired entry. Code 3 takes precedence over 2 and 1.
 *
 * `evaluate(reports, baseline, today)` is pure; the CLI wrapper below only reads files and prints.
 */
import { readFileSync } from 'node:fs';

/** Placeholder the seeded baseline carries until the owner supplies a real reason and expiry. */
export const PLACEHOLDER = 'OWNER TO SUPPLY';

/** Lowest `security-severity` the gate acts on (GitHub's High threshold). */
export const SEVERITY_THRESHOLD = 7;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Escapes a message for a GitHub Actions workflow command. */
function escapeCommand(text) {
  return String(text).replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRealDate(text) {
  if (typeof text !== 'string' || !DATE.test(text)) return false;
  const d = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(text);
}

/** Validates the baseline. Returns the problems found; an empty list means it is usable. */
function checkBaseline(baseline, today) {
  if (!isRecord(baseline) || !Array.isArray(baseline.entries)) {
    return ['the baseline must be an object with an "entries" array'];
  }
  const problems = [];
  baseline.entries.forEach((entry, i) => {
    const label = isRecord(entry) ? `${String(entry.ruleId)} at ${String(entry.location)}` : `#${i}`;
    if (!isRecord(entry)) {
      problems.push(`baseline entry #${i} is not an object`);
      return;
    }
    for (const field of ['ruleId', 'location', 'owner', 'reason']) {
      const value = entry[field];
      if (typeof value !== 'string' || value.trim() === '') {
        problems.push(`baseline entry ${label} has no ${field}`);
      } else if (value.trim() === PLACEHOLDER) {
        problems.push(`baseline entry ${label} is unreviewed: ${field} is still "${PLACEHOLDER}"`);
      }
    }
    if (entry.expires === null || entry.expires === undefined || entry.expires === PLACEHOLDER) {
      problems.push(`baseline entry ${label} is unreviewed: it has no expiry date`);
    } else if (!isRealDate(entry.expires)) {
      problems.push(`baseline entry ${label} has an invalid expiry "${String(entry.expires)}" (want YYYY-MM-DD)`);
    } else if (entry.expires < today) {
      problems.push(`baseline entry ${label} expired on ${entry.expires}`);
    }
  });
  return problems;
}

/** Reads the fixed version a Grype or Trivy rule or result names ("Fix Version:" / "Fixed Version:" lines). */
function namesFixedVersion(rule, result) {
  const texts = [rule?.help?.text, rule?.help?.markdown, rule?.fullDescription?.text, result?.message?.text];
  return texts.some((t) => {
    if (typeof t !== 'string') return false;
    const m = /fix(?:ed)?[ _]version:[ \t]*(.*)$/im.exec(t);
    return m !== null && m[1] !== undefined && m[1].trim() !== '' && !/^(none|n\/a|unknown|-)$/i.test(m[1].trim());
  });
}

function isSecretRule(rule) {
  const tags = rule?.properties?.tags;
  return Array.isArray(tags) && tags.some((t) => typeof t === 'string' && t.toLowerCase() === 'secret');
}

/** Gated findings of one parsed SARIF document. */
function gatedFindings(sarif, path) {
  const found = [];
  const runs = Array.isArray(sarif?.runs) ? sarif.runs : [];
  for (const run of runs) {
    const driver = run?.tool?.driver;
    const isTrivy = typeof driver?.name === 'string' && driver.name.toLowerCase() === 'trivy';
    const rules = Array.isArray(driver?.rules) ? driver.rules : [];
    for (const result of Array.isArray(run?.results) ? run.results : []) {
      const ruleId = typeof result?.ruleId === 'string' ? result.ruleId : '';
      const rule =
        rules.find((r) => r?.id === ruleId) ??
        (typeof result?.ruleIndex === 'number' ? rules[result.ruleIndex] : undefined);
      const uri = result?.locations?.[0]?.physicalLocation?.artifactLocation?.uri;
      const location = typeof uri === 'string' ? uri : '';
      const score = Number.parseFloat(String(rule?.properties?.['security-severity'] ?? ''));
      const secret = isTrivy && isSecretRule(rule);
      const severe = Number.isFinite(score) && score >= SEVERITY_THRESHOLD && namesFixedVersion(rule, result);
      if (secret || severe) {
        found.push({ ruleId, location, kind: secret ? 'secret' : `severity ${score} with a fix`, report: path });
      }
    }
  }
  return found;
}

/**
 * @param {{ path: string, text: string | undefined }[]} reports  SARIF files; `text` is undefined when unreadable
 * @param {unknown} baseline  parsed baseline JSON, or undefined when it could not be read
 * @param {string} today  YYYY-MM-DD, the reference date for expiry
 * @returns {{ code: 0 | 1 | 2 | 3, lines: string[], findings: { ruleId: string, location: string, kind: string, report: string }[] }}
 */
export function evaluate(reports, baseline, today) {
  const lines = [];
  const problems =
    baseline === undefined ? ['the baseline file is missing or unreadable'] : checkBaseline(baseline, today);
  if (problems.length > 0) {
    for (const p of problems) lines.push(`::error::Security baseline invalid: ${escapeCommand(p)}`);
    return { code: 3, lines, findings: [] };
  }

  const gated = [];
  let missing = false;
  for (const { path, text } of reports) {
    let parsed;
    try {
      if (text === undefined) throw new Error('file not found');
      parsed = JSON.parse(text);
      if (!isRecord(parsed) || !Array.isArray(parsed.runs)) throw new Error('not a SARIF document (no "runs")');
    } catch (error) {
      missing = true;
      const why = error instanceof Error ? error.message : String(error);
      lines.push(
        `::error::Security report ${escapeCommand(path)} is missing or unreadable (${escapeCommand(why)}); this is not a clean scan`,
      );
      continue;
    }
    gated.push(...gatedFindings(parsed, path));
  }
  if (missing) return { code: 2, lines, findings: [] };

  const accepted = new Set(baseline.entries.map((e) => `${e.ruleId}\u0000${e.location}`));
  const fresh = gated.filter((f) => !accepted.has(`${f.ruleId}\u0000${f.location}`));
  for (const f of fresh) {
    lines.push(
      `::error::New security finding ${escapeCommand(f.ruleId)} at ${escapeCommand(f.location)} (${f.kind}, ${escapeCommand(f.report)}). Fix it, or add a reviewed entry to .github/security-baseline.json.`,
    );
  }
  if (fresh.length > 0) return { code: 1, lines, findings: fresh };
  lines.push(`Security gate clean: ${gated.length} gated finding(s), all covered by the baseline.`);
  return { code: 0, lines, findings: [] };
}

function readOrUndefined(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return undefined;
  }
}

function main(argv) {
  const baselineAt = argv.indexOf('--baseline');
  const baselinePath = baselineAt >= 0 ? argv[baselineAt + 1] : undefined;
  const files = argv.filter((_, i) => i !== baselineAt && i !== baselineAt + 1);
  if (baselinePath === undefined || files.length === 0) {
    console.error('usage: node scripts/security-gate.mjs --baseline <file> <sarif>...');
    return 64;
  }
  const baselineText = readOrUndefined(baselinePath);
  let baseline;
  if (baselineText !== undefined) {
    try {
      baseline = JSON.parse(baselineText);
    } catch {
      baseline = undefined;
    }
  }
  const reports = files.map((path) => ({ path, text: readOrUndefined(path) }));
  const today = new Date().toISOString().slice(0, 10);
  const { code, lines } = evaluate(reports, baseline, today);
  for (const line of lines) console.log(line);
  return code;
}

if (process.argv[1] !== undefined && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  process.exitCode = main(process.argv.slice(2));
}
