/**
 * Safe-area inset checks (#2125): text checks on `index.html` and `src/ui/app.css`, no DOM.
 * Chromium cannot emulate insets, so these pin the declarations; the iOS check is the owner's.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '..');
const html = readFileSync(resolve(root, 'index.html'), 'utf8');
const css = readFileSync(resolve(root, 'src/ui/app.css'), 'utf8');

/** The body of the first rule whose selector line is exactly `selector {` at the given indent. */
function ruleBody(selector: string, indent = ''): string {
  const start = css.indexOf(`\n${indent}${selector} {\n`);
  expect(start, `rule ${selector} exists`).toBeGreaterThan(-1);
  const end = css.indexOf(`\n${indent}}\n`, start);
  return css.slice(start, end);
}

describe('safe-area insets (#2125)', () => {
  it('index.html opts into viewport-fit=cover', () => {
    expect(html).toMatch(/<meta name="viewport" content="[^"]*viewport-fit=cover[^"]*"/);
  });

  it('the sticky header pads with the top, left and right insets', () => {
    const body = ruleBody('.app-header');
    expect(body).toContain('env(safe-area-inset-top)');
    expect(body).toContain('env(safe-area-inset-right)');
    expect(body).toContain('env(safe-area-inset-left)');
  });

  it('the rail pads with the top and left insets', () => {
    const at = css.indexOf('padding-top: calc(var(--space-4) + env(safe-area-inset-top));');
    expect(at).toBeGreaterThan(-1);
    expect(css.slice(at, at + 200)).toContain('padding-left: calc(var(--space-4) + env(safe-area-inset-left));');
    expect(ruleBody('.workspace-main', '  ')).toContain('padding-right: env(safe-area-inset-right);');
  });

  it('the phone nav pads with the side insets', () => {
    const body = ruleBody('.app-nav', '  ');
    expect(body).toContain('env(safe-area-inset-left)');
    expect(body).toContain('env(safe-area-inset-right)');
  });

  it('the PDF bar and phone sheets keep their bottom insets', () => {
    const bar = ruleBody('.pdf-builder .pdf-build-actions', '  ');
    expect(bar).toContain('env(safe-area-inset-bottom)');
    expect(bar).toContain('env(safe-area-inset-left)');
    expect(bar).toContain('env(safe-area-inset-right)');
    expect(css).toContain('padding-bottom: calc(var(--space-2) + env(safe-area-inset-bottom));');
    const sheet = ruleBody('.primitive-pill-select-card', '  ');
    expect(sheet).toContain('padding-bottom: calc(var(--space-4) + env(safe-area-inset-bottom));');
    expect(sheet).toContain('env(safe-area-inset-left)');
    expect(sheet).toContain('env(safe-area-inset-right)');
  });
});
