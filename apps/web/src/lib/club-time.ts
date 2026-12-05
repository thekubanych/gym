'use client';

import { type IsoDate, todayInTimeZone } from '@club/shared';
import { useEffect, useState } from 'react';
import { useMe } from './me';

/**
 * Today in the club time zone, re-checked every 30 seconds:
 * after midnight the screens move to the new day by themselves.
 */
export function useClubToday(): IsoDate {
  const { club } = useMe();
  const [today, setToday] = useState(() => todayInTimeZone(club.timeZone));

  useEffect(() => {
    const update = () => setToday(todayInTimeZone(club.timeZone));
    const id = window.setInterval(update, 30_000);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', update);
    };
  }, [club.timeZone]);

  return today;
}
