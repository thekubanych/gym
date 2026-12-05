'use client';

import {
  addDays,
  type DaySummaryDto,
  type DayStatus,
  type IsoDate,
  weekDates,
  dayOfWeekIndex,
  weekStartOf,
} from '@club/shared';
import { cn } from '@club/ui';
import { PenLine } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { formatDate, formatWeekday } from '@/lib/format';
import { dayMarkStyle } from './status-badge';

/** A month grid (week starts on Wednesday): whether each day was filled in. */
export function MonthCalendar({
  monthStart,
  monthEnd,
  today,
  days,
  onOpen,
}: {
  monthStart: IsoDate;
  monthEnd: IsoDate;
  today: IsoDate;
  days: Map<IsoDate, DaySummaryDto>;
  onOpen: (date: IsoDate) => void;
}) {
  const locale = useLocale();
  const tStatus = useTranslations('status');
  const tHistory = useTranslations('history');
  const lead = dayOfWeekIndex(monthStart);
  const count = Number(monthEnd.slice(8, 10));
  const cells: Array<IsoDate | null> = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: count }, (_, i) => addDays(monthStart, i)),
  ];
  const headers = weekDates(weekStartOf(monthStart));

  return (
    <div
      role="grid"
      aria-label={formatDate(monthStart, locale, { month: 'long', year: 'numeric' })}
    >
      <div role="row" className="grid grid-cols-7 gap-1 pb-1">
        {headers.map((d) => (
          <div
            key={d}
            role="columnheader"
            className="text-center text-xs uppercase tracking-wide text-text-2"
          >
            {formatWeekday(d, locale)}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((date, i) => {
          if (!date) return <div key={`blank-${i}`} aria-hidden />;
          const summary = days.get(date);
          const future = date > today;
          const status: DayStatus = summary?.status ?? 'NOT_FILLED';
          const style = dayMarkStyle(status);
          const Icon = style.icon;
          const label = `${formatDate(date, locale, { day: 'numeric', month: 'long' })}: ${
            future ? tHistory('future') : tStatus(status === 'NOT_FILLED' ? status : 'FILLED')
          }${summary?.enteredByOther ? `, ${tHistory('byCaptainMark')}` : ''}`;
          return (
            <button
              key={date}
              type="button"
              role="gridcell"
              aria-label={label}
              disabled={future}
              onClick={() => onOpen(date)}
              className={cn(
                'relative flex aspect-square min-h-11 flex-col items-center justify-center gap-0.5 rounded-[10px] border text-sm tabular-nums',
                future
                  ? 'border-transparent text-text-2 opacity-50'
                  : cn('border-line hover:bg-surface-2', style.bg),
                date === today && 'outline-2 outline-offset-1 outline-[var(--text)]',
              )}
            >
              <span>{Number(date.slice(8, 10))}</span>
              {!future && <Icon className={cn('size-3.5', style.text)} aria-hidden />}
              {summary?.enteredByOther && (
                <PenLine className="absolute right-1 top-1 size-3 text-text-2" aria-hidden />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
