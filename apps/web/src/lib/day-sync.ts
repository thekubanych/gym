import { type DayDto, type IsoDate } from '@club/shared';
import { api, ApiRequestError, isNetworkError } from './api';
import { keysWithPrefix, readJson, removeKey, writeJson } from './offline-store';

/**
 * Saving of days with an offline queue.
 *
 * Every change of a day is written to localStorage at once (the full set of values,
 * PUT is idempotent), then sent after a short pause. Without network the entry waits
 * and is sent when the connection returns — also after a reload of the page.
 */

export type DayTarget = { kind: 'self' } | { kind: 'team' } | { kind: 'admin' };

export interface PendingDay {
  ownerId: string;
  date: IsoDate;
  target: DayTarget;
  values: Record<string, number>;
  /** Device time of the last change: the server accepts it shortly after midnight. */
  clientChangedAt: string;
  /** Grows with every change, so a save never drops newer values. */
  rev: number;
}

export type SyncStatus =
  | { state: 'idle' }
  | { state: 'pending' }
  | { state: 'saving' }
  | { state: 'saved'; at: string }
  | { state: 'offline' }
  | { state: 'error'; error: unknown };

const QUEUE = 'queue.';
const IDLE: SyncStatus = { state: 'idle' };
const AUTOSAVE_MS = 600;
const RETRY_MS = [5_000, 10_000, 20_000, 40_000, 60_000];

export function dayKey(ownerId: string, date: IsoDate): string {
  return `${ownerId}.${date}`;
}

export interface WeekSyncSnapshot {
  pending: Array<PendingDay | null>;
  statuses: SyncStatus[];
  /** One status for the indicator: a problem first, then saving, then the latest save. */
  combined: SyncStatus;
}

function combineStatuses(statuses: SyncStatus[]): SyncStatus {
  const error = statuses.find((s) => s.state === 'error');
  if (error) return error;
  const offline = statuses.find((s) => s.state === 'offline');
  if (offline) return offline;
  const busy = statuses.find((s) => s.state === 'saving' || s.state === 'pending');
  if (busy) return busy;
  let latest: SyncStatus = IDLE;
  for (const s of statuses) {
    if (s.state === 'saved' && (latest.state !== 'saved' || s.at > latest.at)) latest = s;
  }
  return latest;
}

type Listener = () => void;

class DaySync {
  private statuses = new Map<string, SyncStatus>();
  private listeners = new Map<string, Set<Listener>>();
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private inFlight = new Map<string, Promise<DayDto | null>>();
  private retries = new Map<string, number>();
  private saved: ((day: DayDto, ownerId: string) => void) | null = null;
  private memory = new Map<string, PendingDay>();
  private snapshots = new Map<string, WeekSyncSnapshot>();
  private started = false;

  /** Called once by the app: where saved days go (the query cache). */
  start(onSaved: (day: DayDto, ownerId: string) => void): () => void {
    this.saved = onSaved;
    if (this.started) return () => undefined;
    this.started = true;
    const online = () => this.flushAll();
    window.addEventListener('online', online);
    this.flushAll();
    return () => {
      window.removeEventListener('online', online);
      this.started = false;
    };
  }

  status(key: string): SyncStatus {
    return this.statuses.get(key) ?? IDLE;
  }

  /**
   * Unsent values and statuses of several days at once (a week).
   * The same object is returned while nothing changed, so components can subscribe to it.
   */
  snapshot(keys: readonly string[]): WeekSyncSnapshot {
    const id = keys.join('|');
    const pending = keys.map((k) => this.pending(k));
    const statuses = keys.map((k) => this.status(k));
    const prev = this.snapshots.get(id);
    if (
      prev &&
      prev.pending.every((p, i) => p === pending[i]) &&
      prev.statuses.every((st, i) => st === statuses[i])
    ) {
      return prev;
    }
    const next = { pending, statuses, combined: combineStatuses(statuses) };
    this.snapshots.set(id, next);
    return next;
  }

  subscribeMany(keys: readonly string[], listener: Listener): () => void {
    const offs = keys.map((k) => this.subscribe(k, listener));
    return () => offs.forEach((off) => off());
  }

  subscribe(key: string, listener: Listener): () => void {
    let set = this.listeners.get(key);
    if (!set) this.listeners.set(key, (set = new Set()));
    set.add(listener);
    return () => set.delete(listener);
  }

