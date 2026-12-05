'use client';

import { isIsoDate, weekStartOf } from '@club/shared';
import { useParams, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { ListSkeleton } from '@/components/states';

/** Days are shown in the weekly table: an old link to a day opens its week. */
export default function HistoryDayPage() {
  const router = useRouter();
  const { date } = useParams<{ date: string }>();
  useEffect(() => {
    router.replace(isIsoDate(date) ? `/today?week=${weekStartOf(date)}` : '/history');
  }, [date, router]);
  return <ListSkeleton rows={3} />;
}
