'use client';

import { type MonitoringCell } from '@club/shared';
import { Card } from '@club/ui';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Suspense } from 'react';
import {
  CellChip,
  ExportButton,
  PercentBar,
  PeriodBar,
  RequirementChip,
  StatusChip,
  SummaryTiles,
  usePeriod,
} from '@/components/monitoring';
import { EmptyState, ErrorState, ListSkeleton, PageTitle } from '@/components/states';
import { api, queryKeys } from '@/lib/api';
import { formatDate, formatStamp, fullName } from '@/lib/format';
import { useMe } from '@/lib/me';

function TaskList({ cells, empty }: { cells: MonitoringCell[]; empty: string }) {
  const t = useTranslations('monitoring');
  const locale = useLocale();
  const { club } = useMe();
  if (cells.length === 0) return <EmptyState>{empty}</EmptyState>;
  return (
    <Card className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-xs text-text-2">
          <tr>
            <th className="p-2 text-left font-normal">{t('date')}</th>
            <th className="p-2 text-left font-normal">{t('exercise')}</th>
            <th className="p-2 text-right font-normal">{t('minimum')}</th>
            <th className="p-2 text-right font-normal">{t('actual')}</th>
            <th className="p-2 text-right font-normal">{t('points')}</th>
            <th className="p-2 text-left font-normal">{t('state')}</th>
            <th className="p-2 text-left font-normal">{t('submitted')}</th>
          </tr>
        </thead>
        <tbody>
          {cells.map((c) => (
            <tr key={`${c.date}.${c.exerciseId}`} className="border-t border-line">
              <td className="whitespace-nowrap p-2 tabular-nums">
                {formatDate(c.date, locale, { day: 'numeric', month: 'short' })}
              </td>
              <td className="p-2">{c.label}</td>
              <td className="p-2 text-right tabular-nums">{c.min}</td>
              <td className="p-2 text-right tabular-nums">{c.value}</td>
              <td className="p-2 text-right tabular-nums">{c.points}</td>
              <td className="p-2">
                <CellChip state={c.state} />
              </td>
              <td className="whitespace-nowrap p-2 text-xs text-text-2">
                {c.enteredAt ? formatStamp(c.enteredAt, locale, club.timeZone) : '—'}
                {c.enteredBy && <span className="block">{fullName(c.enteredBy)}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function PersonScreen() {
  const t = useTranslations('monitoring');
  const locale = useLocale();
  const { club } = useMe();
  const { personId } = useParams<{ personId: string }>();
  const period = usePeriod();
  const { from, to } = period;
  const query = useQuery({
    queryKey: queryKeys.monitoring('person', personId, from, to),
    queryFn: () => api.monitoring.person(personId, { from, to }),
  });
  const data = query.data;
  const back = data?.person.teamId
    ? `/monitoring/team/${data.person.teamId}?${period.search}`
    : `/monitoring?${period.search}`;

  return (
    <>
      <Link
        href={back}
        className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm text-text-2"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {data?.person.teamName ?? t('title')}
      </Link>
      <PageTitle
        aside={
          <ExportButton
            scope="person"
            id={personId}
            from={from}
            to={to}
            label={t('exportPerson')}
          />
        }
      >
        {data ? fullName(data.person) : t('title')}
      </PageTitle>
      {data && (
        <p className="-mt-2 mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-text-2">
          <span>
            {data.person.login} · {t(`role.${data.person.role}`)}
          </span>
          {data.person.captain && (
            <span>
              {t('captain')}: {fullName(data.person.captain)}
            </span>
          )}
          {data.person.coach && (
            <span>
              {t('trainer')}: {fullName(data.person.coach)}
            </span>
          )}
          {data.person.teamId && (
            <Link
              href={`/cleanliness/team/${data.person.teamId}`}
              className="text-accent underline-offset-2 hover:underline"
            >
              {t('cleanliness')}
            </Link>
          )}
          <StatusChip status={data.summary.status} />
        </p>
      )}
      <PeriodBar period={period} />

      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : !data ? (
        <ListSkeleton rows={6} rowClass="h-12" />
      ) : data.cells.length === 0 ? (
        <EmptyState>{t('noTasks')}</EmptyState>
      ) : (
        <div className="space-y-6">
          <SummaryTiles s={data.summary} />
          <p className="text-sm text-text-2">
            {t('requirementsLine', {
              achieved: data.summary.requirementsAchieved,
              remaining: data.summary.requirementsRemaining,
              total: data.summary.requirementsTotal,
            })}
          </p>

          <section>
            <h2 className="mb-2 font-display text-xl">{t('requirements')}</h2>
            <Card className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-text-2">
                  <tr>
                    <th className="sticky left-0 bg-surface p-2 text-left font-normal">
                      {t('requirement.label')}
                    </th>
                    <th className="p-2 text-right font-normal">{t('minPerDay')}</th>
                    <th className="p-2 text-right font-normal">{t('perUnit')}</th>
                    <th className="p-2 text-right font-normal">{t('daysAtMin')}</th>
                    <th className="p-2 text-right font-normal">{t('required')}</th>
                    <th className="p-2 text-right font-normal">{t('actual')}</th>
                    <th className="p-2 text-right font-normal">{t('missing')}</th>
                    <th className="p-2 text-right font-normal">{t('pointsAtMin')}</th>
                    <th className="p-2 text-right font-normal">{t('status.label')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.requirements.map((r) => (
                    <tr key={r.exerciseId} className="border-t border-line">
                      <td className="sticky left-0 bg-surface p-2">{r.label}</td>
                      <td className="p-2 text-right tabular-nums">{r.minPerDay}</td>
                      <td className="p-2 text-right tabular-nums">{r.pointsPerUnit}</td>
                      <td className="p-2 text-right tabular-nums">
                        {r.daysAchieved}/{r.days}
                      </td>
                      <td className="p-2 text-right tabular-nums">{r.required}</td>
                      <td className="p-2 text-right font-medium tabular-nums">{r.actual}</td>
                      <td
                        className={`p-2 text-right tabular-nums ${r.missing > 0 ? 'text-danger' : ''}`}
                      >
                        {r.missing}
                      </td>
                      <td className="p-2 text-right tabular-nums">
                        <span className="font-medium">{r.actualPoints}</span>
                        <span className="text-text-2"> / {r.requiredPoints}</span>
                      </td>
                      <td className="p-2 text-right">
                        <RequirementChip state={r.state} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          </section>

          <section>
            <h2 className="mb-2 font-display text-xl">{t('incompleteTasks')}</h2>
            <TaskList
              cells={data.cells.filter((c) => c.state !== 'DONE').reverse()}
              empty={t('nothingIncomplete')}
            />
          </section>

          <section>
            <h2 className="mb-2 font-display text-xl">{t('completedTasks')}</h2>
            <TaskList
              cells={data.cells.filter((c) => c.state === 'DONE').reverse()}
              empty={t('nothingCompleted')}
            />
          </section>

          <section>
            <h2 className="mb-2 font-display text-xl">{t('byDay')}</h2>
            <Card className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-text-2">
                  <tr>
                    <th className="p-2 text-left font-normal">{t('date')}</th>
                    <th className="p-2 text-right font-normal">{t('completedOf')}</th>
                    <th className="p-2 text-right font-normal">{t('percent')}</th>
                    <th className="p-2 text-right font-normal">{t('points')}</th>
                    <th className="p-2 text-left font-normal">{t('submitted')}</th>
                  </tr>
                </thead>
                <tbody>
                  {[...data.days].reverse().map((d) => (
                    <tr key={d.date} className="border-t border-line">
                      <td className="whitespace-nowrap p-2 tabular-nums">
                        {formatDate(d.date, locale, {
                          weekday: 'short',
                          day: 'numeric',
                          month: 'short',
                        })}
                      </td>
                      <td className="p-2 text-right tabular-nums">
                        {d.completed}/{d.assigned}
                      </td>
                      <td className="p-2">
                        <PercentBar
                          value={d.assigned ? Math.round((d.completed / d.assigned) * 100) : 0}
                        />
                      </td>
                      <td className="p-2 text-right tabular-nums">{d.totalPoints}</td>
                      <td className="whitespace-nowrap p-2 text-xs text-text-2">
                        {d.enteredAt
                          ? formatStamp(d.enteredAt, locale, club.timeZone)
                          : t('notSubmitted')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          </section>
        </div>
      )}
    </>
  );
}

export default function MonitoringPersonPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={6} rowClass="h-12" />}>
      <PersonScreen />
    </Suspense>
  );
}
