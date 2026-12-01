/**
 * #2106: at phone width (max-width 40rem) the Change filters footer has four buttons in two groups, so its groups
 * wrap and Apply stays inside the 390px sheet. The rule is scoped to the transit filter dialog; the other drawers keep
 * their nowrap footer rules. The measured fit is asserted in e2e/transit-filter-footer-fit.spec.ts.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/ui/app.css', import.meta.url), 'utf8');
const panel = readFileSync(new URL('../src/ui/TransitFilterPanel.tsx', import.meta.url), 'utf8');

const phoneBlock = /@media \(max-width: 40rem\) \{([\s\S]*?)\n\}/.exec(
  css.slice(css.indexOf('.settings-drawer-tabs-narrow {')),
);

describe('Change filters footer wraps at phone width (#2106)', () => {
  it('marks the dialog as a phone sheet and the footer has two groups', () => {
    expect(panel).toMatch(/<StagedDialog\b[^>]*?\sphoneSheet\b/s);
    expect(panel).toMatch(/dialogClassName="[^"]*\btransit-filter-dialog\b/);
    expect(panel.match(/className="settings-card-footer-group"/g)?.length).toBe(2);
  });

  it('allows the transit filter footer and its groups to wrap inside the 40rem block', () => {
    expect(phoneBlock).not.toBeNull();
    const block = phoneBlock?.[1] ?? '';
    expect(block).toMatch(
      /\.primitive-staged-dialog\.transit-filter-dialog\[data-sheet='phone'\] \.settings-card-footer,\s*\.transit-filter-dialog \.settings-card-footer-group \{\s*flex-wrap: wrap;\s*\}/,
    );
  });

  it('keeps the footer buttons on one line each (labels are not clipped, heights unchanged)', () => {
    const button = /\.settings-card-footer-group button \{([^}]*)\}/.exec(css);
    expect(button?.[1]).toContain('white-space: nowrap;');
    expect(button?.[1]).toContain('height: var(--control-height);');
  });

  it('gives the phone filter presets and orb tolerance the standard radius, scoped to the transit filter sheet (#2106)', () => {
    const block = phoneBlock?.[1] ?? '';
    expect(block).toMatch(
      /\.primitive-staged-dialog\.transit-filter-dialog\[data-sheet='phone'\] \.primitive-choice-group-segmented,\s*\.primitive-staged-dialog\.transit-filter-dialog\[data-sheet='phone'\]\s+\.primitive-choice-group-segmented\s+\.primitive-choice \{\s*border-radius: var\(--radius\);\s*\}/,
    );
    // The desktop segmented control keeps the global pill radius (the owner's desktop verdict is OK).
    const segmented = /\n\.primitive-choice-group-segmented \{([^}]*)\}/.exec(css);
    expect(segmented?.[1]).toContain('border-radius: var(--radius-full);');
    const option = /\n\.primitive-choice-group-segmented \.primitive-choice \{([^}]*)\}/.exec(css);
    expect(option?.[1]).toContain('border-radius: var(--radius-full);');
  });

  it('does not make every footer group wrap (only the transit filter dialog is scoped to wrap)', () => {
    const block = phoneBlock?.[1] ?? '';
    expect(block).not.toMatch(/^\s*\.settings-card-footer-group \{\s*flex-wrap: wrap;/m);
    expect(block).toMatch(/\.settings-card-footer-group \{\s*flex-wrap: nowrap;/);
  });
});
