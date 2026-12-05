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

/** The captain fills in the weekly table of a member (or own) within the edit depth. */
function MemberWeekScreen() {
  const t = useTranslations('team');
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { memberId } = useParams<{ memberId: string }>();
  const today = useClubToday();
  const currentWeek = weekStartOf(today);
  const asked = params.get('week') ?? params.get('date');
  const weekStart =
    asked && isIsoDate(asked) && weekStartOf(asked) <= currentWeek
      ? weekStartOf(asked)
      : currentWeek;

  const week = useQuery({
    queryKey: queryKeys.week(memberId, weekStart),
    queryFn: () => api.team.getWeek(memberId, weekStart),
    // The device copy may be older than the server: always load before editing.
    refetchOnMount: 'always',
  });
  const ready = freshData(week);

  const goToWeek = (next: IsoDate) => router.replace(`${pathname}?week=${next}`);

  return (
    <>
      <Button variant="ghost" asChild className="mb-3 -ml-2">
        <Link href="/team">
          <ChevronLeft aria-hidden />
          {t('title')}
        </Link>
      </Button>
      <h1 className="mb-3 font-display text-2xl uppercase tracking-wide">
        {ready ? fullName(ready.user) : t('memberDay')}
      </h1>
      {!ready && week.isError ? (
        <ErrorState error={week.error} onRetry={() => void week.refetch()} />
      ) : !ready ? (
        <ListSkeleton rows={6} rowClass="h-24" />
      ) : (
        <WeekForm
          key={`${memberId}.${weekStart}`}
          week={ready}
          target={{ kind: 'team' }}
          currentWeekStart={currentWeek}
          onWeekChange={goToWeek}
          readOnlyHint={t('outOfRange')}
        />
      )}
    </>
  );
}

export default function MemberWeekPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={6} rowClass="h-24" />}>
      <MemberWeekScreen />
    </Suspense>
  );
}
