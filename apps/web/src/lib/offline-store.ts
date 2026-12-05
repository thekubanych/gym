/**
 * Small wrapper over localStorage for data that must survive a reload without network:
 * the queue of unsent days and the last loaded copies. Every access may throw
 * (private mode, blocked storage), so it is guarded.
 */
const PREFIX = 'cp.';

export function readJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // storage unavailable: the queue lives in memory only
  }
}

export function removeKey(key: string): void {
  try {
    window.localStorage.removeItem(PREFIX + key);
  } catch {
    // ignore
  }
}

export function keysWithPrefix(prefix: string): string[] {
  try {
    const out: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k?.startsWith(PREFIX + prefix)) out.push(k.slice(PREFIX.length));
    }
    return out;
  } catch {
    return [];
  }
}

/** Forget everything of this device on sign-out. */
export function clearOfflineData(): void {
  for (const key of keysWithPrefix('')) removeKey(key);
}
