/**
 * What the status line says, and why (#101).
 *
 * One rule decides everything here: the user must always be able to tell whether their data
 * exists anywhere but this device. The failure this guards against is not a missing badge —
 * it is a reassuring one. A sync that has been failing since breakfast must not look like a
 * sync that succeeded a minute ago, and a device holding the only copy of a birth record
 * must say so rather than show a tick.
 *
 * Two things it deliberately does *not* say:
 *
 * - "Offline" to a user who is not signed in. For them offline is the normal mode, not a
 *   degraded one — everything works, nothing is pending, and there is no server to be
 *   disconnected from. Announcing it would invent a problem.
 * - "Synced" while any local change is unacknowledged. A tick that means "some of your
 *   data reached the server" is worse than no tick.
 *
 * Sync itself arrives in M8. Its states are modelled now so the indicator does not have to
 * be redesigned around them later; until then the store reports `off`.
 */
/**
 * @module ui/status
 * @purpose Decides what the sync-status indicator says and why (#101): computes a Status (tone/label/detail/action) from sync/persistence/pending/quarantine state, so the user can always tell whether their data exists anywhere but this device.
 * @conventions Pure functions taking an explicit `t` of status.messages.ts's shape rather than reading locale themselves; deliberately avoids showing "Offline" to a signed-out user and avoids "Synced" while any local change is unacknowledged; a failing sync is worded by its failure kind, never by the error's own English text (#1365), and escalates tone only after staying stale past LOUD_AFTER_MS, to avoid training users to ignore transient blips.
 * @exports DroppedRows, SyncState, StatusInput, Tone, Status, ago, describeStatus
 */
import type { statusMessages } from './status.messages.js';
import type { Persistence } from '../store/persist.js';
import type { SyncErrorKind } from '../sync/engine.js';

/** Pulled rows that failed to decode and were skipped during one sync run (#320); `seqs` are the relay sequence numbers. */
export interface DroppedRows {
  readonly count: number;
  readonly seqs: readonly number[];
}

export type SyncState =
  /** Not signed in. The local store is the whole system, and that is a supported way to run. */
  | { readonly kind: 'off' }
  | { readonly kind: 'syncing'; readonly dropped?: DroppedRows }
  | { readonly kind: 'synced'; readonly at: number; readonly dropped?: DroppedRows }
  | {
      readonly kind: 'failing';
      readonly since: number;
      /** Which failure this was; the status line words it per kind (#1365). */
      readonly errorKind: SyncErrorKind | 'unknown';
      /** The error's own English text. Diagnostic only: never shown, see `errorKind`. */
      readonly message: string;
    }
  /**
   * The server's storage quota for this account is full (#919). Not retried automatically: the
   * server will keep refusing until the account changes, so the status says so instead of
   * showing a retry countdown.
   */
  | { readonly kind: 'quota'; readonly since: number };

export interface StatusInput {
  readonly online: boolean;
  readonly persistence: Persistence;
  /** Local operations no server has acknowledged. Every operation, when sync is off. */
  readonly pending: number;
  /** Local operations the server has permanently refused as clock-skewed (#312) — will not retry. */
  readonly quarantined: number;
  /**
   * Notes kept on this device only because they are over the length limit (#919). Not an error and not pending, so the
   * status stays 'Synced'; the popover says so in its own line.
   */
  readonly heldBack: number;
  readonly sync: SyncState;
  readonly now: number;
}

/** `warn` is for something the user should act on, not for something merely unusual. */
export type Tone = 'ok' | 'note' | 'warn';

export interface Status {
  readonly tone: Tone;
  /** A few words, short enough for a bar. */
  readonly label: string;
  /** One sentence saying what it means, and what to do if anything. */
  readonly detail: string;
  readonly action?: { readonly href: string; readonly text: string };
  /**
   * A separate line for notes kept on this device only because they are over the length limit (#919). Shown beside any
   * label, and never changes the label or tone, so a status that says 'Synced' still says 'Synced'.
   */
  readonly heldBackLine?: string;
}

/**
 * How long a failing sync may go unnoticed before it is loud.
 *
 * Ten minutes, because a laptop lid or a train tunnel produces failures lasting seconds and
 * escalating those would train the user to ignore the indicator — which is the only way this
 * component can actually fail at its job.
 */
