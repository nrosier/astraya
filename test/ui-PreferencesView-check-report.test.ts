/**
 * The four-outcome wording of the Preferences check summary (#2132, D4), in both locales.
 */
import { describe, expect, it } from 'vitest';
import { preferencesViewMessages } from '../src/ui/PreferencesView.messages.js';

describe('checkReportResult and checkReportStaged (#2132)', () => {
  it('words each of the four outcomes in English and Dutch, naming the differing table', () => {
    const { en, nl } = preferencesViewMessages;
    expect(en.checkReportResult({ kind: 'verified' }, false)).toBe('Natal calculation and exported tables verified.');
    expect(en.checkReportResult({ kind: 'verified' }, true)).toBe('Technique calculation verified.');
    expect(
      en.checkReportResult(
        { kind: 'changed', differences: [{ field: 'swephVersion', recorded: 'a', current: 'b' }] },
        false,
      ),
    ).toBe('changed: ephemeris engine version.');
    expect(en.checkReportResult({ kind: 'tables-differ', tables: ['natalChart', 'harmonicCharts'] }, false)).toBe(
      'tables differ: natal chart, harmonic charts.',
    );
    expect(en.checkReportResult({ kind: 'unchecked' }, false)).toBe('unchecked: nothing recorded to compare.');
    expect(nl.checkReportResult({ kind: 'tables-differ', tables: ['natalChart'] }, false)).toBe(
      'tabellen verschillen: geboortehoroscoop.',
    );
    expect(nl.checkReportResult({ kind: 'unchecked' }, false)).toBe(
      'niet gecontroleerd: niets vastgelegd om te vergelijken.',
    );
  });

  it('the summary counts the four outcomes and says the tables were compared exactly', () => {
    expect(preferencesViewMessages.en.checkReportStaged(3, 1, 2, 4)).toContain(
      '3 verified, 1 changed, 2 with tables that differ, 4 unchecked.',
    );
    expect(preferencesViewMessages.en.checkReportStaged(1, 0, 0, 0)).toContain('compared exactly');
    expect(preferencesViewMessages.nl.checkReportStaged(3, 1, 2, 4)).toContain(
      '3 geverifieerd, 1 gewijzigd, 2 met tabellen die verschillen, 4 niet gecontroleerd.',
    );
  });
});
