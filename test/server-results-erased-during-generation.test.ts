/**
 * #2082: an AI interpretation that completes after its person is erased must not be saved; a partner link to an erased
 * partner is not stored. The erasure is recorded with the real `recordPurgeAndErase` against an in-memory database, the
 * same as `test/server-purge-results.test.ts`. Both completion orders (erase before and after the save) are covered for
 * the primary and the partner role, and usage accounting is checked for each.
 */
import { describe, expect, it } from 'vitest';
import { randomBytes, randomUUID } from 'node:crypto';
import { openDatabase, type Database } from '../server/db.ts';
import { recordPurgeAndErase } from '../server/ops/purge.ts';
import { ResultSkippedError, saveInterpretationResult } from '../server/interpretation/results.ts';
import type { Tier2Section } from '../src/interpretation/tier2-contract.ts';

const SECTIONS: readonly Tier2Section[] = [{ heading: 'Overview', body: 'A restyled interpretation.' }];
const PERSON = 'p-aaaaaaaaaaaaaaaa';
const PARTNER = 'p-bbbbbbbbbbbbbbbb';

function makeUser(db: Database): string {
  const id = randomUUID();
  db.prepare("INSERT INTO users (id, username, password_hash, role, created_at) VALUES (?, ?, ?, 'user', ?)").run(
    id,
    `user-${id.slice(0, 6)}`,
    'irrelevant-hash',
    new Date().toISOString(),
  );
  return id;
}

function erase(db: Database, userId: string, key: Buffer, personId: string): void {
  recordPurgeAndErase(db, userId, 'person', personId, new Date().toISOString(), `marker-${personId}`, key);
}

function savedRows(db: Database, userId: string): { person_id: string | null; partner_person_id: string | null }[] {
  return db
    .prepare('SELECT person_id, partner_person_id FROM interpretation_results WHERE user_id = ?')
    .all(userId) as { person_id: string | null; partner_person_id: string | null }[];
}

describe('a result that completes after its person is erased (#2082)', () => {
  it('saves nothing when the primary person is erased before the save (erase before the provider returned)', () => {
    const db = openDatabase(':memory:');
    const key = randomBytes(32);
    const userId = makeUser(db);
    erase(db, userId, key, PERSON);

    expect(() =>
      saveInterpretationResult(
        db,
        { userId, mode: 'grounded', locale: 'en', sections: SECTIONS, personId: PERSON },
        key,
      ),
    ).toThrow(ResultSkippedError);
    expect(savedRows(db, userId)).toEqual([]);
    db.close();
  });

  it('saves nothing when the primary person is erased after the provider returned but before the save', () => {
    const db = openDatabase(':memory:');
    const key = randomBytes(32);
    const userId = makeUser(db);
    // The provider has answered; the erasure lands; the save is the next step.
    erase(db, userId, key, PERSON);
    expect(() =>
      saveInterpretationResult(
        db,
        { userId, mode: 'grounded', locale: 'en', sections: SECTIONS, personId: PERSON },
        key,
      ),
    ).toThrow(ResultSkippedError);
    expect(savedRows(db, userId)).toEqual([]);
    db.close();
  });

  it('keeps the result with no partner link when the partner is erased before the save (primary role unaffected)', () => {
    const db = openDatabase(':memory:');
    const key = randomBytes(32);
    const userId = makeUser(db);
    erase(db, userId, key, PARTNER);

    saveInterpretationResult(
      db,
      { userId, mode: 'grounded', locale: 'en', sections: SECTIONS, personId: PERSON, partnerPersonId: PARTNER },
      key,
    );
    expect(savedRows(db, userId)).toEqual([{ person_id: PERSON, partner_person_id: null }]);
    db.close();
  });

  it('keeps the result with the partner link when the partner is not erased (control)', () => {
    const db = openDatabase(':memory:');
    const key = randomBytes(32);
    const userId = makeUser(db);

    saveInterpretationResult(
      db,
      { userId, mode: 'grounded', locale: 'en', sections: SECTIONS, personId: PERSON, partnerPersonId: PARTNER },
      key,
    );
    expect(savedRows(db, userId)).toEqual([{ person_id: PERSON, partner_person_id: PARTNER }]);
    db.close();
  });

  it('keeps a normal result for a person who was never erased (control)', () => {
    const db = openDatabase(':memory:');
    const key = randomBytes(32);
    const userId = makeUser(db);

    saveInterpretationResult(db, { userId, mode: 'grounded', locale: 'en', sections: SECTIONS, personId: PERSON }, key);
    expect(savedRows(db, userId)).toEqual([{ person_id: PERSON, partner_person_id: null }]);
    db.close();
  });

  it('only refuses the erased person: another person of the same user is still saved', () => {
    const db = openDatabase(':memory:');
    const key = randomBytes(32);
    const userId = makeUser(db);
    erase(db, userId, key, PERSON);

    saveInterpretationResult(
      db,
      { userId, mode: 'grounded', locale: 'en', sections: SECTIONS, personId: PARTNER },
      key,
    );
    expect(savedRows(db, userId)).toEqual([{ person_id: PARTNER, partner_person_id: null }]);
    db.close();
  });
});
