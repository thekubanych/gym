'use client';

import { weekStartOf } from '@club/shared';
import { cn, Skeleton } from '@club/ui';
import { Check, ChevronRight, X } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useClubToday } from '@/lib/club-time';
import { useErrorText } from '@/lib/errors';
import { checkState, usePlan, useSavePlan } from '@/lib/plan';

/** Pinned on the captain's "Today": today's daily items, marked with one tap. */
export function PlanTodayCard() {
  const t = useTranslations('plan');
  const errorText = useErrorText();
  const today = useClubToday();
  const weekStart = weekStartOf(today);
  const plan = usePlan(weekStart);
  const save = useSavePlan(weekStart);

  if (plan.isPending) return <Skeleton className="h-40" />;
  if (plan.isError) return null;

  const items = plan.data.items.filter((i) => i.block === 'DAILY_CHECK' && i.isActive);
  const marked = items.filter((i) => checkState(plan.data, i.id, today) !== null).length;
  const open = marked < items.length;

  return (
    <section
      aria-labelledby="plan-today-title"
      className={cn(
        'rounded-xl border p-4',
        open ? 'border-accent bg-accent-soft' : 'border-line bg-surface',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="plan-today-title" className="font-display text-lg uppercase tracking-wide">
          {t('todayCard')}
        </h2>
        <span
          className={cn('text-sm tabular-nums', open ? 'font-medium text-accent' : 'text-text-2')}
        >
          {open ? t('markedOf', { done: marked, total: items.length }) : t('allMarked')}
        </span>
      </div>
      <ul className="mt-3 flex flex-col divide-y divide-line">
        {items.map((item) => {
          const state = checkState(plan.data, item.id, today);
          const set = (done: boolean) =>
            save.mutate({
              checks: [{ planItemId: item.id, date: today, done: state === done ? null : done }],
            });
          return (
            <li key={item.id} className="flex items-center justify-between gap-3 py-1.5">
              <span className="min-w-0">
                <span className="font-display text-base uppercase tracking-wide">{item.code}</span>
                {item.label !== item.code && (
                  <span className="ml-2 truncate text-sm text-text-2">{item.label}</span>
                )}
              </span>
              <div className="flex shrink-0 gap-1.5" role="group" aria-label={item.code}>
                <button
                  type="button"
                  aria-pressed={state === true}
                  aria-label={`${item.code}: ${t('done')}`}
                  onClick={() => set(true)}
                  className={cn(
                    'flex size-11 items-center justify-center rounded-[10px] border',
                    state === true
                      ? 'border-accent bg-accent text-on-accent'
                      : 'border-line bg-surface text-text-2 hover:text-text',
                  )}
                >
                  <Check className="size-5" aria-hidden />
                </button>
                <button
                  type="button"
                  aria-pressed={state === false}
                  aria-label={`${item.code}: ${t('notDone')}`}
                  onClick={() => set(false)}
                  className={cn(
                    'flex size-11 items-center justify-center rounded-[10px] border',
                    state === false
                      ? 'border-text-2 bg-surface-2 text-text'
                      : 'border-line bg-surface text-text-2 hover:text-text',
                  )}
                >
                  <X className="size-5" aria-hidden />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      {save.isError && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {errorText(save.error)}
        </p>
      )}
      <Link
        href="/plan"
        className="mt-2 inline-flex min-h-11 items-center gap-1 text-sm text-text-2 hover:text-text"
      >
        {t('openPlan')}
        <ChevronRight className="size-4" aria-hidden />
      </Link>
    </section>
  );
}
