'use client';

import {
  type RatingPeriod,
  type ReportLocale,
  type RatingPersonDto,
  type RatingResponse,
  type RatingTeamDto,
  type RatingTrendPoint,
} from '@club/shared';
import { Button, Card, Input, Label, Select } from '@club/ui';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { Segmented } from '@/components/segmented';
import { EmptyState, ErrorState, ListSkeleton, PageTitle } from '@/components/states';
import { api, queryKeys } from '@/lib/api';
import { useClubToday } from '@/lib/club-time';
import { useErrorText } from '@/lib/errors';
import { saveFile } from '@/lib/save-file';
import { formatDate, formatNumber, fullName } from '@/lib/format';
import { useMe } from '@/lib/me';

function Tile({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <Card className="p-4">
      <div className="text-xs text-text-2">{label}</div>
      <div className="mt-1 font-display text-3xl tabular-nums">{value}</div>
      {hint && <div className="mt-1 truncate text-xs text-text-2">{hint}</div>}
    </Card>
  );
}

/** One horizontal bar: thin, one hue, the value printed at the end (direct label). */
function BarRow({
  rank,
  label,
  sub,
  value,
  display,
  max,
  title,
  indent = false,
  href,
}: {
  href?: string;
  rank?: number;
  indent?: boolean;
  label: string;
  sub?: string;
  value: number;
  display: string;
  max: number;
  title?: string;
}) {
  const width = max > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0;
  return (
    <li className={indent ? 'py-2 pl-6' : 'py-2'} title={title}>
      <div className="flex items-baseline justify-between gap-3">
        <div className="flex min-w-0 items-baseline gap-2">
          {rank !== undefined && (
            <span className="w-5 shrink-0 text-right text-xs tabular-nums text-text-2">{rank}</span>
          )}
          {href ? (
            <Link
              href={href}
              className="truncate text-[15px] text-accent underline-offset-2 hover:underline"
            >
              {label}
            </Link>
          ) : (
            <span className="truncate text-[15px]">{label}</span>
          )}
        </div>
        <span className="shrink-0 font-display text-lg tabular-nums">{display}</span>
      </div>
      <div
        className={`${rank === undefined ? 'mt-1' : 'ml-7 mt-1'} h-1.5 rounded-full bg-surface-2`}
        aria-hidden
      >
        <div
          className="h-full rounded-r-[4px] rounded-l-full bg-accent"
          style={{ width: `${width}%` }}
        />
      </div>
      {sub && (
        <div
          className={
            rank === undefined ? 'mt-1 text-xs text-text-2' : 'ml-7 mt-1 text-xs text-text-2'
          }
        >
          {sub}
        </div>
      )}
    </li>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="mb-2 font-display text-xl">{title}</h2>
      <Card className="px-4 py-2">
        <ul className="divide-y divide-line">{children}</ul>
      </Card>
    </section>
  );
}

