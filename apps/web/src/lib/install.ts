'use client';

import { useCallback, useSyncExternalStore } from 'react';

/** The deferred install prompt of Chromium browsers (Android and desktop). */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<unknown>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/**
 * - installed: the portal runs from its icon;
 * - prompt: the browser can install it with one tap;
 * - ios: only by hand, through "Share → Add to Home Screen";
 * - unavailable: this browser has no installation, or it is already installed elsewhere.
 */
export type InstallState = 'installed' | 'prompt' | 'ios' | 'unavailable';

/** A choice of the device, not of the user: sign-out leaves it alone (it clears `cp.*`). */
const HIDDEN_KEY = 'club-install-hint-hidden';

let deferred: InstallPromptEvent | null = null;
let installedNow = false;
let hiddenNow = false;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

/** iPhone and iPad; an iPad in desktop mode calls itself a Mac with a touch screen. */
export function isIos(): boolean {
  const agent = navigator.userAgent;
  if (/Android/.test(agent)) return false;
  return (
    /iPad|iPhone|iPod/.test(agent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

export function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

// The browser sends the prompt once, soon after the page loads: catch it before any screen mounts.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    // The portal offers the installation itself, in its own words.
    event.preventDefault();
    deferred = event as InstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    installedNow = true;
    emit();
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function currentState(): InstallState {
  if (installedNow || isStandalone()) return 'installed';
  // Safari never sends the prompt, so the order only matters for other browsers on an iPhone.
  if (isIos()) return 'ios';
  return deferred ? 'prompt' : 'unavailable';
}

function currentHidden(): boolean {
  if (hiddenNow) return true;
  try {
    return window.localStorage.getItem(HIDDEN_KEY) === '1';
  } catch {
    return false;
  }
}

/** Whether and how this device can install the portal, and the "hide the hint" choice. */
export function useInstall(): {
  state: InstallState;
  hintHidden: boolean;
  install: () => Promise<void>;
  hideHint: () => void;
} {
  // On the server nothing is offered: the answer is known only on the device.
  const state = useSyncExternalStore(subscribe, currentState, () => 'unavailable' as const);
  const hintHidden = useSyncExternalStore(subscribe, currentHidden, () => true);

  const install = useCallback(async () => {
    const event = deferred;
    if (!event) return;
    await event.prompt();
    const choice = await event.userChoice.catch(() => null);
    // A prompt works once; the browser sends a new one if the answer was "no".
    deferred = null;
    if (choice?.outcome === 'accepted') installedNow = true;
    emit();
  }, []);

  const hideHint = useCallback(() => {
    hiddenNow = true;
    try {
      window.localStorage.setItem(HIDDEN_KEY, '1');
    } catch {
      // storage unavailable: hidden until the page is closed
    }
    emit();
  }, []);

  return { state, hintHidden, install, hideHint };
}
