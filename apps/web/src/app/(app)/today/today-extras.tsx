'use client';

import { PlanTodayCard } from '@/components/plan/plan-today-card';
import { PushCard } from '@/components/push-card';
import { useMe } from '@/lib/me';

/** Cards pinned on "Today" between the header and the exercises. */
export function TodayExtras() {
  const { user } = useMe();
  return (
    <>
      {user.role === 'CAPTAIN' && user.teamId && <PlanTodayCard />}
      <PushCard />
    </>
  );
}
