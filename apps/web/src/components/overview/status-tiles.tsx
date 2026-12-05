'use client';

import { type DayStatus, type StatusCounts } from '@club/shared';
import { cn } from '@club/ui';
import { useTranslations } from 'next-intl';
import { STATUS_STYLE } from '@/components/status-badge';

/** Status order of the overviews: the best first. */
export function overviewStatuses(fullNormEnabled: boolean): DayStatus[] {
  return fullNormEnabled
    ? ['FULL_NORM', 'MIN_MET', 'BELOW_MIN', 'NOT_FILLED']
    : ['MIN_MET', 'BELOW_MIN', 'NOT_FILLED'];
}

/** Big numbers per status. */
export function StatusTiles({
  counts,
  fullNormEnabled,
}: {
  counts: StatusCounts;
  fullNormEnabled: boolean;
}) {
  const t = useTranslations('status');
  const statuses = overviewStatuses(fullNormEnabled);
  return (
    <div
      className={cn(
        'grid gap-2',
        statuses.length === 4 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3',
      )}
    >
      {statuses.map((s) => {
        const style = STATUS_STYLE[s];
        const Icon = style.icon;
        return (
          <div key={s} className="rounded-xl border border-line bg-surface p-3">
            <div className={cn('flex items-center gap-1.5 text-[13px] leading-tight', style.text)}>
              <Icon className="size-4 shrink-0" aria-hidden />
              {t(s)}
            </div>
            <div className="mt-1 font-display text-4xl tabular-nums">{counts[s]}</div>
          </div>
        );
      })}
    </div>
  );
}

/** Compact counts, e.g. for a team line. */
export function StatusCountChips({
  counts,
  fullNormEnabled,
}: {
  counts: StatusCounts;
  fullNormEnabled: boolean;
}) {
  const t = useTranslations('status');
  return (
    <span className="flex flex-wrap gap-1.5">
      {overviewStatuses(fullNormEnabled).map((s) => {
        const style = STATUS_STYLE[s];
        const Icon = style.icon;
        return (
          <span
            key={s}
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[13px] tabular-nums',
              style.bg,
              style.text,
            )}
            title={t(s)}
          >
            <Icon className="size-3.5" aria-hidden />
            <span className="sr-only">{t(s)}:</span>
            {counts[s]}
          </span>
        );
      })}
    </span>
  );
}
