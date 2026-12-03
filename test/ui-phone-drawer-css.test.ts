/**
 * The phone navigation drawer (#2125, owner verdict 2026-12-03): the grouped, full-width, 44px rows with a fixed 20px
 * icon box, the accent active row, the person pill that reads as a control, and the version footer inside the drawer.
 * Reads the stylesheet as text, so no DOM is needed; the rendered geometry is measured by `e2e/phone-drawer.spec.ts`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(import.meta.dirname, '..', 'src', 'ui', 'app.css'), 'utf8');

/** The `@media (max-width: 63.99rem)` block that opens with the drawer comment, up to its closing brace. */
const start = css.indexOf('The phone navigation drawer (#2125');
const drawer = css.slice(css.indexOf('@media (max-width: 63.99rem)', start), css.indexOf('\n}\n', start));

describe('the phone navigation drawer (#2125)', () => {
  it('names the owner pixel values once, inside the phone breakpoint only', () => {
    expect(start).toBeGreaterThan(-1);
    for (const line of [
      '--drawer-inset: 8px;',
      '--drawer-icon-size: 20px;',
      '--drawer-item-gap: 12px;',
      '--drawer-row-height: 44px;',
      '--drawer-row-radius: 8px;',
    ]) {
      expect(drawer).toContain(line);
      expect(css.split(line)).toHaveLength(2);
    }
  });

  it('lays each row out as a flex row with a centred 12px gap, 44px minimum and an 8px radius', () => {
    expect(drawer).toMatch(
      /\.rail-nav-item \.app-nav-item \{[^}]*display: flex;[^}]*align-items: center;[^}]*gap: var\(--drawer-item-gap\);[^}]*width: 100%;[^}]*min-height: var\(--drawer-row-height\);[^}]*border-radius: var\(--drawer-row-radius\);/,
    );
  });

  it('puts every icon in a fixed 20px grid box with one stroke weight', () => {
    expect(css).toMatch(/\.rail-nav-icon \{[^}]*display: grid;[^}]*flex: 0 0 auto;[^}]*place-items: center;/);
    expect(drawer).toMatch(
      /\.rail-nav-icon \{[^}]*width: var\(--drawer-icon-size\);[^}]*height: var\(--drawer-icon-size\);/,
    );
    expect(drawer).toMatch(/\.rail-nav-icon svg \{[^}]*stroke-width: 1\.5;/);
  });

  it('draws the active row with an accent tint, accent text and a left bar', () => {
    expect(drawer).toMatch(
      /\.app-nav-item\.active \{[^}]*background: color-mix\(in oklab, var\(--accent\) 16%, var\(--surface\)\);[^}]*color: var\(--accent\);[^}]*box-shadow: inset 3px 0 0 var\(--accent\);/,
    );
  });

  it('separates the groups with a hairline and shows the person pill as a control with a chevron', () => {
    expect(drawer).toMatch(
      /\.app-nav-section \+ \.app-nav-section \{[^}]*border-top: var\(--border-hairline\) solid var\(--line\);/,
    );
    expect(drawer).toMatch(
      /\.app-nav-person \{[^}]*border: var\(--border-hairline\) solid var\(--line\);[^}]*background: var\(--surface\);/,
    );
    expect(drawer).toContain('.app-nav-person::after');
  });

  it('moves the version footer from the header to the foot of the open drawer', () => {
    expect(css).toMatch(/\.app-header > \.sidebar-footer \{\s*display: none;/);
    expect(drawer).toMatch(/\.app-nav > \.sidebar-footer \{/);
  });
});
