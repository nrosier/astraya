import { describe, expect, it } from 'vitest';
import { aspectMotionPresentation, aspectMotionPresentationOf } from '../src/ui/aspect-motion.js';

const LABELS = {
  applying: 'Applying',
  separating: 'Separating',
  exact: 'Exact',
  indeterminate: 'Indeterminate',
} as const;

const ALLOWED = Object.values(LABELS);

describe('aspectMotionPresentation (#2087)', () => {
  it('returns the exact label and modifier for an exact aspect', () => {
    expect(aspectMotionPresentation('exact', LABELS)).toEqual({ label: 'Exact', modifier: 'exact' });
  });

  it('returns the indeterminate label and modifier for an indeterminate aspect', () => {
    expect(aspectMotionPresentation('indeterminate', LABELS)).toEqual({
      label: 'Indeterminate',
      modifier: 'indeterminate',
    });
  });

  it('returns the applying and separating labels and modifiers', () => {
    expect(aspectMotionPresentation('applying', LABELS)).toEqual({ label: 'Applying', modifier: 'applying' });
    expect(aspectMotionPresentation('separating', LABELS)).toEqual({ label: 'Separating', modifier: 'separating' });
  });

  it('returns only label text that was passed in, never a hardcoded word', () => {
    const custom = { applying: 'A1', separating: 'S1', exact: 'X1', indeterminate: 'Q1' };
    for (const motion of ['applying', 'separating', 'exact', 'indeterminate'] as const) {
      expect(aspectMotionPresentation(motion, custom).label).toBe(custom[motion]);
    }
    for (const motion of ['applying', 'separating', 'exact', 'indeterminate'] as const) {
      expect(ALLOWED).toContain(aspectMotionPresentation(motion, LABELS).label);
    }
  });
});

describe('aspectMotionPresentationOf (#2087 legacy shape)', () => {
  it('gives the applying label for a legacy {applying: true} aspect with no motion key', () => {
    const legacy = { applying: true };
    expect('motion' in legacy).toBe(false);
    expect(aspectMotionPresentationOf(legacy, LABELS)).toEqual({ label: 'Applying', modifier: 'applying' });
  });

  it('gives the separating label for a legacy {applying: false} aspect with no motion key', () => {
    const legacy = { applying: false };
    expect('motion' in legacy).toBe(false);
    expect(aspectMotionPresentationOf(legacy, LABELS)).toEqual({ label: 'Separating', modifier: 'separating' });
  });

  it('uses a stored motion over the boolean when one is present', () => {
    expect(aspectMotionPresentationOf({ applying: false, motion: 'exact' }, LABELS)).toEqual({
      label: 'Exact',
      modifier: 'exact',
    });
  });
});
