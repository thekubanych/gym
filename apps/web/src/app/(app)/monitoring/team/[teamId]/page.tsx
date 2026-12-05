'use client';

import { Card } from '@club/ui';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Suspense } from 'react';
import {
  ExportButton,
  PercentBar,
  PeriodBar,
  StatusChip,
  SummaryTiles,
  usePeriod,
} from '@/components/monitoring';
import { ErrorState, ListSkeleton, PageTitle } from '@/components/states';
import { api, queryKeys } from '@/lib/api';
import { fullName } from '@/lib/format';

function TeamScreen() {
  const t = useTranslations('monitoring');
  const { teamId } = useParams<{ teamId: string }>();
  const period = usePeriod();
  const { from, to } = period;
  const query = useQuery({
    queryKey: queryKeys.monitoring('team', teamId, from, to),
    queryFn: () => api.monitoring.team(teamId, { from, to }),
  });

  return (
    <>
      <Link
        href={`/monitoring?${period.search}`}
        className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm text-text-2"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {t('title')}
      </Link>
      <PageTitle
        aside={
          <ExportButton scope="team" id={teamId} from={from} to={to} label={t('exportTeam')} />
        }
      >
        {query.data?.team.name ?? t('team')}
      </PageTitle>
      {query.data && (
        <p className="-mt-2 mb-3 text-sm text-text-2">
          {query.data.team.captain && (
            <>
              {t('captain')}: {fullName(query.data.team.captain)}
            </>
          )}
          {query.data.team.coach && (
            <>
              {' · '}
              {t('trainer')}: {fullName(query.data.team.coach)}
            </>
          )}
        </p>
      )}
      <p className="mb-3 text-sm">
        <Link
          href={`/cleanliness/team/${teamId}`}
          className="text-accent underline-offset-2 hover:underline"
        >
          {t('cleanliness')}
        </Link>
      </p>
      <PeriodBar period={period} />

      {query.isPending ? (
        <ListSkeleton rows={5} rowClass="h-14" />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <>
          <SummaryTiles s={query.data.total} />
          <Card className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-text-2">
                <tr>
                  <th className="sticky left-0 min-w-40 bg-surface p-2 text-left font-normal">
                    {t('name')}
                  </th>
                  <th className="hidden p-2 text-left font-normal lg:table-cell">{t('captain')}</th>
                  <th className="hidden p-2 text-left font-normal lg:table-cell">{t('trainer')}</th>
                  <th className="p-2 text-right font-normal">{t('completedShort')}</th>
                  <th className="p-2 text-right font-normal">{t('incompleteShort')}</th>
                  <th className="p-2 text-right font-normal">{t('pending')}</th>
                  <th className="p-2 text-right font-normal">{t('missed')}</th>
                  <th className="p-2 text-right font-normal">{t('minimums')}</th>
                  <th className="p-2 text-right font-normal">{t('percent')}</th>
                  <th className="p-2 text-right font-normal">{t('points')}</th>
                  <th className="p-2 text-right font-normal">{t('status.label')}</th>
                </tr>
              </thead>
              <tbody>
                {query.data.rows.map((p) => (
                  <tr key={p.id} className="border-t border-line hover:bg-surface-2">
                    <td className="sticky left-0 bg-surface p-2">
                      <Link
                        href={`/monitoring/person/${p.id}?${period.search}`}
                        className="block min-h-11 content-center text-accent"
                      >
                        {fullName(p)}
                        <span className="block text-xs text-text-2">
                          {p.login} · {t(`role.${p.role}`)}
                        </span>
                      </Link>
                    </td>
                    <td className="hidden p-2 lg:table-cell">
                      {p.captain ? fullName(p.captain) : '—'}
                    </td>
                    <td className="hidden p-2 lg:table-cell">
                      {p.coach ? fullName(p.coach) : '—'}
                    </td>
                    <td className="p-2 text-right tabular-nums">
                      {p.completed}/{p.assigned}
                    </td>
                    <td className="p-2 text-right tabular-nums">{p.incomplete}</td>
                    <td className="p-2 text-right tabular-nums">{p.pending}</td>
                    <td className="p-2 text-right tabular-nums">{p.missed}</td>
                    <td className="p-2 text-right tabular-nums">
                      <span className="text-accent">{p.minAchieved}</span>
                      <span className="text-text-2"> / </span>
                      <span className="text-danger">{p.minNotAchieved}</span>
                    </td>
                    <td className="p-2">
                      <PercentBar value={p.percent} />
                    </td>
                    <td className="p-2 text-right font-display tabular-nums">{p.totalPoints}</td>
                    <td className="p-2 text-right">
                      <StatusChip status={p.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <p className="mt-2 text-xs text-text-2">{t('legend')}</p>
        </>
      )}
    </>
  );
}

export default function MonitoringTeamPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={5} rowClass="h-14" />}>
      <TeamScreen />
    </Suspense>
  );
}
