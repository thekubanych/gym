'use client';

import { type IsoDate, isIsoDate, weekStartOf } from '@club/shared';
import { Button } from '@club/ui';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Suspense } from 'react';
import { WeekForm } from '@/components/day/week-form';
import { ErrorState, ListSkeleton } from '@/components/states';
import { api, queryKeys } from '@/lib/api';
import { useClubToday } from '@/lib/club-time';
import { fullName } from '@/lib/format';
import { freshData } from '@/lib/fresh-day';

/** The administrator changes any day of any user in the weekly table. */
function AdminWeekScreen() {
  const t = useTranslations('admin');
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { userId } = useParams<{ userId: string }>();
  const today = useClubToday();
  const currentWeek = weekStartOf(today);
  const asked = params.get('week') ?? params.get('date');
  const weekStart =
    asked && isIsoDate(asked) && weekStartOf(asked) <= currentWeek
      ? weekStartOf(asked)
      : currentWeek;

  const week = useQuery({
    queryKey: queryKeys.week(userId, weekStart),
    queryFn: () => api.admin.users.getWeek(userId, weekStart),
    // The device copy may be older than the server: always load before editing.
    refetchOnMount: 'always',
  });
  const ready = freshData(week);

  const goToWeek = (next: IsoDate) => router.replace(`${pathname}?week=${next}`);

  return (
    <>
      <Button variant="ghost" asChild className="mb-3 -ml-2">
        <Link href="/admin">
          <ChevronLeft aria-hidden />
          {t('todayTitle')}
        </Link>
      </Button>
      <h1 className="mb-3 font-display text-2xl uppercase tracking-wide">
        {ready ? fullName(ready.user) : t('editDay')}
      </h1>
      {!ready && week.isError ? (
        <ErrorState error={week.error} onRetry={() => void week.refetch()} />
      ) : !ready ? (
        <ListSkeleton rows={6} rowClass="h-24" />
      ) : (
        <WeekForm
          key={`${userId}.${weekStart}`}
          week={ready}
          target={{ kind: 'admin' }}
          currentWeekStart={currentWeek}
          onWeekChange={goToWeek}
        />
      )}
    </>
  );
}

export default function AdminWeekPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={6} rowClass="h-24" />}>
      <AdminWeekScreen />
    </Suspense>
  );
}
