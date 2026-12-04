/**
 * The #2094 purge benchmark (scripts/bench-purge.mjs) builds the log it says it builds, and its single run removes
 * exactly the target person's rows. Row counts only: the timing itself is never asserted (load makes it flaky).
 */
import { describe, expect, it } from 'vitest';
import { planLog, runOnce } from '../scripts/bench-purge.mjs';

describe('purge benchmark setup (#2094)', () => {
  it('plans the stated number of rows, with the stated number belonging to the target person', () => {
    const plan = planLog(2_000, 60, 20);
    expect(plan).toHaveLength(2_000);
    expect(plan.filter((row) => row.mine)).toHaveLength(60);
    expect(plan.filter((row) => row.mine && row.entityId !== 'person-target')).toHaveLength(0);
    expect(new Set(plan.filter((row) => row.mine).map((row) => row.entity))).toEqual(
      new Set(['person', 'birthNote', 'consultationNote']),
    );
  });

  it('erases exactly the target rows and decrypts every row once', () => {
    const run = runOnce(1_000, 30);
    expect(run.removed).toBe(30);
    expect(run.before).toBe(1_003);
    expect(run.after).toBe(973);
    expect(run.decrypted).toBe(1_003);
  });
});
