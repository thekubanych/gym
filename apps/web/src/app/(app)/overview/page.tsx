'use client';

import { isIsoDate, type OverviewPersonDto, type OverviewTeamDto } from '@club/shared';
import { Button, Card, Input, Label } from '@club/ui';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, ClipboardList, Crown } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { StatusCountChips, StatusTiles } from '@/components/overview/status-tiles';
import { PeopleSearch } from '@/components/people/people-search';
import { ReportExport } from '@/components/report-export';
import { EmptyState, ErrorState, ListSkeleton, PageTitle } from '@/components/states';
import { StatusBadge } from '@/components/status-badge';
import { api, queryKeys } from '@/lib/api';
import { useClubToday } from '@/lib/club-time';
import { formatDate, fullName } from '@/lib/format';
import { useMe } from '@/lib/me';
import { homeFor } from '@/lib/nav';

function PersonRow({ person, isCaptain }: { person: OverviewPersonDto; isCaptain?: boolean }) {
  return (
    <Link
      href={`/people/${person.id}`}
      className="-mx-1 flex min-h-11 items-center justify-between gap-2 rounded-lg px-1 py-2 hover:bg-surface-2"
    >
      <span className="flex min-w-0 items-center gap-1.5 text-[15px]">
        {isCaptain && <Crown className="size-4 shrink-0 text-accent" aria-hidden />}
        <span className="truncate">{fullName(person)}</span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <span className="font-display tabular-nums">{person.totalPoints}</span>
        <StatusBadge status={person.status} compact />
        <ChevronRight className="size-4 text-text-2" aria-hidden />
      </span>
    </Link>
  );
}

function TeamCard({ team, fullNormEnabled }: { team: OverviewTeamDto; fullNormEnabled: boolean }) {
  const t = useTranslations('overview');
  const [open, setOpen] = useState(false);
  return (
    <Card className="p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-lg uppercase tracking-wide">{team.name}</h3>
          {team.captain && <div className="text-sm text-text-2">{fullName(team.captain)}</div>}
        </div>
        <StatusCountChips counts={team.counts} fullNormEnabled={fullNormEnabled} />
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="-ml-2"
        >
          <ChevronDown
            className={open ? 'rotate-180 transition-transform' : 'transition-transform'}
            aria-hidden
          />
          {open ? t('collapse') : t('expand')}
        </Button>
        <Button variant="ghost" size="sm" asChild>
          <Link href={`/plan?team=${team.id}`}>
            <ClipboardList aria-hidden />
            {t('openPlan')}
          </Link>
        </Button>
      </div>
      {open && (
        <ul className="mt-1 divide-y divide-line">
          {team.members.map((m) => (
            <li key={m.id}>
              <PersonRow person={m} isCaptain={m.id === team.captain?.id} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Coaches and the head coach: who has reached the minimum on the chosen day. */
export default function OverviewPage() {
  const t = useTranslations('overview');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const router = useRouter();
  const { user } = useMe();
  const today = useClubToday();
  const [date, setDate] = useState(today);
  const allowed = user.role === 'COACH' || user.role === 'HEAD_COACH';

  useEffect(() => {
    if (!allowed) router.replace(homeFor(user));
  }, [allowed, router, user]);

  const overview = useQuery({
    queryKey: queryKeys.overview(date),
    queryFn: () => api.overview({ date }),
    enabled: allowed,
  });

  if (!allowed) return null;

  return (
    <>
      <PageTitle
        aside={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <ReportExport />
            <Label htmlFor="overview-date" className="sr-only">
              {tCommon('date')}
            </Label>
            <Input
              id="overview-date"
              type="date"
              value={date}
              max={today}
              onChange={(e) => isIsoDate(e.target.value) && setDate(e.target.value)}
              className="w-44"
            />
          </div>
        }
      >
        {t('title')}
      </PageTitle>
      <PeopleSearch />

      {overview.isPending ? (
        <ListSkeleton rows={4} rowClass="h-24" />
      ) : overview.isError ? (
        <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />
      ) : (
        <>
          <h2 className="mb-2 text-sm text-text-2 first-letter:uppercase">
            {t('summary')} ·{' '}
            {formatDate(overview.data.date, locale, {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            })}
          </h2>
          <StatusTiles
            counts={overview.data.counts}
            fullNormEnabled={overview.data.fullNormEnabled}
          />
          {overview.data.unassigned.length > 0 && (
            <Card className="mt-4 p-3">
              <h2 className="text-sm uppercase tracking-wide text-text-2">{t('withoutTeam')}</h2>
              <ul className="mt-1 divide-y divide-line">
                {overview.data.unassigned.map((p) => (
                  <li key={p.id}>
                    <PersonRow person={p} />
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {overview.data.teams.length === 0 ? (
            <div className="mt-4">
              <EmptyState>{t('noTeams')}</EmptyState>
            </div>
          ) : overview.data.coaches ? (
            <div className="mt-6 flex flex-col gap-6">
              {overview.data.coaches.map((coach) => {
                const teams = overview.data.teams.filter((x) => coach.teamIds.includes(x.id));
                return (
                  <section key={coach.id}>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-medium">
                        <Link href={`/people/${coach.id}`} className="hover:underline">
                          {fullName(coach)}
                        </Link>
                      </h2>
                      <StatusCountChips
                        counts={coach.counts}
                        fullNormEnabled={overview.data.fullNormEnabled}
                      />
                    </div>
                    <div className="grid gap-3 border-l-2 border-line pl-3 lg:grid-cols-2">
                      {teams.length === 0 ? (
                        <EmptyState />
                      ) : (
                        teams.map((team) => (
                          <TeamCard
                            key={team.id}
                            team={team}
                            fullNormEnabled={overview.data.fullNormEnabled}
                          />
                        ))
                      )}
                    </div>
                  </section>
                );
              })}
              {(() => {
                const rest = overview.data.teams.filter(
                  (x) => !overview.data.coaches!.some((c) => c.teamIds.includes(x.id)),
                );
                return rest.length > 0 ? (
                  <section>
                    <h2 className="mb-2 text-sm uppercase tracking-wide text-text-2">
                      {t('unassigned')}
                    </h2>
                    <div className="grid gap-3 lg:grid-cols-2">
                      {rest.map((team) => (
                        <TeamCard
                          key={team.id}
                          team={team}
                          fullNormEnabled={overview.data.fullNormEnabled}
                        />
                      ))}
                    </div>
                  </section>
                ) : null;
              })()}
            </div>
          ) : (
            <section className="mt-6">
              <h2 className="mb-2 text-sm uppercase tracking-wide text-text-2">{t('teams')}</h2>
              <div className="grid gap-3 lg:grid-cols-2">
                {overview.data.teams.map((team) => (
                  <TeamCard
                    key={team.id}
                    team={team}
                    fullNormEnabled={overview.data.fullNormEnabled}
                  />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </>
  );
}
