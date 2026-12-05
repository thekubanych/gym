'use client';

import { CLEANLINESS_VIEWERS, type IsoDate, isIsoDate } from '@club/shared';
import { Button, Card, cn } from '@club/ui';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Fragment, Suspense, useEffect } from 'react';
import { EmptyState, ErrorState, ListSkeleton, PageTitle } from '@/components/states';
import { api, queryKeys } from '@/lib/api';
import { groupBySection, roomColor } from '@/lib/cleanliness';
import { useClubToday } from '@/lib/club-time';
import { formatDate, formatNumber, fullName } from '@/lib/format';
import { useMe } from '@/lib/me';
import { homeFor } from '@/lib/nav';

function shiftMonth(date: IsoDate, delta: number): IsoDate {
  const d = new Date(`${date.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + delta);
  return d.toISOString().slice(0, 10);
}

function Cell({ score, max }: { score: number | undefined; max: number }) {
  const locale = useLocale();
  if (score === undefined) return <span className="text-text-2">—</span>;
  const p = max > 0 ? score / max : 0;
  return (
    <span
      className={cn(
        'tabular-nums',
        p >= 0.8 ? 'text-accent' : p < 0.5 ? 'text-danger' : 'text-text',
      )}
    >
      {formatNumber(score, locale)}
    </span>
  );
}

/** The paper form of one house: items down, the checks of the month across. */
function TeamScreen() {
  const t = useTranslations('cleanliness');
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { teamId } = useParams<{ teamId: string }>();
  const { user } = useMe();
  const today = useClubToday();
  const allowed = CLEANLINESS_VIEWERS.includes(user.role);
  const asked = params.get('month');
  const anchor: IsoDate = asked && isIsoDate(asked) ? asked : today;

  useEffect(() => {
    if (!allowed) router.replace(homeFor(user));
  }, [allowed, router, user]);

  const month = anchor.slice(0, 7) + '-01';
  const query = useQuery({
    queryKey: queryKeys.cleanlinessTeam(teamId, month),
    queryFn: () => api.cleanliness.team(teamId, month),
    enabled: allowed,
  });
  if (!allowed) return null;

  const go = (delta: number) =>
    router.replace(`${pathname}?month=${shiftMonth(month, delta)}`, { scroll: false });
  const nextDisabled = shiftMonth(month, 1) > today;

  const data = query.data;
  return (
    <>
      <Link
        href="/cleanliness"
        className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm text-text-2"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {t('title')}
      </Link>
      <PageTitle>{data?.team.name ?? t('title')}</PageTitle>
      {data?.team.captain && (
        <p className="-mt-2 mb-3 text-sm text-text-2">
          {t('captain', { name: fullName(data.team.captain) })}
        </p>
      )}
      <div className="mb-4 flex items-center justify-between gap-2">
        <Button variant="ghost" size="icon" aria-label={t('prevMonth')} onClick={() => go(-1)}>
          <ChevronLeft aria-hidden />
        </Button>
        <div className="text-center font-medium first-letter:uppercase" aria-live="polite">
          {formatDate(month, locale, { month: 'long', year: 'numeric' })}
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('nextMonth')}
          disabled={nextDisabled}
          onClick={() => go(1)}
        >
          <ChevronRight aria-hidden />
        </Button>
      </div>

      {query.isPending ? (
        <ListSkeleton rows={6} rowClass="h-10" />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data.checks.length === 0 ? (
        <EmptyState>{t('noChecksMonth')}</EmptyState>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-text-2">
              <tr>
                <th
                  colSpan={2}
                  className="sticky left-0 z-10 min-w-44 bg-surface p-2 text-left font-normal"
                >
                  {t('item')}
                </th>
                {query.data.checks.map((c, i) => (
                  <th key={c.date} className="min-w-16 p-2 text-right font-normal">
                    <span className="block">{t('weekN', { n: i + 1 })}</span>
                    <span className="block tabular-nums">
                      {formatDate(c.date, locale, { day: 'numeric', month: 'short' })}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groupBySection(query.data.categories).map((g, gi) => {
                const room = roomColor(gi);
                return (
                  <Fragment key={g.section ?? ''}>
                    {g.items.map((cat, ci) => (
                      <tr
                        key={cat.id}
                        className={cn('border-t border-line', ci === 0 && 'border-t-2')}
                        style={ci === 0 ? { borderTopColor: room.color } : undefined}
                      >
                        {ci === 0 && (
                          // One merged cell per room, as on the paper form.
                          <th
                            scope="rowgroup"
                            rowSpan={g.items.length}
                            className="sticky left-0 z-10 w-9 min-w-9 p-0 text-center align-middle"
                            style={{ background: room.soft }}
                          >
                            <span
                              className="inline-block rotate-180 py-2 font-display text-sm uppercase leading-none tracking-wide [writing-mode:vertical-rl]"
                              style={{ color: room.color }}
                            >
                              {g.section ?? ''}
                            </span>
                          </th>
                        )}
                        <td
                          className="sticky left-9 z-10 min-w-36 bg-surface p-2"
                          style={{ boxShadow: `inset 3px 0 0 ${room.color}` }}
                        >
                          {cat.label}
                        </td>
                        {query.data.checks.map((c) => (
                          <td key={c.date} className="p-2 text-right">
                            <Cell
                              score={c.scores.find((s) => s.categoryId === cat.id)?.score}
                              max={cat.maxScore}
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </Fragment>
                );
              })}
              <tr className="border-t-2 border-line font-medium">
                <td colSpan={2} className="sticky left-0 bg-surface p-2">
                  {t('total')}
                </td>
                {query.data.checks.map((c) => (
                  <td key={c.date} className="p-2 text-right tabular-nums">
                    {formatNumber(c.total, locale)}/{c.max}
                  </td>
                ))}
              </tr>
              <tr className="text-xs text-text-2">
                <td colSpan={2} className="sticky left-0 bg-surface p-2">
                  {t('checkedByShort')}
                </td>
                {query.data.checks.map((c) => (
                  <td key={c.date} className="max-w-24 truncate p-2 text-right">
                    {c.inspector.firstName}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </Card>
      )}
      {query.data && query.data.checks.length > 0 && (
        <Card className="mt-3 ml-auto w-full max-w-xs p-0">
          <table className="w-full text-sm">
            <tbody>
              {query.data.checks.map((c, i) => (
                <tr key={c.date} className="border-b border-line">
                  <th scope="row" className="p-2 text-left font-medium">
                    {t('weekN', { n: i + 1 })}
                  </th>
                  <td className="p-2 text-right tabular-nums">
                    {formatNumber(c.total, locale)}/{c.max}
                  </td>
                </tr>
              ))}
              <tr className="bg-surface-2 font-medium">
                <th scope="row" className="p-2 text-left">
                  {t('total')}
                </th>
                <td className="p-2 text-right font-display text-lg tabular-nums">
                  {formatNumber(
                    query.data.checks.reduce((sum, c) => sum + c.total, 0),
                    locale,
                  )}
                  /{query.data.checks.reduce((sum, c) => sum + c.max, 0)}
                </td>
              </tr>
            </tbody>
          </table>
        </Card>
      )}
      {query.data && query.data.checks.some((c) => c.comment) && (
        <Card className="mt-3 flex flex-col gap-3 p-3">
          <h3 className="font-display text-lg uppercase tracking-wide">{t('comments')}</h3>
          {query.data.checks
            .filter((c) => c.comment)
            .map((c) => (
              <div key={c.date} className="flex flex-col gap-0.5 text-sm">
                <span className="text-text-2">
                  {formatDate(c.date, locale, { day: 'numeric', month: 'long' })} ·{' '}
                  {c.inspector.firstName}
                </span>
                <p>{c.comment}</p>
              </div>
            ))}
        </Card>
      )}
    </>
  );
}

export default function CleanlinessTeamPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={6} rowClass="h-10" />}>
      <TeamScreen />
    </Suspense>
  );
}
