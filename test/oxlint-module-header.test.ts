/**
 * Fixture tests for the `local/require-module-header` oxlint rule (#2130).
 *
 * The rule (oxlint-plugins.js) requires a `/** ... *\/` block carrying `@module`, `@purpose`,
 * `@conventions` and `@exports`, each followed by text, before the first import or statement.
 * Fixtures are written to a temp dir and linted once through the installed oxlint binary with
 * only this rule enabled; diagnostics are then grouped by file name.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const FULL_HEADER = `/**
 * @module fixture/full
 * @purpose Fixture purpose.
 * @conventions Fixture conventions.
 * @exports value
 */
`;

const FIXTURES: Readonly<Record<string, string>> = {
  'full.ts': `${FULL_HEADER}import { x } from './x';\nexport const value = x;\n`,
  'prose-then-header.ts': `/**\n * Some descriptive prose about this file.\n */\n${FULL_HEADER}import { x } from './x';\nexport const value = x;\n`,
  'no-header.ts': `export const value = 1;\n`,
  'missing-exports.ts': `/**\n * @module fixture/missing-exports\n * @purpose Fixture purpose.\n * @conventions Fixture conventions.\n */\nexport const value = 1;\n`,
  'empty-purpose.ts': `/**\n * @module fixture/empty-purpose\n * @purpose\n * @conventions Fixture conventions.\n * @exports value\n */\nexport const value = 1;\n`,
  'header-after-import.ts': `import { x } from './x';\n\n${FULL_HEADER}export const value = x;\n`,
  'line-comment-only.ts': `// @module fixture/line-comment\n// @purpose Fixture purpose.\nexport const value = 1;\n`,
  'type-only.ts': `${FULL_HEADER}export interface X {}\n`,
};

interface Diagnostic {
  readonly message: string;
  readonly filename: string;
}

let dir = '';
let byFile: Map<string, readonly string[]>;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'oxlint-module-header-'));
  const src = join(dir, 'src');
  mkdirSync(src);
  const files = Object.entries(FIXTURES).map(([name, content]) => {
    const path = join(src, name);
    writeFileSync(path, content);
    return path;
  });
  const cfg = join(dir, 'oxlintrc.json');
  writeFileSync(
    cfg,
    JSON.stringify({
      jsPlugins: [resolve('oxlint-plugins.js')],
      categories: { correctness: 'off' },
      rules: { 'local/require-module-header': 'error' },
    }),
  );
  const result = spawnSync(
    process.execPath,
    [resolve('node_modules/oxlint/bin/oxlint'), '-c', cfg, '--format', 'json', ...files],
    { encoding: 'utf8' },
  );
  const parsed = JSON.parse(result.stdout) as { diagnostics: Diagnostic[] };
  byFile = new Map();
  for (const d of parsed.diagnostics) {
    const name = d.filename.split(/[\\/]/).pop() ?? d.filename;
    byFile.set(name, [...(byFile.get(name) ?? []), d.message]);
  }
}, 60_000);

afterAll(() => {
  if (dir !== '') rmSync(dir, { recursive: true, force: true });
});

describe('local/require-module-header', () => {
  it('accepts a full header before code', () => {
    expect(byFile.get('full.ts') ?? []).toEqual([]);
  });

  it('accepts prose before the full header', () => {
    expect(byFile.get('prose-then-header.ts') ?? []).toEqual([]);
  });

  it('reports a file with no header', () => {
    const messages = byFile.get('no-header.ts') ?? [];
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('Missing @module');
  });

  it('reports a missing @exports tag', () => {
    const messages = byFile.get('missing-exports.ts') ?? [];
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('@exports');
  });

  it('reports a @purpose tag with no text', () => {
    const messages = byFile.get('empty-purpose.ts') ?? [];
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('@purpose');
  });

  it('reports a header placed after an import', () => {
    const messages = byFile.get('header-after-import.ts') ?? [];
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('before the first import');
  });

  it('ignores @module in a line comment', () => {
    const messages = byFile.get('line-comment-only.ts') ?? [];
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('Missing');
  });

  it('accepts a type-only file with a full header', () => {
    expect(byFile.get('type-only.ts') ?? []).toEqual([]);
  });
});
