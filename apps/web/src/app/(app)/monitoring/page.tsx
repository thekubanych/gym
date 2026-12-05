'use client';

import { type MonitoringTeamSummary } from '@club/shared';
import { Card } from '@club/ui';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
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
import { EmptyState, ErrorState, ListSkeleton, PageTitle } from '@/components/states';
import { api, queryKeys } from '@/lib/api';
import { fullName } from '@/lib/format';
import { useMe } from '@/lib/me';

function Overview() {
  const t = useTranslations('monitoring');
  const { user } = useMe();
  const period = usePeriod();
  const { from, to } = period;
  const query = useQuery({
    queryKey: queryKeys.monitoring('overview', 'all', from, to),
    queryFn: () => api.monitoring.overview({ from, to }),
  });

  // Teams under each trainer; teams without a trainer go last.
  const groups = new Map<
    string,
    { coach: MonitoringTeamSummary['coach']; teams: MonitoringTeamSummary[] }
  >();
  for (const team of query.data?.teams ?? []) {
    const key = team.coach?.id ?? 'none';
    const g = groups.get(key) ?? { coach: team.coach, teams: [] };
    g.teams.push(team);
    groups.set(key, g);
  }
  const list = [...groups.entries()].sort(([a], [b]) => (a === 'none' ? 1 : b === 'none' ? -1 : 0));
  const canExportCoach = user.role === 'HEAD_COACH' || user.role === 'ADMIN';

  return (
    <>
      <PageTitle aside={<ExportButton scope="all" from={from} to={to} label={t('exportAll')} />}>
        {t('title')}
      </PageTitle>
      <PeriodBar period={period} />

      {query.isPending ? (
        <ListSkeleton rows={4} rowClass="h-20" />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data.teams.length === 0 ? (
        <EmptyState>{t('noTeams')}</EmptyState>
      ) : (
        <>
          <SummaryTiles s={query.data.total} />
          <div className="mt-6 space-y-6">
            {list.map(([key, g]) => (
              <section key={key}>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h2 className="font-display text-xl">
                    {g.coach ? `${t('trainer')}: ${fullName(g.coach)}` : t('noTrainer')}
                  </h2>
                  {canExportCoach && g.coach && (
                    <ExportButton
                      scope="coach"
                      id={g.coach.id}
                      from={from}
                      to={to}
                      label={t('exportTrainer')}
                    />
                  )}
                </div>
                <Card className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-xs text-text-2">
                      <tr>
                        <th className="p-2 text-left font-normal">{t('team')}</th>
                        <th className="p-2 text-right font-normal">{t('people')}</th>
                        <th className="p-2 text-right font-normal">{t('completedOf')}</th>
                        <th className="p-2 text-right font-normal">{t('missed')}</th>
                        <th className="p-2 text-right font-normal">{t('percent')}</th>
                        <th className="p-2 text-right font-normal">{t('status.label')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {g.teams.map((team) => (
                        <tr key={team.id} className="border-t border-line hover:bg-surface-2">
                          <td className="max-w-48 p-2">
                            <Link
                              href={`/monitoring/team/${team.id}?${period.search}`}
                              className="block min-h-11 content-center text-accent"
                            >
                              {team.name}
                              {team.captain && (
                                <span className="block truncate text-xs text-text-2">
                                  {fullName(team.captain)}
                                </span>
                              )}
                            </Link>
                          </td>
                          <td className="p-2 text-right tabular-nums">{team.people}</td>
                          <td className="p-2 text-right tabular-nums">
                            {team.completed}/{team.assigned}
                          </td>
                          <td className="p-2 text-right tabular-nums">{team.missed}</td>
                          <td className="p-2">
                            <PercentBar value={team.percent} />
                          </td>
                          <td className="p-2 text-right">
                            <StatusChip status={team.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Card>
              </section>
            ))}

            {query.data.trainers && query.data.trainers.length > 0 && (
              <section>
                <h2 className="mb-2 font-display text-xl">{t('trainersOwn')}</h2>
                <Card className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <tbody>
                      {query.data.trainers.map((p) => (
                        <tr key={p.id} className="border-t border-line first:border-t-0">
                          <td className="p-2">
                            <Link
                              href={`/monitoring/person/${p.id}?${period.search}`}
                              className="block min-h-11 content-center text-accent"
                            >
                              {fullName(p)}
                            </Link>
                          </td>
                          <td className="p-2 text-right tabular-nums">
                            {p.completed}/{p.assigned}
                          </td>
                          <td className="p-2">
                            <PercentBar value={p.percent} />
                          </td>
                          <td className="p-2 text-right">
                            <StatusChip status={p.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Card>
              </section>
            )}
          </div>
        </>
      )}
    </>
  );
}

export default function MonitoringPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={4} rowClass="h-20" />}>
      <Overview />
    </Suspense>
  );
}