/** Teams side by side: points of the diary and the grade of the inspector over the period. */
function TeamCompare({ data }: { data: RatingResponse }) {
  const t = useTranslations('dashboard');
  const locale = useLocale();
  if (data.teams.length === 0) return null;
  const rows = [...data.teams].sort((a, b) => b.totalPoints - a.totalPoints);
  return (
    <section className="mt-6">
      <h2 className="mb-2 font-display text-xl">{t('compare')}</h2>
      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-xs text-text-2">
            <tr>
              <th className="p-2 text-left font-normal">{t('compareTeam')}</th>
              <th className="p-2 text-right font-normal">{t('comparePoints')}</th>
              <th className="p-2 text-right font-normal">{t('compareClean')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((team) => (
              <tr key={team.id} className="border-t border-line">
                <td className="max-w-40 truncate p-2">
                  <Link
                    href={`/monitoring/team/${team.id}`}
                    className="text-accent underline-offset-2 hover:underline"
                  >
                    {team.name}
                  </Link>
                  {team.captain && (
                    <span className="block truncate text-xs text-text-2">
                      {fullName(team.captain)}
                    </span>
                  )}
                </td>
                <td className="p-2 text-right font-display text-base tabular-nums">
                  {formatNumber(team.totalPoints, locale)}
                </td>
                <td className="p-2 text-right tabular-nums">
                  {team.inspectorScore ? (
                    <Link
                      href={`/cleanliness/team/${team.id}`}
                      className="block text-accent underline-offset-2 hover:underline"
                    >
                      <span className="font-display text-base">
                        {formatNumber(team.inspectorScore.total, locale)}
                      </span>
                      <span className="text-text-2">/{team.inspectorScore.max}</span>
                      <span className="block text-xs text-text-2">{team.inspectorPercent}%</span>
                    </Link>
                  ) : (
                    <span className="text-text-2">{t('noGrade')}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </section>
  );
}

/**
 * The club tree: head coach → coaches → each coach's captains → the participants of every captain.
 * Everyone stands under one head coach; a coach without teams is listed with no captains.
 */
function Structure({ data }: { data: RatingResponse }) {
  const t = useTranslations('dashboard');
  const maxPoints = Math.max(1, ...data.participants.map((p) => p.totalPoints));
  const groups = new Map<
    string,
    { coach: { id: string; firstName: string; lastName: string } | null; teams: RatingTeamDto[] }
  >();
  for (const team of data.teams) {
    const key = team.coach?.id ?? 'none';
    const g = groups.get(key) ?? { coach: team.coach, teams: [] };
    g.teams.push(team);
    groups.set(key, g);
  }
  // Coaches known to the head coach come first, in rating order, even without teams.
  for (const c of data.coaches ?? []) {
    if (!groups.has(c.id)) groups.set(c.id, { coach: c, teams: [] });
  }
  const order = new Map((data.coaches ?? []).map((c) => [c.id, c.rank]));
  const list = [...groups.entries()].sort(
    ([a], [b]) => (order.get(a) ?? 999) - (order.get(b) ?? 999),
  );

  return (
    <section className="mt-6">
      <h2 className="mb-2 font-display text-xl">{t('structure')}</h2>
      {data.headCoach && (
        <p className="mb-2 text-sm text-text-2">
          {t('headCoach')}: <span className="text-text">{fullName(data.headCoach)}</span>
        </p>
      )}
      <div className="space-y-4">
        {list.map(([key, g]) => {
          const stats = data.coaches?.find((c) => c.id === key);
          const people = g.teams.reduce((n, x) => n + x.people, 0);
          const points = g.teams.reduce((n, x) => n + x.totalPoints, 0);
          const percent =
            stats?.percent ??
            (g.teams.length
              ? Math.round(g.teams.reduce((n, x) => n + x.percent, 0) / g.teams.length)
              : 0);
          return (
            <Card key={key} className="px-4 py-2">
              <ul className="divide-y divide-line">
                <BarRow
                  label={g.coach ? fullName(g.coach) : t('noCoachGroup')}
                  sub={`${t('teamsCount', { count: g.teams.length })} · ${t('ofPeople', { count: people })} · ${t('points', { count: points })}`}
                  value={percent}
                  display={`${percent}%`}
                  max={100}
                />
                {g.teams.map((team) => {
                  const captain = data.captains.find((c) => c.teamId === team.id);
                  const members = data.participants.filter((p) => p.teamId === team.id);
                  return (
                    <li key={team.id} className="py-1">
                      <ul>
                        {captain ? (
                          <BarRow
                            indent
                            href={`/monitoring/person/${captain.id}`}
                            label={`${t('captainRole')}: ${fullName(captain)}`}
                            sub={`${team.name} · ${t('teamResult', { value: captain.teamPercent })} · ${
                              captain.inspectorPercent !== null
                                ? t('inspectorResult', { value: captain.inspectorPercent })
                                : t('noGrade')
                            }`}
                            value={captain.finalScore}
                            display={`${captain.finalScore}%`}
                            max={100}
                            title={t('score')}
                          />
                        ) : (
                          <BarRow
                            indent
                            href={`/monitoring/team/${team.id}`}
                            label={team.name}
                            sub={t('ofPeople', { count: team.people })}
                            value={team.percent}
                            display={`${team.percent}%`}
                            max={100}
                          />
                        )}
                        {members.length > 0 && (
                          <li className="pl-12 pt-1 text-xs">
                            <Link
                              href={`/monitoring/team/${team.id}`}
                              className="text-accent underline-offset-2 hover:underline"
                            >
                              {t('fullResults')}
                            </Link>
                            {' · '}
                            <Link
                              href={`/cleanliness/team/${team.id}`}
                              className="text-accent underline-offset-2 hover:underline"
                            >
                              {t('cleanTable')}
                            </Link>
                          </li>
                        )}
                        {members.map((p) => (
                          <li key={p.id} className="py-1.5 pl-12">
                            <div className="flex items-baseline justify-between gap-3">
                              <Link
                                href={`/monitoring/person/${p.id}`}
                                className="truncate text-sm text-accent underline-offset-2 hover:underline"
                              >
                                {fullName(p)}
                              </Link>
                              <span className="shrink-0 font-display tabular-nums">
                                {p.totalPoints}
                              </span>
                            </div>
                            <div className="mt-1 h-1 rounded-full bg-surface-2" aria-hidden>
                              <div
                                className="h-full rounded-r-[4px] rounded-l-full bg-accent"
                                style={{
                                  width: `${Math.max(2, Math.round((p.totalPoints / maxPoints) * 100))}%`,
                                }}
                              />
                            </div>
                            <div className="mt-0.5 text-xs text-text-2">
                              {t('daysMet', { met: p.minMetWeeks, days: p.weeks })} ·{' '}
                              {t('points', { count: p.totalPoints })}
                            </div>
                          </li>
                        ))}
                      </ul>
                    </li>
                  );
                })}
              </ul>
            </Card>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-text-2">
        {t('formula', { team: data.teamWeight, inspector: 100 - data.teamWeight })}
      </p>
    </section>
  );
}

/** Points per day. Bars are anchored to the baseline; hover or focus shows the exact values. */
function TrendChart({ trend, locale }: { trend: RatingTrendPoint[]; locale: string }) {
  const t = useTranslations('dashboard');
  const [active, setActive] = useState<number | null>(null);
  const W = 640;
  const H = 170;
  const padL = 52;
  const padB = 22;
  const top = 8;
  const max = Math.max(1, ...trend.map((p) => p.totalPoints));
  const step = (W - padL) / trend.length;
  const barW = Math.max(3, Math.min(28, step - 4));
  const y = (v: number) => top + (H - top - padB) * (1 - v / max);
  const every = Math.ceil(trend.length / 8);
  const a = active !== null ? trend[active] : null;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={t('trend')}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line
              x1={padL}
              x2={W}
              y1={y(max * f)}
              y2={y(max * f)}
              stroke="var(--line)"
              strokeWidth={1}
            />
            <text
              x={padL - 6}
              y={y(max * f) + 4}
              textAnchor="end"
              fontSize={11}
              fill="var(--text-2)"
            >
              {Math.round(max * f)}
            </text>
          </g>
        ))}
        {trend.map((p, i) => {
          const x = padL + i * step + (step - barW) / 2;
          const h = Math.max(p.totalPoints > 0 ? 2 : 0, y(0) - y(p.totalPoints));
          return (
            <g key={p.date}>
              {/* wider invisible target: easier to hit than the bar itself */}
              <rect
                x={padL + i * step}
                y={top}
                width={step}
                height={H - top - padB}
                fill="transparent"
                tabIndex={0}
                aria-label={`${formatDate(p.date, locale, { day: 'numeric', month: 'long' })}: ${t('points', { count: p.totalPoints })}`}
                onMouseEnter={() => setActive(i)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
              />
              <rect
                x={x}
                y={y(p.totalPoints)}
                width={barW}
                height={h}
                rx={3}
                fill="var(--accent)"
                opacity={active === null || active === i ? 1 : 0.55}
                pointerEvents="none"
              />
              {i % every === 0 && (
                <text
                  x={x + barW / 2}
                  y={H - 6}
                  textAnchor="middle"
                  fontSize={11}
                  fill="var(--text-2)"
                >
                  {formatDate(p.date, locale, { day: 'numeric', month: 'numeric' })}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {a && (
        <div
          role="status"
          className="pointer-events-none absolute right-2 top-0 rounded-lg border border-line bg-surface px-3 py-2 text-sm shadow-lg"
        >
          <div className="text-xs text-text-2">
            {formatDate(a.date, locale, { weekday: 'long', day: 'numeric', month: 'long' })}
          </div>
          <div className="tabular-nums">{t('points', { count: a.totalPoints })}</div>
          <div className="text-xs text-text-2 tabular-nums">
            {a.metCount} {t('metCount')}
          </div>
        </div>
      )}
      {/* the same data as a table for screen readers */}
      <table className="sr-only">
        <caption>{t('trend')}</caption>
        <tbody>
          {trend.map((p) => (
            <tr key={p.date}>
              <th scope="row">{p.date}</th>
              <td>{p.totalPoints}</td>
              <td>{p.metCount}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function DashboardPage() {
  const t = useTranslations('dashboard');
  const locale = useLocale();
  const { user } = useMe();
  const clubToday = useClubToday();
  const errorText = useErrorText();
  const [period, setPeriod] = useState<RatingPeriod>('week');
  const [date, setDate] = useState('');
  const [rangeFrom, setRangeFrom] = useState('');
  const [rangeTo, setRangeTo] = useState('');
  const [teamId, setTeamId] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const effectiveDate = date || clubToday;
  const from = rangeFrom || effectiveDate;
  const to = rangeTo || effectiveDate;
  const isRange = period === 'range';
  // a range needs both dates in the right order before it is asked from the server
  const rangeReady = !isRange || Boolean(from && to && from <= to);
  const canExport = user.role !== 'MEMBER';

  const rating = useQuery({
    queryKey: queryKeys.rating(period, `${isRange ? `${from}_${to}` : effectiveDate}|${teamId}`),
    queryFn: () =>
      api.rating.get(
        period,
        isRange
          ? { from, to, teamId: teamId || undefined }
          : { date: effectiveDate || undefined, teamId: teamId || undefined },
      ),
    enabled: rangeReady && Boolean(effectiveDate),
  });
  const teamOptions = useQuery({
    queryKey: queryKeys.planTeams,
    queryFn: api.plans.teams,
    enabled: user.role !== 'MEMBER',
  });

  const exportExcel = async () => {
    setExporting(true);
    setExportError(null);
    try {
      const bounds = rating.data ? { from: rating.data.from, to: rating.data.to } : { from, to };
      const file = await api.reports.downloadPerformance({
        ...bounds,
        teamId: teamId || undefined,
        locale: locale as ReportLocale,
      });
      saveFile(file.blob, file.filename ?? `club-performance-${bounds.from}_${bounds.to}.xlsx`);
    } catch (err) {
      setExportError(errorText(err));
    } finally {
      setExporting(false);
    }
  };

  const body = (data: RatingResponse) => {
    const selfOnly = user.role === 'MEMBER';
    const maxOf = (values: number[]) => Math.max(1, ...values);
    const maxPoints = maxOf(data.participants.map((p) => p.totalPoints));
    return (
      <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile label={t('totalPoints')} value={data.summary.totalPoints} />
          <Tile label={t('avgPoints')} value={data.summary.avgPoints} />
          <Tile label={t('percent')} value={`${data.summary.percent}%`} />
          <Tile label={t('people')} value={data.summary.people} />
        </div>

        {!selfOnly && data.summary.best && data.summary.worst && data.summary.people > 1 && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Tile
              label={t('best')}
              value={data.summary.best.totalPoints}
              hint={fullName(data.summary.best)}
            />
            <Tile
              label={t('worst')}
              value={data.summary.worst.totalPoints}
              hint={fullName(data.summary.worst)}
            />
          </div>
        )}

        {data.trend.length > 1 && (
          <section className="mt-6">
            <h2 className="font-display text-xl">{t('trend')}</h2>
            <p className="mb-2 text-xs text-text-2">{t('trendHint')}</p>
            <Card className="p-3">
              <TrendChart trend={data.trend} locale={locale} />
            </Card>
          </section>
        )}

        {!selfOnly && <TeamCompare data={data} />}
        {!selfOnly && <Structure data={data} />}

        {selfOnly && data.participants.length > 0 && (
          <Section title={selfOnly ? t('myResult') : t('participants')}>
            {data.participants.map((p: RatingPersonDto) => (
              <BarRow
                key={p.id}
                rank={p.rank}
                label={fullName(p)}
                sub={`${p.teamName ? `${p.teamName} · ` : ''}${t('daysMet', { met: p.minMetWeeks, days: p.weeks })} · ${t('points', { count: p.totalPoints })}`}
                value={p.totalPoints}
                display={String(p.totalPoints)}
                max={maxPoints}
              />
            ))}
          </Section>
        )}
      </>
    );
  };

  return (
    <>
      <PageTitle>{t('title')}</PageTitle>
      <div className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,360px)_minmax(0,220px)_minmax(0,200px)_auto]">
        <Segmented<RatingPeriod>
          legend={t('period')}
          value={period}
          tall
          onChange={setPeriod}
          options={[
            { value: 'day', label: t('day') },
            { value: 'week', label: t('week') },
            { value: 'month', label: t('month') },
            { value: 'range', label: t('range') },
          ]}
        />
        {isRange ? (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label htmlFor="dash-from" className="mb-1.5 block text-xs uppercase tracking-wide">
                {t('from')}
              </Label>
              <Input
                id="dash-from"
                type="date"
                value={from}
                max={clubToday || undefined}
                onChange={(e) => setRangeFrom(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="dash-to" className="mb-1.5 block text-xs uppercase tracking-wide">
                {t('to')}
              </Label>
              <Input
                id="dash-to"
                type="date"
                value={to}
                max={clubToday || undefined}
                onChange={(e) => setRangeTo(e.target.value)}
              />
            </div>
          </div>
        ) : (
          <div>
            <Label htmlFor="dash-date" className="mb-1.5 block text-xs uppercase tracking-wide">
              {t('date')}
            </Label>
            <Input
              id="dash-date"
              type="date"
              value={effectiveDate}
              max={clubToday || undefined}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
        )}
        {user.role !== 'MEMBER' && (teamOptions.data?.length ?? 0) > 1 && (
          <div>
            <Label htmlFor="dash-team" className="mb-1.5 block text-xs uppercase tracking-wide">
              {t('team')}
            </Label>
            <Select id="dash-team" value={teamId} onChange={(e) => setTeamId(e.target.value)}>
              <option value="">{t('allTeams')}</option>
              {teamOptions.data?.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </Select>
          </div>
        )}
        {canExport && (
          <div className="flex items-end">
            <Button
              variant="secondary"
              className="w-full sm:w-auto"
              onClick={() => void exportExcel()}
              disabled={exporting || !rangeReady}
            >
              <Download aria-hidden />
              {t('exportExcel')}
            </Button>
          </div>
        )}
      </div>
      {exportError && (
        <p role="alert" className="mb-3 text-sm text-danger">
          {exportError}
        </p>
      )}

      {!rangeReady ? (
        <EmptyState>{t('rangeHint')}</EmptyState>
      ) : rating.isPending ? (
        <ListSkeleton rows={4} rowClass="h-24" />
      ) : rating.isError ? (
        <ErrorState error={rating.error} onRetry={() => void rating.refetch()} />
      ) : rating.data.summary.people === 0 ? (
        <EmptyState>{t('noData')}</EmptyState>
      ) : (
        body(rating.data)
      )}
    </>
  );
}
