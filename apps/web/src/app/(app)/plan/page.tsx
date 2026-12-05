'use client';

import {
  addDays,
  type IsoDate,
  isIsoDate,
  type PlanDto,
  type PlanItemDto,
  PLAN_TEXT_MAX,
  weekStartOf,
} from '@club/shared';
import { Button, Card, cn, Input, Select } from '@club/ui';
import { useQuery } from '@tanstack/react-query';
import { Check, ChevronLeft, ChevronRight, Eye, X } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, Suspense, useState } from 'react';
import { EmptyState, ErrorState, ListSkeleton, PageTitle } from '@/components/states';
import { api, queryKeys } from '@/lib/api';
import { useClubToday } from '@/lib/club-time';
import { useErrorText } from '@/lib/errors';
import { formatDate, formatWeekday } from '@/lib/format';
import { useMe } from '@/lib/me';
import { checkState, type CheckState, nextCheckState, usePlan, useSavePlan } from '@/lib/plan';

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-4">
      <h2 className="mb-2 text-sm uppercase tracking-wide text-text-2">{title}</h2>
      {children}
    </section>
  );
}

function CheckCell({
  state,
  label,
  disabled,
  isToday,
  onClick,
}: {
  state: CheckState;
  label: string;
  disabled: boolean;
  isToday: boolean;
  onClick: () => void;
}) {
  return (
    <td className={cn('p-0.5', isToday && 'bg-surface-2')}>
      <button
        type="button"
        aria-label={label}
        disabled={disabled}
        onClick={onClick}
        className={cn(
          'flex size-11 items-center justify-center rounded-[10px] border',
          state === true && 'border-accent bg-accent-soft text-accent',
          state === false && 'border-line bg-surface text-text-2',
          state === null && 'border-dashed border-line bg-surface text-transparent',
          disabled && 'cursor-default',
          !disabled && 'hover:brightness-110',
        )}
      >
        {state === true ? (
          <Check className="size-5" aria-hidden />
        ) : state === false ? (
          <X className="size-5" aria-hidden />
        ) : null}
      </button>
    </td>
  );
}

function CountField({
  item,
  initial,
  editable,
  onSave,
}: {
  item: PlanItemDto;
  initial: number | null;
  editable: boolean;
  onSave: (count: number | null) => void;
}) {
  const t = useTranslations('plan');
  const [value, setValue] = useState(initial === null ? '' : String(initial));
  const commit = () => {
    const next = value === '' ? null : Math.min(9999, Number(value));
    if (next !== initial) onSave(next);
  };
  return (
    <label className="flex items-center justify-between gap-3 py-2">
      <span className="font-display text-base uppercase tracking-wide">
        {item.code}
        {item.label !== item.code && (
          <span className="ml-2 text-sm normal-case text-text-2">{item.label}</span>
        )}
      </span>
      <Input
        aria-label={t('countLabel', { code: item.code })}
        inputMode="numeric"
        pattern="[0-9]*"
        readOnly={!editable}
        value={value}
        onFocus={(e) => editable && e.currentTarget.select()}
        onChange={(e) => setValue(e.target.value.replace(/\D/g, '').slice(0, 4))}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        className="w-24 text-center font-display text-lg tabular-nums"
      />
    </label>
  );
}

function ResultField({
  item,
  initial,
  editable,
  onSave,
}: {
  item: PlanItemDto;
  initial: string | null;
  editable: boolean;
  onSave: (text: string | null) => void;
}) {
  const t = useTranslations('plan');
  const [value, setValue] = useState(initial ?? '');
  const commit = () => {
    const next = value.trim() === '' ? null : value.trim();
    if (next !== initial) onSave(next);
  };
  return (
    <label className="flex flex-col gap-1.5 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
      <span className="font-display text-base uppercase tracking-wide">
        {item.code}
        {item.label !== item.code && (
          <span className="ml-2 text-sm normal-case text-text-2">{item.label}</span>
        )}
      </span>
      <Input
        aria-label={t('textLabel', { code: item.code })}
        placeholder={editable ? t('textPlaceholder') : undefined}
        maxLength={PLAN_TEXT_MAX}
        readOnly={!editable}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        className="sm:max-w-sm"
      />
    </label>
  );
}

