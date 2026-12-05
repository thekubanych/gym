'use client';

import { CircleAlert, CloudCheck, LoaderCircle, WifiOff } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type SyncStatus } from '@/lib/day-sync';
import { useErrorText } from '@/lib/errors';
import { formatTime } from '@/lib/format';
import { useMe } from '@/lib/me';

/** "Saving", "Saved at 21:14", "No connection — will save when online". */
export function SaveIndicator({ status }: { status: SyncStatus }) {
  const t = useTranslations('day');
  const locale = useLocale();
  const { club } = useMe();
  const errorText = useErrorText();

  let content: React.ReactNode = null;
  switch (status.state) {
    case 'pending':
    case 'saving':
      content = (
        <>
          <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
          {t('saving')}
        </>
      );
      break;
    case 'saved':
      content = (
        <>
          <CloudCheck className="size-4 text-accent" aria-hidden />
          {t('savedAt', { time: formatTime(status.at, locale, club.timeZone) })}
        </>
      );
      break;
    case 'offline':
      content = (
        <>
          <WifiOff className="size-4 text-warning" aria-hidden />
          {t('offline')}
        </>
      );
      break;
    case 'error':
      content = (
        <>
          <CircleAlert className="size-4 text-danger" aria-hidden />
          {errorText(status.error)}
        </>
      );
      break;
    default:
      content = null;
  }

  return (
    <span
      role="status"
      aria-live="polite"
      className="inline-flex items-center gap-1.5 text-[13px] text-text-2"
    >
      {content}
    </span>
  );
}
