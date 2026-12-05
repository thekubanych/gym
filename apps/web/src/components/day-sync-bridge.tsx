'use client';

import { type WeekDto } from '@club/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { queryKeys } from '@/lib/api';
import { daySync } from '@/lib/day-sync';

/** Sends days queued offline (also from before a reload) and keeps the cache fresh. */
export function DaySyncBridge() {
  const queryClient = useQueryClient();
  useEffect(
    () =>
      daySync.start((day, ownerId) => {
        queryClient.setQueryData(queryKeys.day(ownerId, day.date), day);
        // The weekly table that holds this day gets the saved copy.
        queryClient.setQueriesData<WeekDto>({ queryKey: ['week', ownerId] }, (week) =>
          week && week.dates.includes(day.date)
            ? { ...week, days: week.days.map((d) => (d.date === day.date ? day : d)) }
            : week,
        );
        void queryClient.invalidateQueries({ queryKey: ['daily-range'] });
        void queryClient.invalidateQueries({ queryKey: queryKeys.team });
        void queryClient.invalidateQueries({ queryKey: ['overview'] });
      }),
    [queryClient],
  );
  return null;
}
