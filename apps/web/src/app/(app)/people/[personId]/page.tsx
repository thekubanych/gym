'use client';

import {
  addDays,
  type DaySummaryDto,
  type IsoDate,
  isIsoDate,
  monthBounds,
  weekStartOf,
} from '@club/shared';
import { Button, Card } from '@club/ui';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Suspense, useMemo } from 'react';
import { WeekForm } from '@/components/day/week-form';
import { MonthCalendar } from '@/components/month-calendar';
import { Segmented } from '@/components/segmented';
import { ErrorState, ListSkeleton } from '@/components/states';
import { api, queryKeys } from '@/lib/api';
import { useClubToday } from '@/lib/club-time';
import { formatDate, formatNumber, fullName } from '@/lib/format';

function shiftMonth(monthStart: IsoDate, delta: number): IsoDate {
  const d = new Date(`${monthStart}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + delta);
  return d.toISOString().slice(0, 10);
}

/** The month of one person: statuses by day, points by week. */
function MonthView({
  personId,
  anchor,
  onAnchor,
  onOpenWeek,
}: {
  personId: string;
  anchor: IsoDate;
  onAnchor: (date: IsoDate) => void;
  onOpenWeek: (weekStart: IsoDate) => void;
}) {
  const t = useTranslations('history');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const today = useClubToday();
  const { from: monthStart, to: monthEnd } = monthBounds(anchor);
  const from = weekStartOf(monthStart);
  const to = addDays(weekStartOf(monthEnd), 6);

  const range = useQuery({
    queryKey: queryKeys.personRange(personId, from, to),
    queryFn: () => api.people.range(personId, from, to),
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

  return (
    <>
      <Card className="p-3 sm:p-4">
        <div className="mb-3 flex items-center justify-between">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('prevMonth')}
            onClick={() => onAnchor(shiftMonth(monthStart, -1))}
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
            disabled={addDays(monthEnd, 1) > today}
            onClick={() => onAnchor(shiftMonth(monthStart, 1))}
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
            onOpen={(date) => onOpenWeek(weekStartOf(date))}
          />
        )}
      </Card>
      <Card className="mt-4 p-4">
        <div className="text-sm text-text-2">{t('monthTotal')}</div>
        <div className="font-display text-4xl tabular-nums">{formatNumber(monthTotal, locale)}</div>
        <ul className="mt-3 flex flex-col divide-y divide-line">
          {weeks.map((w) => (
            <li key={w.start}>
              <button
                type="button"
                onClick={() => onOpenWeek(w.start)}
                className="flex min-h-11 w-full items-center justify-between text-sm"
              >
                <span className="text-text-2">
                  {formatDate(w.start, locale, { day: 'numeric', month: 'short' })} —{' '}
                  {formatDate(addDays(w.start, 6), locale, { day: 'numeric', month: 'short' })}
                </span>
                <span className="flex items-center gap-1 tabular-nums">
                  {tCommon('points', { count: w.total })}
                  <ChevronRight className="size-4 text-text-2" aria-hidden />
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

/** The weekly table of one person, read only. */
function WeekView({
  personId,
  weekStart,
  onWeek,
}: {
  personId: string;
  weekStart: IsoDate;
  onWeek: (weekStart: IsoDate) => void;
}) {
  const today = useClubToday();
  const week = useQuery({
    queryKey: queryKeys.personWeek(personId, weekStart),
    queryFn: () => api.people.week(personId, weekStart),
  });
  if (week.isPending) return <ListSkeleton rows={6} rowClass="h-16" />;
  if (week.isError) return <ErrorState error={week.error} onRetry={() => void week.refetch()} />;
  return (
    <WeekForm
      key={`${personId}.${weekStart}`}
      week={week.data}
      target={null}
      currentWeekStart={weekStartOf(today)}
      onWeekChange={onWeek}
    />
  );
}

/**
 * The diary of one person for the head coach (anyone) and a coach
 * (own captains and their members): month calendar and the weekly table.
 */
function PersonScreen() {
  const t = useTranslations('people');
  const tRoles = useTranslations('roles');
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { personId } = useParams<{ personId: string }>();
  const today = useClubToday();

  const view = params.get('view') === 'week' ? 'week' : 'month';
  const asked = params.get('date');
  const date = asked && isIsoDate(asked) && asked <= today ? asked : today;

  const person = useQuery({
    queryKey: queryKeys.person(personId),
    queryFn: () => api.people.get(personId),
  });

  const go = (next: { view?: 'week' | 'month'; date?: IsoDate }) => {
    const search = new URLSearchParams({ view: next.view ?? view, date: next.date ?? date });
    router.replace(`${pathname}?${search.toString()}`, { scroll: false });
  };

  return (
    <>
      <Button variant="ghost" className="mb-2 -ml-2" onClick={() => router.back()}>
        <ChevronLeft aria-hidden />
        {t('back')}
      </Button>
      {person.isPending ? (
        <ListSkeleton rows={1} rowClass="h-14" />
      ) : person.isError ? (
        <ErrorState error={person.error} onRetry={() => void person.refetch()} />
      ) : (
        <>
          <div className="mb-4">
            <h1 className="font-display text-2xl uppercase tracking-wide">
              {fullName(person.data)}
            </h1>
            <p className="text-sm text-text-2">
              {tRoles(person.data.role)}
              {person.data.team ? ` · ${person.data.team.name}` : ''}
            </p>
          </div>
          {!person.data.tracksDaily ? (
            <Card className="p-4 text-sm text-text-2">{t('noDiary')}</Card>
          ) : (
            <>
              <div className="mb-4 max-w-sm">
                <Segmented
                  legend={t('view')}
                  value={view}
                  tall
                  onChange={(v) => go({ view: v })}
                  options={[
                    { value: 'month', label: t('month') },
                    { value: 'week', label: t('week') },
                  ]}
                />
              </div>
              {view === 'month' ? (
                <MonthView
                  personId={personId}
                  anchor={date}
                  onAnchor={(d) => go({ date: d })}
                  onOpenWeek={(w) => go({ view: 'week', date: w })}
                />
              ) : (
                <WeekView
                  personId={personId}
                  weekStart={weekStartOf(date)}
                  onWeek={(w) => go({ date: w })}
                />
              )}
            </>
          )}
        </>
      )}
    </>
  );
}

export default function PersonPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={6} rowClass="h-16" />}>
      <PersonScreen />
    </Suspense>
  );
}
