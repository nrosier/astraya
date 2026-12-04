/**
 * Fixture tests for the import boundaries enforced through `no-restricted-imports` in
 * `.oxlintrc.json` (#2096).
 *
 * Each boundary (tools/, server/interpretation/ i.e. the LLM client, sweph-wasm) is checked for
 * every import form: static, dynamic `import()`, side-effect `import '...'`, re-export
 * (`export { } from` and `export * from`) and type-only. The repo's real overrides are copied
 * into a temp config (only the ones that set `no-restricted-imports`), fixtures are written to
 * `src/`, `src/ephemeris/` and `server/` in a temp dir, and oxlint is run once over them.
 * A negative fixture per area proves an allowed import stays clean.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

interface Form {
  readonly name: string;
  /** Builds a fixture body importing `specifier`. */
  readonly body: (specifier: string) => string;
}

const FORMS: readonly Form[] = [
  { name: 'static', body: (s) => `import { x } from '${s}';\nexport const v = x;\n` },
  { name: 'dynamic', body: (s) => `export const v = import('${s}');\n` },
  { name: 'side-effect', body: (s) => `import '${s}';\nexport const v = 1;\n` },
  { name: 'reexport-named', body: (s) => `export { x } from '${s}';\n` },
  { name: 'reexport-all', body: (s) => `export * from '${s}';\n` },
  { name: 'type-only', body: (s) => `import type { X } from '${s}';\nexport type V = X;\n` },
];

interface Area {
  readonly dir: string;
  /** Specifier -> whether it must be reported in this area. */
  readonly specifiers: Readonly<Record<string, boolean>>;
}

const AREAS: readonly Area[] = [
  {
    dir: 'src/ui',
    specifiers: {
      '../../tools/corpus-gen/x': true,
      '../../server/interpretation/llm-client': true,
      'sweph-wasm': true,
      '../interpretation/lint': false,
    },
  },
  {
    dir: 'src/ephemeris',
    specifiers: {
      '../../tools/corpus-gen/x': true,
      '../../server/interpretation/llm-client': true,
      'sweph-wasm': false,
      './types': false,
    },
  },
  {
    dir: 'server',
    specifiers: {
      '../tools/corpus-gen/x': true,
      './interpretation/llm-client': false,
      'sweph-wasm': true,
    },
  },
];

function slug(specifier: string): string {
  return specifier.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '');
}

interface Case {
  readonly file: string;
  readonly label: string;
  readonly expectReported: boolean;
}

const CASES: Case[] = [];
const FILES = new Map<string, string>();
for (const area of AREAS) {
  for (const [specifier, expectReported] of Object.entries(area.specifiers)) {
    for (const form of FORMS) {
      const file = `${area.dir}/${form.name}--${slug(specifier)}.ts`;
      FILES.set(file, form.body(specifier));
      CASES.push({ file, label: `${area.dir}: ${form.name} import of ${specifier}`, expectReported });
    }
  }
}

interface Diagnostic {
  readonly filename: string;
}

let dir = '';
const reported = new Set<string>();

beforeAll(() => {
  const real = JSON.parse(readFileSync(resolve('.oxlintrc.json'), 'utf8')) as {
    overrides: { rules?: Record<string, unknown> }[];
  };
  const overrides = real.overrides.filter((o) => o.rules !== undefined && 'no-restricted-imports' in o.rules);
  dir = mkdtempSync(join(tmpdir(), 'oxlint-import-boundaries-'));
  for (const [file, content] of FILES) {
    const path = join(dir, file);
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, content);
  }
  writeFileSync(join(dir, 'oxlintrc.json'), JSON.stringify({ categories: { correctness: 'off' }, overrides }));
  const result = spawnSync(
    process.execPath,
    [resolve('node_modules/oxlint/bin/oxlint'), '-c', join(dir, 'oxlintrc.json'), '--format', 'json', dir],
    { encoding: 'utf8', cwd: dir },
  );
  const parsed = JSON.parse(result.stdout) as { diagnostics: Diagnostic[] };
  // oxlint prints an absolute path on some platforms and a cwd-relative one on others (CI on Linux),
  // so match each diagnostic to its fixture by the unique fixture path suffix, never by slicing the temp dir.
  const filenames = parsed.diagnostics.map((d) => d.filename.replaceAll('\\', '/'));
  for (const file of FILES.keys()) {
    if (filenames.some((name) => name === file || name.endsWith(`/${file}`))) reported.add(file);
  }
}, 60_000);

afterAll(() => {
  if (dir !== '') rmSync(dir, { recursive: true, force: true });
});

describe('oxlint import boundaries (#2096)', () => {
  it('lints every fixture in the temp config', () => {
    expect(reported.size).toBeGreaterThan(0);
  });

  for (const testCase of CASES) {
    it(`${testCase.expectReported ? 'reports' : 'allows'} ${testCase.label}`, () => {
      expect(reported.has(testCase.file)).toBe(testCase.expectReported);
    });
  }
});
