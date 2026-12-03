/**
 * Content checks for `PreferencesView.messages.ts`'s restore strings (#587) that key-parity and
 * compile-time checks (`test/i18n-messages.test.ts`, `nl: typeof en`) can't catch: whether the
 * actual wording is right, not just whether both locales have the same keys and shapes.
 */
import { describe, expect, it } from 'vitest';
import { preferencesViewMessages } from '../src/ui/PreferencesView.messages.js';

describe('restoreConfirm/restoreApplied pluralization', () => {
  it('English: "person" for one, "people" for more than one', () => {
    expect(preferencesViewMessages.en.restoreConfirm(1, 0, 0)).toMatch(/1 new person\b/);
    expect(preferencesViewMessages.en.restoreConfirm(2, 0, 0)).toMatch(/2 new people\b/);
    expect(preferencesViewMessages.en.restoreConfirm(0, 1, 0)).toMatch(/1 existing person\b/);
    expect(preferencesViewMessages.en.restoreConfirm(0, 2, 0)).toMatch(/2 existing people\b/);
  });

  it('Dutch: "persoon" for one, "personen" for more than one', () => {
    expect(preferencesViewMessages.nl.restoreConfirm(1, 0, 0)).toMatch(/1 nieuwe persoon\b/);
    expect(preferencesViewMessages.nl.restoreConfirm(2, 0, 0)).toMatch(/2 nieuwe personen\b/);
    expect(preferencesViewMessages.nl.restoreConfirm(0, 1, 0)).toMatch(/1 bestaande persoon\b/);
    expect(preferencesViewMessages.nl.restoreConfirm(0, 2, 0)).toMatch(/2 bestaande personen\b/);
  });

  it('a nonzero deletedLocallyCount both folds into the "existing" count and names itself', () => {
    const text = preferencesViewMessages.en.restoreConfirm(0, 1, 1);
    expect(text).toMatch(/2 existing people\b/); // updated + deletedLocally
    expect(text).toContain('deleted on this device');
  });
});

describe('checkResult states the natal verification and that tables were not compared (#2098)', () => {
  const outcomes = [
    { kind: 'verified' },
    { kind: 'inconsistent' },
    { kind: 'changed', differences: [] },
    { kind: 'error', message: 'boom' },
    { kind: 'no-artifact' },
  ] as const;

  it('English: a verified natal calculation is stated, and the exported tables are said not to be compared', () => {
    expect(preferencesViewMessages.en.checkResult({ kind: 'verified' })).toBe(
      'Natal calculation verified. Exported chart tables not compared.',
    );
  });

  it('Dutch: a verified natal calculation is stated, and the exported tables are said not to be compared', () => {
    expect(preferencesViewMessages.nl.checkResult({ kind: 'verified' })).toBe(
      'Geboortehoroscoop-berekening geverifieerd. Geëxporteerde horoscooptabellen niet vergeleken.',
    );
  });

  it('every outcome, in both locales, still ends with the tables-not-compared statement', () => {
    for (const outcome of outcomes) {
      expect(preferencesViewMessages.en.checkResult(outcome)).toContain('Exported chart tables not compared.');
      expect(preferencesViewMessages.nl.checkResult(outcome)).toContain(
        'Geëxporteerde horoscooptabellen niet vergeleken.',
      );
    }
  });

  it('the staged summary says only natal calculations were checked, in both locales', () => {
    expect(preferencesViewMessages.en.checkStaged(1, 0, 0, 0, 0)).toContain(
      'Only natal calculations were checked; the exported chart tables were not compared.',
    );
    expect(preferencesViewMessages.nl.checkStaged(1, 0, 0, 0, 0)).toContain(
      'Alleen geboortehoroscoop-berekeningen zijn gecontroleerd; de geëxporteerde horoscooptabellen zijn niet vergeleken.',
    );
  });
});

describe('technique rows of the calculation check (#2132)', () => {
  it('names the technique, and says a verified technique was recomputed, in both locales', () => {
    expect(preferencesViewMessages.en.checkTechniqueRow('Ada', 'solar-return')).toBe('Ada: solar return');
    expect(preferencesViewMessages.nl.checkTechniqueRow('Ada', 'solar-return')).toBe('Ada: zonneterugkeer');
    expect(preferencesViewMessages.en.checkTechniqueRow('', 'horary')).toBe('Horary judgment: horary');
    expect(preferencesViewMessages.en.checkTechniqueResult({ kind: 'verified' })).toBe(
      'Technique calculation verified.',
    );
    expect(preferencesViewMessages.nl.checkTechniqueResult({ kind: 'verified' })).toBe(
      'Techniekberekening geverifieerd.',
    );
    expect(preferencesViewMessages.en.checkTechniqueResult({ kind: 'changed', differences: [] })).toBe('changed.');
  });

  it('the staged summary names the techniques only when the file holds some', () => {
    expect(preferencesViewMessages.en.checkStaged(1, 0, 0, 0, 0, true)).toContain('technique calculations');
    expect(preferencesViewMessages.nl.checkStaged(1, 0, 0, 0, 0, true)).toContain('techniekberekeningen');
  });
});

describe('restoreStatusWord labels every status in both locales', () => {
  it('each status has its own non-English-coincidence Dutch word', () => {
    for (const status of ['new', 'updated', 'unchanged', 'deletedLocally'] as const) {
      expect(preferencesViewMessages.en.restoreStatusWord[status]).toBeTruthy();
      expect(preferencesViewMessages.nl.restoreStatusWord[status]).toBeTruthy();
      expect(preferencesViewMessages.nl.restoreStatusWord[status]).not.toBe(
        preferencesViewMessages.en.restoreStatusWord[status],
      );
    }
  });
});
