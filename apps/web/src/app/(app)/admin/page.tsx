'use client';

import { isIsoDate, type OverviewPersonDto } from '@club/shared';
import { Card, cn, Input, Select } from '@club/ui';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { overviewStatuses } from '@/components/overview/status-tiles';
import { ReportExport } from '@/components/report-export';
import { ErrorState, ListSkeleton, PageTitle } from '@/components/states';
import { STATUS_STYLE } from '@/components/status-badge';
import { api, queryKeys } from '@/lib/api';
import { useClubToday } from '@/lib/club-time';
import { fullName } from '@/lib/format';

/** The administrator's day: who has met the minimum, who is below, who has not filled in. */
export default function AdminTodayPage() {
  const t = useTranslations('admin');
  const tStatus = useTranslations('status');
  const tCommon = useTranslations('common');
  const today = useClubToday();
  const [date, setDate] = useState(today);
  const [coachId, setCoachId] = useState('');
  const [teamId, setTeamId] = useState('');

  const overview = useQuery({
    queryKey: queryKeys.overview(date, coachId, teamId),
    queryFn: () =>
      api.overview({ date, coachId: coachId || undefined, teamId: teamId || undefined }),
  });
  // Options of the filters come from the unfiltered club.
  const club = useQuery({
    queryKey: queryKeys.overview(date),
    queryFn: () => api.overview({ date }),
  });

  const coaches = club.data?.coaches ?? [];
  const teams = (club.data?.teams ?? []).filter((x) => !coachId || x.coachId === coachId);
  const teamName = new Map((club.data?.teams ?? []).map((x) => [x.id, x.name]));

  return (
    <>
      <PageTitle aside={<ReportExport />}>{t('todayTitle')}</PageTitle>
      <div className="mb-4 grid gap-2 sm:grid-cols-3">
        <Select
          aria-label={t('filterCoach')}
          value={coachId}
          onChange={(e) => {
            setCoachId(e.target.value);
            setTeamId('');
          }}
        >
          <option value="">{t('allCoaches')}</option>
          {coaches.map((c) => (
            <option key={c.id} value={c.id}>
              {fullName(c)}
            </option>
          ))}
        </Select>
        <Select
          aria-label={t('filterTeam')}
          value={teamId}
          onChange={(e) => setTeamId(e.target.value)}
        >
          <option value="">{t('allTeams')}</option>
          {teams.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </Select>
        <Input
          type="date"
          aria-label={tCommon('date')}
          value={date}
          max={today}
          onChange={(e) => isIsoDate(e.target.value) && setDate(e.target.value)}
        />
      </div>

      {overview.isPending ? (
        <ListSkeleton rows={3} rowClass="h-40" />
      ) : overview.isError ? (
        <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />
      ) : (
        (() => {
          const people: OverviewPersonDto[] = [
            ...overview.data.teams.flatMap((x) => x.members),
            ...overview.data.unassigned,
          ];
          const statuses = overviewStatuses(overview.data.fullNormEnabled);
          return (
            <div
              className={cn(
                'grid gap-3',
                statuses.length === 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3',
              )}
            >
              {statuses.map((status) => {
                const style = STATUS_STYLE[status];
                const Icon = style.icon;
                const list = people
                  .filter((p) => p.status === status)
                  .sort(
                    (a, b) => b.totalPoints - a.totalPoints || a.lastName.localeCompare(b.lastName),
                  );
                return (
                  <Card key={status} className="flex flex-col">
                    <h2
                      className={cn(
                        'flex items-center justify-between gap-2 border-b border-line px-3 py-2.5',
                        style.text,
                      )}
                    >
                      <span className="flex items-center gap-1.5 text-[15px] font-medium">
                        <Icon className="size-4" aria-hidden />
                        {tStatus(status)}
                      </span>
                      <span className="font-display text-2xl tabular-nums">{list.length}</span>
                    </h2>
                    {list.length === 0 ? (
                      <p className="px-3 py-4 text-sm text-text-2">{t('emptyColumn')}</p>
                    ) : (
                      <ul className="divide-y divide-line">
                        {list.map((p) => (
                          <li key={p.id}>
                            <Link
                              href={`/admin/day/${p.id}?date=${overview.data.date}`}
                              className="flex min-h-11 items-center justify-between gap-2 px-3 py-2 hover:bg-surface-2"
                              title={t('editDay')}
                            >
                              <span className="min-w-0">
                                <span className="block truncate text-[15px]">{fullName(p)}</span>
                                <span className="block truncate text-xs text-text-2">
                                  {p.teamId ? teamName.get(p.teamId) : t('noTeam')}
                                </span>
                              </span>
                              <span className="flex shrink-0 items-center gap-1 font-display tabular-nums">
                                {p.totalPoints}
                                <ChevronRight className="size-4 text-text-2" aria-hidden />
                              </span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Card>
                );
              })}
            </div>
          );
        })()
      )}
    </>
  );
}