function PlanSheet({ plan, teamId }: { plan: PlanDto; teamId?: string }) {
  const t = useTranslations('plan');
  const locale = useLocale();
  const errorText = useErrorText();
  const save = useSavePlan(plan.weekStart, teamId);
  const dailyItems = plan.items.filter((i) => i.block === 'DAILY_CHECK');
  const counters = plan.items.filter((i) => i.block === 'WEEKLY_COUNT');
  const results = plan.items.filter((i) => i.block === 'WEEKLY_RESULT');
  const stateLabel = (s: CheckState) =>
    s === true ? t('done') : s === false ? t('notDone') : t('notMarked');

  return (
    <>
      {save.isError && (
        <p role="alert" className="mb-2 text-sm text-danger">
          {errorText(save.error)}
        </p>
      )}
      <Block title={t('dailyBlock')}>
        <Card className="overflow-x-auto p-2">
          <table className="border-separate border-spacing-0">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 bg-surface" />
                {plan.dates.map((d) => (
                  <th
                    key={d}
                    scope="col"
                    className={cn(
                      'px-0.5 pb-1 text-center text-xs font-normal',
                      d === plan.today ? 'rounded-t-[10px] bg-surface-2 text-text' : 'text-text-2',
                    )}
                  >
                    <div className="uppercase">{formatWeekday(d, locale)}</div>
                    <div
                      className={cn(
                        'tabular-nums',
                        d === plan.today && 'font-semibold text-accent',
                      )}
                    >
                      {Number(d.slice(8, 10))}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {dailyItems.map((item) => (
                <tr key={item.id}>
                  <th
                    scope="row"
                    className="sticky left-0 z-10 bg-surface pr-2 text-left font-display text-sm font-medium uppercase tracking-wide"
                    title={item.label}
                  >
                    {item.code}
                  </th>
                  {plan.dates.map((date) => {
                    const state = checkState(plan, item.id, date);
                    return (
                      <CheckCell
                        key={date}
                        state={state}
                        isToday={date === plan.today}
                        disabled={!plan.editable || date > plan.today}
                        label={t('cellLabel', {
                          code: item.code,
                          date: formatDate(date, locale, { weekday: 'short', day: 'numeric' }),
                          state: stateLabel(state),
                        })}
                        onClick={() =>
                          save.mutate({
                            checks: [{ planItemId: item.id, date, done: nextCheckState(state) }],
                          })
                        }
                      />
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-2">
          <span className="inline-flex items-center gap-1">
            <Check className="size-3.5 text-accent" aria-hidden />
            {t('done')}
          </span>
          <span className="inline-flex items-center gap-1">
            <X className="size-3.5" aria-hidden />
            {t('notDone')}
          </span>
          <span className="inline-flex items-center gap-1">
            <span
              className="inline-block size-3.5 rounded-[4px] border border-dashed border-text-2"
              aria-hidden
            />
            {t('notMarked')}
          </span>
        </div>
      </Block>

      <div className="grid gap-x-6 lg:grid-cols-2">
        <Block title={t('countBlock')}>
          <Card className="divide-y divide-line px-3">
            {counters.map((item) => {
              const v = plan.values.find((x) => x.planItemId === item.id);
              return (
                <CountField
                  key={`${item.id}:${v?.count ?? ''}`}
                  item={item}
                  initial={v?.count ?? null}
                  editable={plan.editable}
                  onSave={(count) => save.mutate({ values: [{ planItemId: item.id, count }] })}
                />
              );
            })}
          </Card>
        </Block>
        <Block title={t('resultBlock')}>
          <Card className="divide-y divide-line px-3">
            {results.map((item) => {
              const v = plan.values.find((x) => x.planItemId === item.id);
              return (
                <ResultField
                  key={`${item.id}:${v?.text ?? ''}`}
                  item={item}
                  initial={v?.text ?? null}
                  editable={plan.editable}
                  onSave={(text) => save.mutate({ values: [{ planItemId: item.id, text }] })}
                />
              );
            })}
          </Card>
        </Block>
      </div>
    </>
  );
}

function PlanScreen() {
  const t = useTranslations('plan');
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { user } = useMe();
  const today = useClubToday();
  const currentWeek = weekStartOf(today);

  const ownTeam = user.role === 'MEMBER' || user.role === 'CAPTAIN';
  const weekParam = params.get('week');
  const weekStart = weekParam && isIsoDate(weekParam) ? weekStartOf(weekParam) : currentWeek;
  const teams = useQuery({
    queryKey: queryKeys.planTeams,
    queryFn: api.plans.teams,
    enabled: !ownTeam,
  });
  const teamId = ownTeam ? undefined : (params.get('team') ?? teams.data?.[0]?.id);
  const plan = usePlan(weekStart, teamId, ownTeam ? !!user.teamId : !!teamId);

  const go = (next: { week?: IsoDate; team?: string }) => {
    const search = new URLSearchParams(params.toString());
    if (next.week) {
      if (next.week === currentWeek) search.delete('week');
      else search.set('week', next.week);
    }
    if (next.team) search.set('team', next.team);
    const s = search.toString();
    router.replace(s ? `${pathname}?${s}` : pathname);
  };

  return (
    <>
      <PageTitle
        aside={
          plan.data && !plan.data.editable ? (
            <span className="inline-flex items-center gap-1 text-sm text-text-2">
              <Eye className="size-4" aria-hidden />
              {t('readOnly')}
            </span>
          ) : undefined
        }
      >
        {t('title')}
      </PageTitle>

      {!ownTeam && (teams.data?.length ?? 0) > 0 && (
        <Select
          aria-label={t('team')}
          className="mb-3 sm:max-w-xs"
          value={teamId ?? ''}
          onChange={(e) => go({ team: e.target.value })}
        >
          {teams.data!.map((team) => (
            <option key={team.id} value={team.id}>
              {team.name}
            </option>
          ))}
        </Select>
      )}

      <div className="flex items-center justify-between gap-2">
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('prevWeek')}
          onClick={() => go({ week: addDays(weekStart, -7) })}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <div className="text-center">
          <div className="font-medium tabular-nums">
            {t('weekOf', {
              from: formatDate(weekStart, locale, { day: 'numeric', month: 'short' }),
              to: formatDate(addDays(weekStart, 6), locale, { day: 'numeric', month: 'short' }),
            })}
          </div>
          {plan.data && <div className="text-sm text-text-2">{plan.data.team.name}</div>}
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('nextWeek')}
          disabled={weekStart >= currentWeek}
          onClick={() => go({ week: addDays(weekStart, 7) })}
        >
          <ChevronRight aria-hidden />
        </Button>
      </div>
      {weekStart !== currentWeek && (
        <div className="mt-1 text-center">
          <Button variant="secondary" size="sm" onClick={() => go({ week: currentWeek })}>
            {t('thisWeek')}
          </Button>
        </div>
      )}

      {ownTeam && !user.teamId ? (
        <div className="mt-4">
          <EmptyState>{t('noTeam')}</EmptyState>
        </div>
      ) : !ownTeam && teams.isSuccess && teams.data.length === 0 ? (
        <div className="mt-4">
          <EmptyState>{t('chooseTeam')}</EmptyState>
        </div>
      ) : plan.isPending ? (
        <div className="mt-4">
          <ListSkeleton rows={4} rowClass="h-24" />
        </div>
      ) : plan.isError ? (
        <div className="mt-4">
          <ErrorState error={plan.error} onRetry={() => void plan.refetch()} />
        </div>
      ) : (
        <PlanSheet
          key={`${plan.data.team.id}:${plan.data.weekStart}`}
          plan={plan.data}
          teamId={teamId}
        />
      )}
    </>
  );
}

export default function PlanPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={4} rowClass="h-24" />}>
      <PlanScreen />
    </Suspense>
  );
}
