'use client';

import { Button, Card, Skeleton } from '@club/ui';
import { CircleAlert, Inbox, RotateCw, WifiOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode } from 'react';
import { isNetworkError } from '@/lib/api';
import { useErrorText } from '@/lib/errors';

/** Skeleton rows while a list loads. */
export function ListSkeleton({
  rows = 5,
  rowClass = 'h-16',
}: {
  rows?: number;
  rowClass?: string;
}) {
  const t = useTranslations('common');
  return (
    <div role="status" aria-label={t('loading')} className="flex flex-col gap-2">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className={rowClass} />
      ))}
    </div>
  );
}

/** A failed load with a retry button. */
export function ErrorState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const t = useTranslations('common');
  const text = useErrorText();
  const Icon = isNetworkError(error) ? WifiOff : CircleAlert;
  return (
    <Card role="alert" className="flex flex-col items-center gap-3 p-6 text-center">
      <Icon className="size-6 text-danger" aria-hidden />
      <p className="text-sm text-text">{t('loadError')}</p>
      <p className="text-sm text-text-2">{text(error)}</p>
      <Button variant="secondary" onClick={onRetry}>
        <RotateCw aria-hidden />
        {t('retry')}
      </Button>
    </Card>
  );
}

export function EmptyState({ children }: { children?: ReactNode }) {
  const t = useTranslations('common');
  return (
    <Card className="flex flex-col items-center gap-2 p-6 text-center text-sm text-text-2">
      <Inbox className="size-6" aria-hidden />
      {children ?? t('empty')}
    </Card>
  );
}

export function PageTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <h1 className="font-display text-2xl font-medium uppercase tracking-wide">{children}</h1>
      {aside}
    </div>
  );
}
