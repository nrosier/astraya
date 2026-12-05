// @vitest-environment jsdom
/**
 * A note too large to sync is refused at save (#2255).
 *
 * The check measures the op as the sync engine sends it, against the relay's row limit, so 50,000 emoji (within the
 * 50,000-character limit, over the row) are refused while 50,000 CJK characters are saved. Real store, real fold.
 */
import 'fake-indexeddb/auto';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { MAX_ROW_BYTES } from '../server/ops/routes.js';
import {
  NOTE_MAX_CHARACTERS,
  NoteRefusedError,
  assertNoteSyncable,
  isNoteMutationTooLargeToSync,
  birthNoteRevision,
  consultationNoteRevision,
} from '../src/store/notes.js';
import { encodedBytes, isTooLargeToSync, PUSH_BATCH_MAX_BYTES, toWire } from '../src/store/op-wire.js';
import { openStore, type Store } from '../src/store/store.js';
import { PUSH_BATCH_MAX_BYTES as ENGINE_LIMIT } from '../src/sync/engine.js';
import { setLocale } from '../src/ui/locale.js';
import { noteSaveLine } from '../src/ui/note-save-line.js';
import { NoteSaveStatus } from '../src/ui/NoteSaveStatus.js';
import { noteSaveMessages } from '../src/ui/note-save.messages.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PERSON = 'p-1';
const CJK = '漢'.repeat(NOTE_MAX_CHARACTERS);
const EMOJI = '😀'.repeat(NOTE_MAX_CHARACTERS);

let counter = 0;
const stores: Store[] = [];
async function open(): Promise<Store> {
  counter += 1;
  let millis = 1_700_000_000_000;
  const store = await openStore({
    name: `astraya-note-size-test-${String(counter)}`,
    now: () => {
      millis += 1000;
      return millis;
    },
  });
  stores.push(store);
  return store;
}

const roots: Root[] = [];
afterEach(() => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  setLocale('en');
  for (const store of stores.splice(0)) store.close();
});

function renderStatus(error: 'too-long' | 'too-large-to-sync'): string {
  const container = document.createElement('div');
  const root = createRoot(container);
  roots.push(root);
  act(() => {
    root.render(<NoteSaveStatus state={{ phase: 'error', error }} />);
  });
  return container.textContent;
}

describe('a note too large to sync (#2255)', () => {
  it('saves a 50,000-character CJK note: it fits under the row limit', async () => {
    const store = await open();
    await store.mutate([birthNoteRevision(PERSON, 'r-cjk', CJK, [])]);
    expect(store.state.birthNotes.get(PERSON)?.content).toBe(CJK);
  });

  it('refuses a 50,000-character emoji note in store.mutate, for every writer, and stores nothing', async () => {
    const store = await open();
    const before = store.head();
    const error: unknown = await store
      .mutate([consultationNoteRevision(PERSON, 'n-1', 'n-1', EMOJI, [])])
      .catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(NoteRefusedError);
    expect((error as NoteRefusedError).refusal).toBe('too-large-to-sync');
    expect(store.head()).toBe(before);
    expect(store.state.consultationNotes.has(PERSON)).toBe(false);
    expect(store.outgoing()).toEqual([]);
  });

  it('an import-style batch with an over-limit emoji note is refused whole: no record of it is written', async () => {
    const store = await open();
    const before = store.head();
    await expect(
      store.mutate([
        { entity: 'person', entityId: PERSON, field: 'displayName', value: 'Ada' },
        birthNoteRevision(PERSON, 'r-emoji', EMOJI, []),
      ]),
    ).rejects.toMatchObject({ refusal: 'too-large-to-sync' });
    expect(store.head()).toBe(before);
    expect(store.state.people.has(PERSON)).toBe(false);
    expect(store.state.birthNotes.has(PERSON)).toBe(false);
  });

  it('passes a 50,000-character CJK note and a short note through the guard', async () => {
    const store = await open();
    expect(() => {
      assertNoteSyncable(birthNoteRevision(PERSON, 'r-cjk', CJK, []), store.deviceId);
      assertNoteSyncable(birthNoteRevision(PERSON, 'r-short', 'hello', []), store.deviceId);
    }).not.toThrow();
  });

  it('shows the approved English message for the byte refusal', () => {
    expect(renderStatus('too-large-to-sync')).toBe(
      'Could not save: this note is too large to sync. Shorten it, or remove some emoji. Your text is kept on this device.',
    );
  });

  it('shows the approved Dutch message for the same refusal in nl', () => {
    setLocale('nl');
    expect(renderStatus('too-large-to-sync')).toBe(
      'Opslaan is niet gelukt: deze notitie is te groot om te synchroniseren. Maak hem korter, of verwijder een paar emoji. Je tekst blijft op dit apparaat bewaard.',
    );
    expect(noteSaveMessages.nl.tooLargeToSync).not.toBe(noteSaveMessages.en.tooLargeToSync);
  });

  it('keeps the character message for the character case', () => {
    expect(renderStatus('too-long')).toBe(
      'Could not save: a note can hold up to 50,000 characters. Your text is kept on this device.',
    );
    expect(noteSaveLine({ phase: 'error', error: 'too-long' }, true)).toBe('tooLong');
    expect(noteSaveLine({ phase: 'error', error: 'too-large-to-sync' }, true)).toBe('tooLargeToSync');
  });

  it('measures the same bytes the engine pushes and the relay limits', async () => {
    const store = await open();
    await store.mutate([birthNoteRevision(PERSON, 'r-cjk', CJK, [])]);
    const [record] = store.outgoing();
    if (record === undefined) throw new Error('no outgoing record');
    const wire = toWire(record);
    // The engine's own encoding of this op, and the relay's: UTF-8 length of the op's JSON.
    const relayBytes = Buffer.byteLength(JSON.stringify(wire));
    expect(encodedBytes(wire)).toBe(relayBytes);
    expect(isTooLargeToSync(record)).toBe(relayBytes > MAX_ROW_BYTES);
    // The UI guard's measure on the same note agrees with the stored record's.
    expect(isNoteMutationTooLargeToSync(birthNoteRevision(PERSON, 'r-cjk', CJK, []), store.deviceId)).toBe(false);
    expect(relayBytes).toBeLessThanOrEqual(MAX_ROW_BYTES);
    expect(PUSH_BATCH_MAX_BYTES).toBe(MAX_ROW_BYTES);
    expect(ENGINE_LIMIT).toBe(PUSH_BATCH_MAX_BYTES);
  });
});
