/**
 * #2128 — the pull-request security gate. SARIF is built inline; no scanner and no network. Exit codes: 0 clean or
 * covered, 1 new finding, 2 report missing or unreadable, 3 baseline invalid, unreviewed or expired.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { evaluate, PLACEHOLDER, type GateReport } from '../scripts/security-gate.mjs';

const TODAY = '2026-12-02';

interface Rule {
  id: string;
  properties: Record<string, unknown>;
  help?: { text: string };
}

function sarif(driver: string, rules: Rule[], results: { ruleId: string; uri: string }[]): string {
  return JSON.stringify({
    version: '2.1.0',
    runs: [
      {
        tool: { driver: { name: driver, rules } },
        results: results.map((r) => ({
          ruleId: r.ruleId,
          locations: [{ physicalLocation: { artifactLocation: { uri: r.uri } } }],
        })),
      },
    ],
  });
}

const emptyGrype: GateReport = { path: 'grype-results.sarif', text: sarif('Grype', [], []) };
const emptyTrivy: GateReport = { path: 'trivy-results.sarif', text: sarif('Trivy', [], []) };

function grypeText(score: string, fix: string | null): string {
  const help = `Vulnerability CVE-2026-0001\nSeverity: critical\nPackage: left-pad\nVersion: 1.0.0\n${fix === null ? '' : `Fix Version: ${fix}\n`}Type: npm`;
  return sarif(
    'Grype',
    [{ id: 'CVE-2026-0001-left-pad', properties: { 'security-severity': score }, help: { text: help } }],
    [{ ruleId: 'CVE-2026-0001-left-pad', uri: 'package-lock.json' }],
  );
}

function grypeWith(score: string, fix: string | null): GateReport {
  return { path: 'grype-results.sarif', text: grypeText(score, fix) };
}

const trivySecret: GateReport = {
  path: 'trivy-results.sarif',
  text: sarif(
    'Trivy',
    [{ id: 'aws-access-key-id', properties: { tags: ['secret', 'CRITICAL'], 'security-severity': '9.0' } }],
    [{ ruleId: 'aws-access-key-id', uri: 'src/config.ts' }],
  ),
};

const reviewed = {
  ruleId: 'CVE-2026-0001-left-pad',
  location: 'package-lock.json',
  owner: 'nrosier',
  reason: 'Dev-only tooling, no runtime path.',
  expires: '2027-03-01',
};

describe('security gate (#2128)', () => {
  it('passes when both reports are clean', () => {
    expect(evaluate([emptyGrype, emptyTrivy], { entries: [] }, TODAY).code).toBe(0);
  });

  it('fails on a new severity 9.8 Grype result with a fix, naming its rule id', () => {
    const r = evaluate([grypeWith('9.8', '1.0.1'), emptyTrivy], { entries: [] }, TODAY);
    expect(r.code).toBe(1);
    expect(r.lines.join('\n')).toContain('CVE-2026-0001-left-pad');
    expect(r.lines[0]).toMatch(/^::error::/);
  });

  it('fails on a new Trivy secret', () => {
    const r = evaluate([emptyGrype, trivySecret], { entries: [] }, TODAY);
    expect(r.code).toBe(1);
    expect(r.lines.join('\n')).toContain('aws-access-key-id');
  });

  it('passes when an unexpired baseline entry covers the finding', () => {
    expect(evaluate([grypeWith('9.8', '1.0.1'), emptyTrivy], { entries: [reviewed] }, TODAY).code).toBe(0);
  });

  it('exits 3 when the covering entry has expired', () => {
    const r = evaluate(
      [grypeWith('9.8', '1.0.1'), emptyTrivy],
      { entries: [{ ...reviewed, expires: '2026-12-01' }] },
      TODAY,
    );
    expect(r.code).toBe(3);
    expect(r.lines.join('\n')).toContain('expired on 2026-12-01');
  });

  it('passes a result below the severity threshold', () => {
    expect(evaluate([grypeWith('5.0', '1.0.1'), emptyTrivy], { entries: [] }, TODAY).code).toBe(0);
  });

  it('passes a severe result that names no fixed version', () => {
    expect(evaluate([grypeWith('9.8', null), emptyTrivy], { entries: [] }, TODAY).code).toBe(0);
  });

  it('exits 2 for a missing report and names the file', () => {
    const r = evaluate([emptyGrype, { path: 'trivy-results.sarif', text: undefined }], { entries: [] }, TODAY);
    expect(r.code).toBe(2);
    expect(r.lines.join('\n')).toContain('trivy-results.sarif');
  });

  it('exits 2 for a truncated report', () => {
    const r = evaluate([emptyGrype, { path: 'trivy-results.sarif', text: '{"runs": [' }], { entries: [] }, TODAY);
    expect(r.code).toBe(2);
  });

  it('exits 3 for a baseline entry without a reason', () => {
    const { reason: _reason, ...noReason } = reviewed;
    expect(evaluate([emptyGrype, emptyTrivy], { entries: [noReason] }, TODAY).code).toBe(3);
  });

  it('exits 3 for an unreviewed entry (OWNER TO SUPPLY reason, null expiry)', () => {
    const seeded = { ...reviewed, reason: PLACEHOLDER, expires: null };
    const r = evaluate([emptyGrype, emptyTrivy], { entries: [seeded] }, TODAY);
    expect(r.code).toBe(3);
    expect(r.lines.join('\n')).toContain('unreviewed');
    expect(evaluate([emptyGrype, emptyTrivy], { entries: [{ ...reviewed, expires: null }] }, TODAY).code).toBe(3);
  });

  it('exits 3 when the baseline is missing', () => {
    expect(evaluate([emptyGrype, emptyTrivy], undefined, TODAY).code).toBe(3);
  });

  it('keeps the committed baseline valid', () => {
    const baseline = JSON.parse(readFileSync('.github/security-baseline.json', 'utf8')) as unknown;
    expect(evaluate([emptyGrype, emptyTrivy], baseline, new Date().toISOString().slice(0, 10)).code).toBe(0);
  });

  it('the CLI exits with the evaluated code', () => {
    const dir = mkdtempSync(join(tmpdir(), 'gate-'));
    const baseline = join(dir, 'baseline.json');
    const clean = join(dir, 'clean.sarif');
    const bad = join(dir, 'bad.sarif');
    writeFileSync(baseline, JSON.stringify({ entries: [] }));
    writeFileSync(clean, sarif('Grype', [], []));
    writeFileSync(bad, grypeText('9.8', '1.0.1'));
    const run = (...files: string[]) =>
      spawnSync('node', ['scripts/security-gate.mjs', '--baseline', baseline, ...files], { encoding: 'utf8' }).status;
    expect(run(clean)).toBe(0);
    expect(run(clean, bad)).toBe(1);
    expect(run(clean, join(dir, 'absent.sarif'))).toBe(2);
  });
});
