/**
 * Guards the type scale in src/ui/app.css (#1352): a literal font-size within
 * 0.01rem of a --text-* token must use the token, and any other rem literal in
 * the migrated set (0.8rem, 0.875rem, 0.9rem) must carry an explanatory comment.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/ui/app.css', import.meta.url), 'utf8');
const lines = css.split('\n');

const tokens = new Map<string, number>();
for (const line of lines) {
  const m = /^\s*--(text-(?:xs|sm|base|lg|xl|2xl)):\s*([\d.]+)rem;/.exec(line);
  if (m?.[1] && m[2]) tokens.set(m[1], Number(m[2]));
}

const MIGRATED = new Set([0.8, 0.875, 0.9]);
const TOLERANCE = 0.01 + 1e-9;

interface Literal {
  line: number;
  text: string;
  rem: number;
}

const literals: Literal[] = [];
lines.forEach((text, i) => {
  const m = /font-size:\s*([\d.]+)rem\b/.exec(text);
  if (m?.[1] && MIGRATED.has(Number(m[1]))) {
    literals.push({ line: i + 1, text, rem: Number(m[1]) });
  }
});

describe('type-scale tokens in app.css', () => {
  it('finds the token definitions', () => {
    expect(tokens.get('text-xs')).toBe(0.79);
    expect(tokens.get('text-sm')).toBe(0.889);
  });

  it('has no literal within 0.01rem of a token', () => {
    const drift = literals.filter((l) => [...tokens.values()].some((v) => Math.abs(v - l.rem) <= TOLERANCE));
    expect(drift.map((l) => `${String(l.line)}: ${l.text.trim()}`)).toEqual([]);
  });

  it('comments every remaining literal in the migrated set', () => {
    const bare = literals.filter((l) => !/\/\*.+\*\//.test(l.text));
    expect(bare.map((l) => `${String(l.line)}: ${l.text.trim()}`)).toEqual([]);
  });
});

describe('no literal 0.875rem or 0.9rem in app.css (#1352, owner decision 2026-11-12)', () => {
  it('uses the type tokens everywhere outside the token block', () => {
    const offenders = lines
      .map((text, i) => ({ line: i + 1, text }))
      .filter((l) => /(?<![\d.])(?:0\.875|0\.9)rem\b/.test(l.text) && !/^\s*--text-[\w-]+:/.test(l.text));
    expect(offenders.map((l) => `${String(l.line)}: ${l.text.trim()}`)).toEqual([]);
  });

  it('defines --text-sm-compact as 0.875rem', () => {
    expect(css).toMatch(/^\s*--text-sm-compact:\s*0\.875rem;/m);
  });
});

describe('no literal font-size outside the recorded exceptions (#2118)', () => {
  const ALLOWED = new Set(['87.5%', '0', '0.875em', '44px', '78px', '0.65rem']);

  it('keeps only the recorded literals', () => {
    const offenders = lines
      .map((text, i) => ({ line: i + 1, text }))
      .filter((l) => {
        const m = /font-size:\s*(-?[\d.]+(?:rem|em|px|%)?)\s*[;}]/.exec(l.text);
        return m?.[1] !== undefined && !ALLOWED.has(m[1]);
      });
    expect(offenders.map((l) => `${String(l.line)}: ${l.text.trim()}`)).toEqual([]);
  });
});

describe('heading and backdrop tokens (#2118)', () => {
  it('uses --backdrop for the command palette backdrop', () => {
    expect(css).toMatch(/\.command-palette::backdrop\s*\{[^}]*background:\s*var\(--backdrop\);/);
  });

  it('has no .transit-filter-heading rule', () => {
    expect(css).not.toContain('transit-filter-heading');
  });

  it('sizes the global h1 with --text-display', () => {
    expect(css).toMatch(/^h1\s*\{[^}]*font-size:\s*var\(--text-display\);/m);
  });
});
