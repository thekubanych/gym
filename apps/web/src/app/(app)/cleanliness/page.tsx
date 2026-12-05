'use client';

import {
  addDays,
  CLEANLINESS_VIEWERS,
  type CleanlinessCheckDto,
  type CleanlinessWeekResponse,
  type IsoDate,
  isIsoDate,
  weekStartOf,
} from '@club/shared';
import { Button, Card, cn } from '@club/ui';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronLeft, ChevronRight, PenLine, Table2 } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Fragment, Suspense, useEffect, useState } from 'react';
import { EmptyState, ErrorState, ListSkeleton, PageTitle } from '@/components/states';
import { api, queryKeys } from '@/lib/api';
import { groupBySection } from '@/lib/cleanliness';
import { useClubToday } from '@/lib/club-time';
import { formatDate, formatNumber, fullName } from '@/lib/format';
import { useMe } from '@/lib/me';
import { homeFor } from '@/lib/nav';
import { ScoreDialog } from './score-dialog';

function percent(c: { total: number; max: number }): number {
  return c.max > 0 ? Math.round((c.total / c.max) * 100) : 0;
}

/** Points and a bar; the bar color follows the share of the maximum. */
function ScoreBar({ check }: { check: CleanlinessCheckDto }) {
  const locale = useLocale();
  const p = percent(check);
  return (
    <div className="flex min-w-24 flex-col items-end gap-1">
      <span className="font-display text-xl leading-none tabular-nums">
        {formatNumber(check.total, locale)}
        <span className="text-sm text-text-2">/{check.max}</span>
      </span>
      <span className="h-1.5 w-24 overflow-hidden rounded-full bg-surface-2" aria-hidden>
        <span
          className={cn(
            'block h-full rounded-full',
            p >= 80 ? 'bg-accent' : p >= 50 ? 'bg-warning' : 'bg-danger',
          )}
          style={{ width: `${p}%` }}
        />
      </span>
    </div>
  );
}

function TeamRow({
  board,
  team,
  check,
  editable,
  onScore,
}: {
  board: CleanlinessWeekResponse;
  team: CleanlinessWeekResponse['teams'][number];
  check: CleanlinessCheckDto | null;
  editable: boolean;
  onScore: () => void;
}) {
  const t = useTranslations('cleanliness');
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const captain = check?.captain ?? team.captain;
  const head = (
    <>
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate font-display text-lg uppercase tracking-wide">
          {team.name}
        </span>
        <span className="block truncate text-sm text-text-2">
          {captain ? fullName(captain) : t('noCaptain')}
        </span>
      </span>
      {check ? (
        <ScoreBar check={check} />
      ) : (
        <span className="text-sm text-text-2">{t('notChecked')}</span>
      )}
    </>
  );
  return (
    <Card className="overflow-hidden">
      {editable ? (
        <button
          type="button"
          onClick={onScore}
          className="flex min-h-16 w-full items-center gap-3 p-3 hover:bg-surface-2"
          aria-label={`${t(check ? 'edit' : 'score')}: ${team.name}`}
        >
          {head}
          <PenLine className="size-4 shrink-0 text-text-2" aria-hidden />
        </button>
      ) : check ? (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="flex min-h-16 w-full items-center gap-3 p-3 hover:bg-surface-2"
        >
          {head}
          <ChevronDown
            className={cn('size-4 shrink-0 text-text-2 transition-transform', open && 'rotate-180')}
            aria-hidden
          />
        </button>
      ) : (
        <div className="flex min-h-16 items-center gap-3 p-3">{head}</div>
      )}
      {check && (open || editable) && (
        <ul className="divide-y divide-line border-t border-line px-3 text-sm">
          {groupBySection(
            check.scores.flatMap((s) => board.categories.filter((c) => c.id === s.categoryId)),
          ).map((g) => (
            <Fragment key={g.section ?? ''}>
              {g.section && (
                <li className="pt-2 text-xs uppercase tracking-wide text-text-2">{g.section}</li>
              )}
              {g.items.map((c) => {
                const s = check.scores.find((x) => x.categoryId === c.id)!;
                return (
                  <li key={c.id} className="flex justify-between gap-2 py-2">
                    <span className="truncate text-text-2">{c.label}</span>
                    <span className="tabular-nums">
                      {formatNumber(s.score, locale)}/{s.maxScore}
                    </span>
                  </li>
                );
              })}
            </Fragment>
          ))}
          {check.comment && <li className="py-2 text-sm">{check.comment}</li>}
          <li className="py-2 text-xs text-text-2">
            {t('checkedBy', { name: fullName(check.inspector) })}
          </li>
        </ul>
      )}
      <Link
        href={`/cleanliness/team/${team.id}`}
        className="flex min-h-11 items-center gap-2 border-t border-line px-3 text-sm text-accent hover:bg-surface-2"
      >
        <Table2 className="size-4" aria-hidden />
        {t('monthTable')}
      </Link>
    </Card>
  );
}

