'use client';

import { Button } from '@club/ui';
import { BellOff, BellRing, Share, SquarePlus } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useErrorText } from '@/lib/errors';
import { isIos, isStandalone } from '@/lib/install';
import { useMe } from '@/lib/me';

type PushState = 'loading' | 'unsupported' | 'ios-install' | 'denied' | 'off' | 'on';

function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const padded = (value + '='.repeat((4 - (value.length % 4)) % 4))
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function pushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

function toRequest(sub: PushSubscription, locale: string) {
  const json = sub.toJSON();
  return {
    endpoint: sub.endpoint,
    keys: { p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' },
    locale: locale === 'ru' ? ('ru' as const) : locale === 'en' ? ('en' as const) : ('ky' as const),
  };
}

/** Current state of reminders on this device; re-sends a live subscription to the server. */
async function detectPushState(locale: string): Promise<PushState> {
  if (!pushSupported()) return isIos() && !isStandalone() ? 'ios-install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const registration = await navigator.serviceWorker.ready;
  const sub = await registration.pushManager.getSubscription();
  if (!sub || Notification.permission !== 'granted') return 'off';
  // Keep the server copy fresh: the user or the language of the device may have changed.
  void api.push.subscribe(toRequest(sub, locale)).catch(() => undefined);
  return 'on';
}

/**
 * Notifications of this device: reminders, notices and cleanliness grades.
 * Asked for with a button, never at sign-in. On an iPhone they work only
 * from the home screen (iOS 16.4+).
 * `always`: explain an unsupported browser instead of hiding the card (the profile).
 */
export function PushCard({
  always = false,
  hideWhenOn = false,
}: {
  always?: boolean;
  /** Only invite to turn notifications on; nothing once they work. */
  hideWhenOn?: boolean;
}) {
  const t = useTranslations('push');
  const locale = useLocale();
  const errorText = useErrorText();
  const { push, club, user } = useMe();
  const [state, setState] = useState<PushState>('loading');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void detectPushState(locale).then((next) => {
      if (!cancelled) setState(next);
    });
    return () => {
      cancelled = true;
    };
  }, [locale]);

  if (!push.publicKey || state === 'loading') return null;
  if (hideWhenOn && state === 'on') return null;
  if (state === 'unsupported') {
    return always ? (
      <p className="rounded-xl border border-line bg-surface p-4 text-sm text-text-2">
        {t('unsupported')}
      </p>
    ) : null;
  }

  const enable = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setState(permission === 'denied' ? 'denied' : 'off');
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const sub =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: base64UrlToBytes(push.publicKey!),
        }));
      await api.push.subscribe(toRequest(sub, locale));
      setState('on');
    } catch (err) {
      setMessage(err instanceof Error && err.name !== 'Error' ? t('failed') : errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    try {
      const registration = await navigator.serviceWorker.ready;
      const sub = await registration.pushManager.getSubscription();
      if (sub) {
        await api.push.unsubscribe(sub.endpoint).catch(() => undefined);
        await sub.unsubscribe();
      }
      setState('off');
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    setMessage(null);
    try {
      await api.push.test();
      setMessage(t('testSent'));
    } catch (err) {
      setMessage(errorText(err));
    }
  };

  return (
    <section className="rounded-xl border border-line bg-surface p-4" aria-labelledby="push-title">
      <h2 id="push-title" className="flex items-center gap-2 font-medium">
        {state === 'on' ? (
          <BellRing className="size-5 text-accent" aria-hidden />
        ) : (
          <BellOff className="size-5 text-text-2" aria-hidden />
        )}
        {state === 'ios-install' ? t('iosTitle') : state === 'on' ? t('enabled') : t('cardTitle')}
      </h2>

      {state === 'ios-install' && (
        <ol className="mt-3 flex flex-col gap-2 text-sm">
          <li className="flex items-start gap-2">
            <Share className="mt-0.5 size-4 shrink-0 text-text-2" aria-hidden />
            <span>1. {t('iosStep1')}</span>
          </li>
          <li className="flex items-start gap-2">
            <SquarePlus className="mt-0.5 size-4 shrink-0 text-text-2" aria-hidden />
            <span>2. {t('iosStep2')}</span>
          </li>
        </ol>
      )}

      {state === 'denied' && <p className="mt-2 text-sm text-text-2">{t('denied')}</p>}

      {state === 'off' && (
        <>
          <p className="mt-2 text-sm text-text-2">
            {user.tracksDaily
              ? t('cardText', { time: club.reminderFirstTime })
              : t('cardTextNotices')}
          </p>
          <Button className="mt-3" onClick={() => void enable()} disabled={busy}>
            <BellRing aria-hidden />
            {t('enable')}
          </Button>
        </>
      )}

      {state === 'on' && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => void test()}>
            {t('test')}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void disable()} disabled={busy}>
            {t('disable')}
          </Button>
        </div>
      )}

      {message && (
        <p role="status" className="mt-2 text-sm text-text-2">
          {message}
        </p>
      )}
    </section>
  );
}
