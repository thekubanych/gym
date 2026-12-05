'use client';

import { type IsoDate, isIsoDate, weekStartOf } from '@club/shared';
import { useQuery } from '@tanstack/react-query';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Suspense, useEffect, useState } from 'react';
import { WeekForm } from '@/components/day/week-form';
import { ErrorState, ListSkeleton } from '@/components/states';
import { api, queryKeys } from '@/lib/api';
import { useClubToday } from '@/lib/club-time';
import { freshData } from '@/lib/fresh-day';
import { useMe } from '@/lib/me';
import { homeFor } from '@/lib/nav';
import { TodayExtras } from './today-extras';

/** The own weekly table; today's column is open, like every day of this week. */
function TodayScreen() {
  const t = useTranslations('day');
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { user } = useMe();
  const today = useClubToday();
  const [firstDay] = useState(today);
  const currentWeek = weekStartOf(today);
  const weekParam = params.get('week');
  const weekStart =
    weekParam && isIsoDate(weekParam) && weekStartOf(weekParam) <= currentWeek
      ? weekStartOf(weekParam)
      : currentWeek;

  useEffect(() => {
    if (!user.tracksDaily) router.replace(homeFor(user));
  }, [router, user]);

  const week = useQuery({
    queryKey: queryKeys.week(user.id, weekStart),
    queryFn: () => api.daily.week(weekStart),
    enabled: user.tracksDaily,
    // The device copy may be older than the server: always load before editing.
    refetchOnMount: 'always',
  });
  const ready = freshData(week);

  // After midnight the new day opens: ask the server again.
  const { refetch } = week;
  useEffect(() => {
    if (today !== firstDay) void refetch();
  }, [today, firstDay, refetch]);

  const goToWeek = (next: IsoDate) =>
    router.replace(next === currentWeek ? pathname : `${pathname}?week=${next}`);

  if (!user.tracksDaily) return null;

  return (
    <>
      <h1 className="sr-only">{t('tableCaption')}</h1>
      {today !== firstDay && (
        <p
          role="status"
          className="mb-3 rounded-xl border border-line px-4 py-3 text-sm text-text-2"
        >
          {t('newDay')}
        </p>
      )}
      {ready ? (
        <WeekForm
          key={`${user.id}.${weekStart}`}
          week={ready}
          target={{ kind: 'self' }}
          currentWeekStart={currentWeek}
          onWeekChange={goToWeek}
          isOwn
          readOnlyHint={t('pastWeekHint')}
        >
          {weekStart === currentWeek && <TodayExtras />}
        </WeekForm>
      ) : week.isError ? (
        <ErrorState error={week.error} onRetry={() => void week.refetch()} />
      ) : (
        <ListSkeleton rows={6} rowClass="h-24" />
      )}
    </>
  );
}

export default function TodayPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={6} rowClass="h-24" />}>
      <TodayScreen />
    </Suspense>
  );
}