  /**
   * Unsent values of a day. The same object is returned until the next change,
   * so components can subscribe to it.
   */
  pending(key: string): PendingDay | null {
    const known = this.memory.get(key);
    if (known) return known;
    const stored = readJson<PendingDay>(QUEUE + key);
    if (stored) this.memory.set(key, stored);
    return stored;
  }

  /** Remembers the new values and sends them after a pause. */
  change(entry: Omit<PendingDay, 'clientChangedAt' | 'rev'>): void {
    const key = dayKey(entry.ownerId, entry.date);
    const pending: PendingDay = {
      ...entry,
      clientChangedAt: new Date().toISOString(),
      rev: (this.pending(key)?.rev ?? 0) + 1,
    };
    this.memory.set(key, pending);
    writeJson(QUEUE + key, pending);
    this.setStatus(
      key,
      this.status(key).state === 'offline' ? this.status(key) : { state: 'pending' },
    );
    this.schedule(key, AUTOSAVE_MS);
  }

  /** Sends now (leaving a field, "Done"); resolves with the saved day, or null if not sent. */
  flush(key: string): Promise<DayDto | null> {
    const timer = this.timers.get(key);
    if (timer) clearTimeout(timer);
    this.timers.delete(key);
    return this.send(key);
  }

  flushAll(): void {
    const keys = new Set([
      ...keysWithPrefix(QUEUE).map((k) => k.slice(QUEUE.length)),
      ...this.memory.keys(),
    ]);
    for (const key of keys) void this.flush(key);
  }

  private schedule(key: string, ms: number): void {
    const timer = this.timers.get(key);
    if (timer) clearTimeout(timer);
    this.timers.set(
      key,
      setTimeout(() => {
        this.timers.delete(key);
        void this.send(key);
      }, ms),
    );
  }

  private async send(key: string): Promise<DayDto | null> {
    const running = this.inFlight.get(key);
    if (running) {
      // One request per day at a time; the newest values follow right after.
      await running;
      const timer = this.timers.get(key);
      if (timer) clearTimeout(timer);
      this.timers.delete(key);
      return this.pending(key) ? this.send(key) : null;
    }
    const pending = this.pending(key);
    if (!pending) return null;

    const request = this.request(key, pending);
    this.inFlight.set(key, request);
    try {
      return await request;
    } finally {
      this.inFlight.delete(key);
    }
  }

  private async request(key: string, pending: PendingDay): Promise<DayDto | null> {
    this.setStatus(key, { state: 'saving' });
    const body = {
      values: Object.entries(pending.values).map(([exerciseId, value]) => ({ exerciseId, value })),
      clientChangedAt: pending.clientChangedAt,
    };
    try {
      const day =
        pending.target.kind === 'self'
          ? await api.daily.save(pending.date, body)
          : pending.target.kind === 'team'
            ? await api.team.saveDay(pending.ownerId, pending.date, body)
            : await api.admin.users.saveDay(pending.ownerId, pending.date, body);

      // Drop the entry only if nothing newer was typed meanwhile.
      const latest = this.pending(key);
      const newer = latest !== null && latest.rev !== pending.rev;
      if (newer) {
        this.schedule(key, AUTOSAVE_MS);
      } else {
        removeKey(QUEUE + key);
        this.memory.delete(key);
      }
      this.retries.delete(key);
      this.saved?.(day, pending.ownerId);
      this.setStatus(
        key,
        newer ? { state: 'pending' } : { state: 'saved', at: new Date().toISOString() },
      );
      return day;
    } catch (error) {
      if (isNetworkError(error)) {
        const attempt = this.retries.get(key) ?? 0;
        this.retries.set(key, attempt + 1);
        this.schedule(key, RETRY_MS[Math.min(attempt, RETRY_MS.length - 1)]!);
        this.setStatus(key, { state: 'offline' });
        return null;
      }
      if (error instanceof ApiRequestError && error.status === 401) {
        // Signed out: keep the values for after the next sign-in on this device.
        this.setStatus(key, { state: 'offline' });
        return null;
      }
      // The day is closed or the request is wrong: retrying will not help.
      removeKey(QUEUE + key);
      this.memory.delete(key);
      this.retries.delete(key);
      this.setStatus(key, { state: 'error', error });
      return null;
    }
  }

  private setStatus(key: string, status: SyncStatus): void {
    this.statuses.set(key, status);
    this.listeners.get(key)?.forEach((l) => l());
  }
}

export const daySync = new DaySync();