const LOUD_AFTER_MS = 10 * 60_000;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "just now", "7 minutes ago" — vague where precision would be false. */
export function ago(now: number, then: number, t: typeof statusMessages.en): string {
  const elapsed = now - then;
  // A clock that moved backwards, or a timestamp from a peer whose clock is ahead. Rounding
  // it to "just now" is honest; "in 3 minutes" would read as a bug in the sync, not the clock.
  if (elapsed < 45_000) return t.justNow;
  if (elapsed < HOUR) return t.minutesAgo(String(Math.round(elapsed / MINUTE)));
  if (elapsed < 2 * HOUR) return t.anHourAgo;
  if (elapsed < DAY) return t.hoursAgo(String(Math.floor(elapsed / HOUR)));
  if (elapsed < 2 * DAY) return t.yesterday;
  return t.daysAgo(String(Math.floor(elapsed / DAY)));
}

function changes(pending: number, t: typeof statusMessages.en): string {
  return pending === 1 ? t.oneChange : t.changesCount(String(pending));
}

export function describeStatus(input: StatusInput, t: typeof statusMessages.en): Status {
  const status = describeSyncStatus(input, t);
  // Added to every state, so the count is visible whatever the label is, and never alters the label or tone.
  if (input.heldBack <= 0) return status;
  return { ...status, heldBackLine: t.heldBackLine(String(input.heldBack)) };
}

function describeSyncStatus(input: StatusInput, t: typeof statusMessages.en): Status {
  const { sync, persistence, pending, quarantined, online, now } = input;

  if (quarantined > 0) {
    // Permanent, not transient — the server will never retry these — so this outranks every
    // state below, including a healthy "synced" tick. Otherwise the one moment this is true
    // is exactly the moment `pending` reads 0 and the branches below would call it clean.
    return {
      tone: 'warn',
      label: t.quarantinedLabel(String(quarantined)),
      detail: t.quarantinedDetail(changes(quarantined, t)),
      action: { href: '#/about', text: t.exportACopy },
    };
  }

  if (sync.kind === 'quota') {
    // Always a warning: nothing retries on its own, so waiting will not clear it. The data is
    // still here, and the user's only remedy is outside this app (export, or freeing the quota).
    return {
      tone: 'warn',
      label: t.quotaLabel,
      detail: t.quotaDetail(changes(pending, t)),
      action: { href: '#/about', text: t.exportACopy },
    };
  }

  if (sync.kind === 'failing') {
    // Escalates with age rather than on the first failure, and always says the data is still
    // here: the user's worry on seeing this is "have I lost anything", and the answer is no.
    const stale = now - sync.since >= LOUD_AFTER_MS;
    return {
      tone: stale ? 'warn' : 'note',
      label: stale ? t.syncFailing : t.syncRetrying,
      detail: t.syncFailingDetail(ago(now, sync.since, t), t.syncFailureReason[sync.errorKind]),
      action: { href: '#/about', text: t.exportACopy },
    };
  }

  if (sync.kind === 'off') {
    const evictable = persistence.state !== 'persisted';
    return {
      tone: evictable ? 'warn' : 'note',
      label: t.localOnly,
      detail: evictable
        ? // The honest version of "your data is safe": it is here, and the browser is
          // entitled to delete it. Naming the remedy matters more than naming the risk.
          t.localOnlyEvictableDetail
        : t.localOnlyPersistedDetail,
      action: { href: '#/about', text: t.howToKeepACopy },
    };
  }

  if ((sync.kind === 'syncing' || sync.kind === 'synced') && sync.dropped !== undefined && sync.dropped.count > 0) {
    // Degraded (#2092): the pull skipped rows it could not use, so this device may be missing data other devices
    // hold. A healthy tick would be the reassuring lie this file exists to prevent; the count is in the label.
    return {
      tone: 'warn',
      label: t.skippedLabel(String(sync.dropped.count)),
      detail: t.skippedDetail(String(sync.dropped.count)),
      action: { href: '#/about', text: t.exportACopy },
    };
  }

  if (sync.kind === 'syncing') {
    return { tone: 'ok', label: t.syncingLabel, detail: t.sendingDetail(changes(pending, t)) };
  }

  if (!online) {
    return {
      tone: 'note',
      label: pending === 0 ? t.offline : t.offlineWaitingLabel(changes(pending, t)),
      detail: pending === 0 ? t.offlineNoneWaitingDetail : t.offlineWaitingDetail(changes(pending, t)),
    };
  }

  if (pending > 0) {
    // Online, not syncing, and something is unsent. Not an error yet — the engine batches —
    // but it is not "synced" either, and claiming it would be the lie this file exists to
    // prevent.
    return { tone: 'note', label: t.toSendLabel(changes(pending, t)), detail: t.waitingToSync };
  }

  return { tone: 'ok', label: t.synced, detail: t.syncedDetail(ago(now, sync.at, t)) };
}
