import { describe, expect, it } from 'vitest';
import { standaloneSvg } from '../src/chart/standalone-svg.js';
import { renderMultiWheelSvg } from '../src/chart/multi-wheel.js';
import type { HousePositions } from '../src/ephemeris/types.js';

describe('standaloneSvg (#67)', () => {
  it('inserts a style element right after the opening svg tag', () => {
    const input =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle class="wheel-ring-outer" /></svg>';
    const result = standaloneSvg(input);
    expect(result.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><style>')).toBe(true);
    expect(result.endsWith('<circle class="wheel-ring-outer" /></svg>')).toBe(true);
  });

  it('covers every class the renderers in this directory actually emit', () => {
    const result = standaloneSvg('<svg><g /></svg>');
    for (const className of [
      'wheel-ring-outer',
      'wheel-ring-inner',
      'chart-multiwheel-ring',
      'wheel-sign-boundary',
      'wheel-tick-major',
      'wheel-tick-minor',
      'chart-multiwheel-cusp',
      'chart-multiwheel-cusp-angle',
      'chart-glyph',
      'glyph-fill',
      'chart-glyph-leader',
      'chart-aspect',
      'chart-aspect-applying',
      'chart-cross-aspect',
      'chart-multiwheel-legend-swatch',
      'wheel-ring-zodiac',
      'wheel-ring-aspect',
      'wheel-tick-medium',
      'chart-sign-glyph',
      'chart-house-number',
      'chart-degree-label',
      'chart-multiwheel-axis',
      'chart-multiwheel-legend-label',
      'chart-sheet-title',
      'chart-sheet-meta',
      'chart-panel-heading',
      'chart-panel-rule',
      'chart-matrix-cell',
      'chart-matrix-diagonal',
      'chart-matrix-label',
      'chart-matrix-orb',
      'chart-aspect-glyph',
      'chart-emphasis-cell',
      'chart-emphasis-total',
      'chart-strip-axis',
      'chart-strip-tick',
      'chart-strip-tick-major',
      'chart-strip-label',
    ]) {
      expect(result).toContain(className);
    }
  });

  it('gives a second/third ring its own colour, matching app.css (#448)', () => {
    const result = standaloneSvg('<svg><g /></svg>');
    expect(result).toContain('.chart-multiwheel-ring-1.chart-multiwheel-cusp-angle');
    expect(result).toContain('.chart-multiwheel-ring-2.chart-multiwheel-cusp-angle');
    expect(result).toContain('.chart-multiwheel-ring-1.chart-multiwheel-legend-swatch');
    expect(result).toContain('.chart-multiwheel-ring-2.chart-multiwheel-legend-swatch');
    expect(result).toContain('.chart-cross-aspect');
  });

  it('has a non-colour CSS rule for each of the exact and indeterminate aspect states (#2087)', () => {
    const result = standaloneSvg('<svg><g /></svg>');
    expect(result).toContain('.chart-aspect.chart-aspect-exact');
    expect(result).toContain('.chart-aspect.chart-aspect-indeterminate');
  });

  it('is well-formed enough to still be exactly one svg document', () => {
    const result = standaloneSvg('<svg viewBox="0 0 1 1"></svg>');
    expect(result.match(/<svg/g)).toHaveLength(1);
    expect(result.match(/<\/svg>/g)).toHaveLength(1);
  });

  it('carries the AC, DC, MC and IC axis labels of the wheel, never ASC or DSC (#1649)', () => {
    const houses: HousePositions = {
      cusps: [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 0],
      ascendant: 0,
      midheaven: 270,
      armc: 0,
      vertex: 0,
      equatorialAscendant: 0,
      coAscendantKoch: 0,
      coAscendantMunkasey: 0,
      polarAscendant: 0,
      system: 'A',
    };
    const svg = standaloneSvg(
      renderMultiWheelSvg([{ label: 'Natal', houses, bodies: [{ body: 1, key: 'sun', longitude: 10 }] }]),
    );
    for (const label of ['AC', 'DC', 'MC', 'IC']) expect(svg).toContain(`>${label}<`);
    expect(svg).not.toContain('>ASC<');
    expect(svg).not.toContain('>DSC<');
  });
});
