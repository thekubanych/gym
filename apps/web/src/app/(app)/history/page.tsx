'use client';

import { addDays, type DaySummaryDto, type IsoDate, monthBounds, weekStartOf } from '@club/shared';
import { Button, Card, cn } from '@club/ui';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, PenLine } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { MonthCalendar } from '@/components/month-calendar';
import { ErrorState, ListSkeleton, PageTitle } from '@/components/states';
import { dayMarkStyle } from '@/components/status-badge';
import { api, queryKeys } from '@/lib/api';
import { useClubToday } from '@/lib/club-time';
import { formatDate, formatNumber } from '@/lib/format';

export default function HistoryPage() {
  const t = useTranslations('history');
  const tCommon = useTranslations('common');
  const tStatus = useTranslations('status');
  const locale = useLocale();
  const router = useRouter();
  const today = useClubToday();
  const [anchor, setAnchor] = useState<IsoDate>(today);
  const { from: monthStart, to: monthEnd } = monthBounds(anchor);
  // Whole weeks around the month, so weekly sums are complete.
  const from = weekStartOf(monthStart);
  const to = addDays(weekStartOf(monthEnd), 6);

  const range = useQuery({
    queryKey: queryKeys.range(from, to),
    queryFn: () => api.daily.range(from, to),
  });

  const days = useMemo(
    () => new Map<IsoDate, DaySummaryDto>((range.data?.days ?? []).map((d) => [d.date, d])),
    [range.data],
  );

  const monthTotal = [...days.values()]
    .filter((d) => d.date >= monthStart && d.date <= monthEnd)
    .reduce((sum, d) => sum + d.totalPoints, 0);

  const weeks: Array<{ start: IsoDate; total: number }> = [];
  for (let start = from; start <= monthEnd && start <= today; start = addDays(start, 7)) {
    let total = 0;
    for (let i = 0; i < 7; i++) total += days.get(addDays(start, i))?.totalPoints ?? 0;
    weeks.push({ start, total });
  }

  const shiftMonth = (delta: number) => {
    const d = new Date(`${monthStart}T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + delta);
    setAnchor(d.toISOString().slice(0, 10));
  };
  const nextDisabled = addDays(monthEnd, 1) > today;

  return (
    <>
      <PageTitle>{t('title')}</PageTitle>
      <Card className="p-3 sm:p-4">
        <div className="mb-3 flex items-center justify-between">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('prevMonth')}
            onClick={() => shiftMonth(-1)}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <h2 className="font-display text-xl uppercase tracking-wide first-letter:uppercase">
            {formatDate(monthStart, locale, { month: 'long', year: 'numeric' })}
          </h2>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('nextMonth')}
            disabled={nextDisabled}
            onClick={() => shiftMonth(1)}
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>
        {range.isPending ? (
          <ListSkeleton rows={5} rowClass="h-12" />
        ) : range.isError ? (
          <ErrorState error={range.error} onRetry={() => void range.refetch()} />
        ) : (
          <MonthCalendar
            monthStart={monthStart}
            monthEnd={monthEnd}
            today={today}
            days={days}
            onOpen={(date) => router.push(`/today?week=${weekStartOf(date)}`)}
          />
        )}
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <div className="text-sm text-text-2">{t('monthTotal')}</div>
          <div className="font-display text-4xl tabular-nums">
            {formatNumber(monthTotal, locale)}
          </div>
          <ul className="mt-3 flex flex-col divide-y divide-line">
            {weeks.map((w) => (
              <li key={w.start} className="flex justify-between py-2 text-sm">
                <span className="text-text-2">
                  {formatDate(w.start, locale, { day: 'numeric', month: 'short' })} —{' '}
                  {formatDate(addDays(w.start, 6), locale, { day: 'numeric', month: 'short' })}
                </span>
                <span className="tabular-nums">{tCommon('points', { count: w.total })}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="p-4">
          <div className="mb-2 text-sm text-text-2">{t('legend')}</div>
          <ul className="flex flex-wrap gap-2">
            {(['NOT_FILLED', 'FILLED'] as const).map((s) => {
              const style = dayMarkStyle(s === 'FILLED' ? 'MIN_MET' : 'NOT_FILLED');
              const Icon = style.icon;
              return (
                <li
                  key={s}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-medium',
                    style.bg,
                    style.text,
                  )}
                >
                  <Icon className="size-4" aria-hidden />
                  {tStatus(s)}
                </li>
              );
            })}
            <li className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[13px] text-text-2">
              <PenLine className="size-4" aria-hidden />
              {t('byCaptainMark')}
            </li>
          </ul>
        </Card>
      </div>
    </>
  );
}