function CleanlinessScreen() {
  const t = useTranslations('cleanliness');
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { user } = useMe();
  const today = useClubToday();
  const allowed = CLEANLINESS_VIEWERS.includes(user.role);
  const asked = params.get('week');
  const weekStart = weekStartOf(asked && isIsoDate(asked) && asked <= today ? asked : today);
  const [scoring, setScoring] = useState<{ teamId: string; date: IsoDate } | null>(null);

  useEffect(() => {
    if (!allowed) router.replace(homeFor(user));
  }, [allowed, router, user]);

  const board = useQuery({
    queryKey: queryKeys.cleanliness(weekStart),
    queryFn: () => api.cleanliness.week(weekStart),
    enabled: allowed,
  });

  if (!allowed) return null;

  const goWeek = (next: IsoDate) => {
    router.replace(`${pathname}?week=${next}`, { scroll: false });
  };
  const nextWeek = addDays(weekStart, 7);

  // A new check goes on the latest day the inspector may still score.
  const defaultDate = board.data?.editableDates.at(-1) ?? null;

  return (
    <>
      <PageTitle>{t('title')}</PageTitle>
      <div className="mb-4 flex items-center justify-between gap-2">
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('prevWeek')}
          onClick={() => goWeek(addDays(weekStart, -7))}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <div className="text-center font-medium tabular-nums" aria-live="polite">
          {formatDate(weekStart, locale, { day: 'numeric', month: 'short' })} —{' '}
          {formatDate(addDays(weekStart, 6), locale, { day: 'numeric', month: 'short' })}
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('nextWeek')}
          disabled={nextWeek > today}
          onClick={() => goWeek(nextWeek)}
        >
          <ChevronRight aria-hidden />
        </Button>
      </div>

      {board.isPending ? (
        <ListSkeleton rows={4} rowClass="h-16" />
      ) : board.isError ? (
        <ErrorState error={board.error} onRetry={() => void board.refetch()} />
      ) : board.data.categories.length === 0 ? (
        <EmptyState>{t(user.role === 'ADMIN' ? 'notSetUpAdmin' : 'notSetUp')}</EmptyState>
      ) : board.data.teams.length === 0 ? (
        <EmptyState />
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {board.data.teams.map((team) => {
            // One check per team per week, on the day of the visit.
            const check = board.data.checks.find((c) => c.teamId === team.id) ?? null;
            const date = check?.date ?? defaultDate;
            return (
              <li key={team.id}>
                <TeamRow
                  board={board.data}
                  team={team}
                  check={check}
                  editable={date !== null && board.data.editableDates.includes(date)}
                  onScore={() => date && setScoring({ teamId: team.id, date })}
                />
              </li>
            );
          })}
        </ul>
      )}

      {scoring && board.data && (
        <ScoreDialog
          board={board.data}
          teamId={scoring.teamId}
          date={scoring.date}
          check={
            board.data.checks.find((c) => c.teamId === scoring.teamId && c.date === scoring.date) ??
            null
          }
          onClose={() => setScoring(null)}
        />
      )}
    </>
  );
}

export default function CleanlinessPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={4} rowClass="h-16" />}>
      <CleanlinessScreen />
    </Suspense>
  );
}
