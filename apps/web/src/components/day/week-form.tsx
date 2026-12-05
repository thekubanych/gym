'use client';

import {
  addDays,
  computeDay,
  type DayDto,
  type DayResult,
  type IsoDate,
  type ScoringExercise,
  sumValues,
  type WeekDto,
} from '@club/shared';
import { Button, cn, Dialog, DialogContent, ProgressBar } from '@club/ui';
import { BellRing, Check, CheckCheck, ChevronLeft, ChevronRight, PenLine } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { DayMark, StatusBadge } from '@/components/status-badge';
import { ApiRequestError } from '@/lib/api';
import { daySync, dayKey, type DayTarget } from '@/lib/day-sync';
import { formatDate, formatNumber, formatWeekday } from '@/lib/format';
import { SaveIndicator } from './save-indicator';
import { clampValue, WeekCell } from './week-cell';

interface ExerciseLine {
  exerciseId: string;
  code: string;
  label: string;
  sortOrder: number;
  isActive: boolean;
}

/** Exercises of the week: every row that appears on any of its days. */
function linesOf(week: WeekDto): ExerciseLine[] {
  const lines = new Map<string, ExerciseLine>();
  for (const day of week.days) {
    for (const r of day.rows) {
      if (!lines.has(r.exerciseId)) {
        lines.set(r.exerciseId, {
          exerciseId: r.exerciseId,
          code: r.code,
          label: r.label,
          sortOrder: r.sortOrder,
          isActive: r.isActive,
        });
      }
    }
  }
  return [...lines.values()].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code),
  );
}

function mergedValues(day: DayDto, pending: Record<string, number> | null): Record<string, number> {
  const values: Record<string, number> = {};
  for (const row of day.rows) values[row.exerciseId] = row.value;
  if (pending) {
    for (const [id, value] of Object.entries(pending)) if (id in values) values[id] = value;
  }
  return values;
}

function scoringOf(day: DayDto): ScoringExercise[] {
  return day.rows.map((r) => ({
    id: r.exerciseId,
    minValue: r.minValue,
    pointsPerUnit: r.pointsPerUnit,
    fullValue: r.fullValue,
    isActive: r.isActive,
  }));
}

function scoreDay(day: DayDto, values: Record<string, number>): DayResult {
  return computeDay(scoringOf(day), values);
}

interface WeekFormProps {
  week: WeekDto;
  /** Where changes go; null for a read-only view. */
  target: DayTarget | null;
  currentWeekStart: IsoDate;
  onWeekChange: (weekStart: IsoDate) => void;
  /** The own "Today": shows the "not filled yet" banner. */
  isOwn?: boolean;
  /** A line above the table (a member's name). */
  subtitle?: ReactNode;
  /** Shown when nothing of this week can be changed any more. */
  readOnlyHint?: ReactNode;
  /** Cards between the header and the table (today's plan, reminders). */
  children?: ReactNode;
}

/**
 * The weekly table of the diary: exercises × seven days, numbers typed into the cells.
 * Points and statuses are recalculated at once on the device and confirmed by the server.
 */
export function WeekForm({
  week,
  target,
  currentWeekStart,
  onWeekChange,
  isOwn,
  subtitle,
  readOnlyHint,
  children,
}: WeekFormProps) {
  const t = useTranslations('day');
  const tPlan = useTranslations('plan');
  const locale = useLocale();
  const ownerId = week.user.id;
  const keys = useMemo(() => week.dates.map((d) => dayKey(ownerId, d)), [week.dates, ownerId]);

  const subscribe = useCallback(
    (listener: () => void) => daySync.subscribeMany(keys, listener),
    [keys],
  );
  const sync = useSyncExternalStore(
    subscribe,
    () => daySync.snapshot(keys),
    () => daySync.snapshot(keys),
  );

  const columns = useMemo(
    () =>
      week.days.map((day, i) => {
        const status = sync.statuses[i]!;
        const closed =
          status.state === 'error' &&
          status.error instanceof ApiRequestError &&
          (status.error.code === 'DAY_CLOSED' || status.error.code === 'DATE_IN_FUTURE');
        const editable = target !== null && day.editable && !closed;
        // Unsent values win; without them the server copy is shown.
        const values = mergedValues(day, editable ? (sync.pending[i]?.values ?? null) : null);
        const result = scoreDay(day, values);
        return {
          day,
          editable,
          future: day.date > week.today,
          values,
          result,
          points: editable ? result.totalPoints : day.totalPoints,
          rows: new Map(day.rows.map((r) => [r.exerciseId, r])),
        };
      }),
    [week, sync, target],
  );
  // The minimum is weekly: the days from Wednesday add up. `sums[i]` is the week up to day i.
  const sums = useMemo(() => {
    const out: Array<Record<string, number>> = [];
    columns.forEach((c, i) => {
      out.push(sumValues([...(i > 0 ? [out[i - 1]!] : []), c.future ? {} : c.values]));
    });
    return out;
  }, [columns]);
  const lastPast = columns.filter((c) => !c.future).at(-1);
  const weekScoring = lastPast ? scoringOf(lastPast.day) : [];
  const weekResult = computeDay(weekScoring, sums.at(-1) ?? {});
  const weekStatus = weekResult.status;
  const weekSum = sums.at(-1) ?? {};

  const lines = useMemo(() => linesOf(week), [week]);
  const todayIndex = week.dates.indexOf(week.today);
  const today = todayIndex >= 0 ? columns[todayIndex] : undefined;
  const weekTotal = columns.reduce((sum, c) => sum + (c.future ? 0 : c.points), 0);
  const anyEditable = columns.some((c) => c.editable);

  const inputs = useRef<Array<Array<HTMLInputElement | null>>>([]);
  const scroller = useRef<HTMLDivElement>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);

  // Bring today's column into view on narrow screens.
  useEffect(() => {
    const box = scroller.current;
    const cell = box?.querySelector<HTMLElement>('th[data-today]');
    if (box && cell) box.scrollLeft = Math.max(0, cell.offsetLeft - box.clientWidth / 2);
  }, [week.weekStart]);

  const update = useCallback(
    (i: number, exerciseId: string, value: number) => {
      const column = columns[i];
      if (!column?.editable || !target) return;
      const key = keys[i]!;
      // Read the queue, not the render: quick taps change values faster than renders.
      const current = mergedValues(column.day, daySync.pending(key)?.values ?? null);
      const next = clampValue(value);
      if (current[exerciseId] === next) return;
      daySync.change({
        ownerId,
        date: column.day.date,
        target,
        values: { ...current, [exerciseId]: next },
      });
    },
    [columns, keys, ownerId, target],
  );

  const commit = useCallback(
    (i: number) => {
      const key = keys[i]!;
      if (daySync.pending(key)) void daySync.flush(key);
    },
    [keys],
  );

  const finish = async () => {
    await Promise.all(keys.map((k) => daySync.flush(k)));
    setSummaryOpen(true);
  };

  const cellLabel = (code: string, date: IsoDate) =>
    t('cellLabel', {
      code,
      date:
        date === week.today
          ? t('todayWord')
          : formatDate(date, locale, { weekday: 'short', day: 'numeric', month: 'long' }),
    });

  const below = today
    ? today.day.rows.filter((r) => r.isActive && (weekSum[r.exerciseId] ?? 0) < r.minValue)
    : [];
  const anyToday = today ? Object.values(today.values).some((v) => v > 0) : false;
  const isCurrent = week.weekStart === currentWeekStart;

  const stickyCode = 'sticky left-0 z-10 w-[72px] min-w-[72px] bg-surface sm:w-36 sm:min-w-36';
  const stickyMin = 'sticky left-[72px] z-10 w-12 min-w-12 bg-surface sm:left-36';

  return (
    <div className="flex w-full max-w-3xl flex-col gap-4">
      <header className="rounded-xl border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-text-2">
          <span className="first-letter:uppercase">
            {today
              ? formatDate(week.today, locale, { weekday: 'long', day: 'numeric', month: 'long' })
              : tPlan('weekOf', {
                  from: formatDate(week.weekStart, locale, { day: 'numeric', month: 'short' }),
                  to: formatDate(addDays(week.weekStart, 6), locale, {
                    day: 'numeric',
                    month: 'short',
                  }),
                })}
          </span>
          {target && <SaveIndicator status={sync.combined} />}
        </div>
        {subtitle && <div className="mt-1 text-[15px] font-medium">{subtitle}</div>}
        <div className="mt-2 flex items-baseline gap-2">
          <span
            key={today ? today.points : weekTotal}
            className="animate-flip font-display text-[52px] font-medium leading-none tabular-nums"
            aria-live="polite"
          >
            {today ? today.points : weekTotal}
          </span>
          <span className="text-sm text-text-2">{today ? t('total') : t('weekTotal')}</span>
        </div>
        {today && (
          <>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
              <StatusBadge status={weekStatus} />
              <span className="tabular-nums">
                {t('minProgress', {
                  done: weekResult.minReachedCount,
                  total: weekResult.activeCount,
                })}
              </span>
            </div>
            <ProgressBar
              className="mt-2"
              value={
                weekResult.activeCount ? weekResult.minReachedCount / weekResult.activeCount : 0
              }
              tone={weekStatus === 'MIN_MET' || weekStatus === 'FULL_NORM' ? 'accent' : 'warning'}
              label={t('minProgress', {
                done: weekResult.minReachedCount,
                total: weekResult.activeCount,
              })}
            />
          </>
        )}
      </header>

      {isOwn && today?.editable && today.result.status === 'NOT_FILLED' && (
        <div className="flex items-center gap-2 rounded-xl border border-line bg-danger-soft px-4 py-3 text-sm">
          <BellRing className="size-4 text-danger" aria-hidden />
          {t('notFilledBanner')}
        </div>
      )}

      {children}

      <section aria-label={t('tableCaption')} className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="icon"
            aria-label={tPlan('prevWeek')}
            onClick={() => onWeekChange(addDays(week.weekStart, -7))}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <div className="text-center">
            <div className="font-medium tabular-nums">
              {tPlan('weekOf', {
                from: formatDate(week.weekStart, locale, { day: 'numeric', month: 'short' }),
                to: formatDate(addDays(week.weekStart, 6), locale, {
                  day: 'numeric',
                  month: 'short',
                }),
              })}
            </div>
            <div className="text-sm text-text-2 tabular-nums">
              {t('weekTotal')}: {formatNumber(weekTotal, locale)}
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label={tPlan('nextWeek')}
            disabled={week.weekStart >= currentWeekStart}
            onClick={() => onWeekChange(addDays(week.weekStart, 7))}
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>
        {!isCurrent && (
          <div className="text-center">
            <Button variant="secondary" size="sm" onClick={() => onWeekChange(currentWeekStart)}>
              {tPlan('thisWeek')}
            </Button>
          </div>
        )}

        {!anyEditable && readOnlyHint && (
          <div className="rounded-xl border border-line px-4 py-3 text-sm text-text-2">
            {readOnlyHint}
          </div>
        )}

        <div ref={scroller} className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-max min-w-full border-separate border-spacing-0">
            <caption className="sr-only">{t('tableCaption')}</caption>
            <thead>
              <tr className="text-[11px] uppercase tracking-wide text-text-2">
                <th scope="col" className={cn(stickyCode, 'z-20 py-2 pl-2 text-left font-normal')}>
                  {t('colExercise')}
                </th>
                <th
                  scope="col"
                  className={cn(
                    stickyMin,
                    'z-20 border-r border-line py-2 text-center font-normal',
                  )}
                >
                  <abbr title={t('colMinFull')} className="no-underline">
                    {t('colMin')}
                  </abbr>
                </th>
                {week.dates.map((date) => {
                  const isToday = date === week.today;
                  return (
                    <th
                      key={date}
                      scope="col"
                      data-today={isToday ? '' : undefined}
                      className={cn(
                        'w-12 min-w-12 px-0.5 py-1.5 text-center font-normal lg:w-16',
                        isToday && 'bg-surface-2 text-text',
                      )}
                    >
                      <div>{formatWeekday(date, locale)}</div>
                      <div className={cn('tabular-nums', isToday && 'font-semibold text-accent')}>
                        {Number(date.slice(8, 10))}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {lines.map((line, r) => {
                const todayRow = today?.rows.get(line.exerciseId);
                const latestRow = [...columns]
                  .reverse()
                  .find((c) => c.rows.has(line.exerciseId))
                  ?.rows.get(line.exerciseId);
                const minValue = todayRow?.minValue ?? latestRow?.minValue ?? 0;
                const todayValue = today?.values[line.exerciseId] ?? 0;
                const weekValue = weekSum[line.exerciseId] ?? 0;
                // Reached for the week: the sum from Wednesday holds the minimum.
                const todayReached = Boolean(
                  (todayRow ?? latestRow)?.isActive && weekValue >= minValue,
                );
                const missing = Math.max(0, minValue - weekValue);
                const canSetMin = Boolean(today?.editable && todayRow?.isActive);
                const showLabel = line.label.trim() !== '' && line.label !== line.code;
                return (
                  <tr key={line.exerciseId} className={cn(!line.isActive && 'opacity-60')}>
                    <th
                      scope="row"
                      className={cn(
                        stickyCode,
                        'border-t border-line py-1 pl-2 text-left font-normal',
                      )}
                      title={line.label}
                    >
                      <span
                        className={cn(
                          'block font-display text-[15px] font-medium uppercase tracking-wide',
                          todayReached && 'text-accent',
                        )}
                      >
                        {line.code}
                      </span>
                      {showLabel && (
                        <span className="block truncate text-[11px] text-text-2">{line.label}</span>
                      )}
                    </th>
                    <td className={cn(stickyMin, 'border-t border-r border-line px-1 py-1')}>
                      {canSetMin && !todayReached ? (
                        <button
                          type="button"
                          aria-label={`${t('minChip')} ${minValue}: ${weekValue}`}
                          title={t('colMinFull')}
                          onClick={() => {
                            update(todayIndex, line.exerciseId, todayValue + missing);
                            commit(todayIndex);
                          }}
                          className="flex h-11 w-full flex-col items-center justify-center rounded-[8px] border border-line text-sm leading-tight tabular-nums text-text hover:bg-surface-2"
                        >
                          <span>{minValue}</span>
                          <span className="text-[10px] text-text-2">{weekValue}</span>
                        </button>
                      ) : (
                        <span
                          className={cn(
                            'flex h-11 flex-col items-center justify-center text-sm leading-tight tabular-nums text-text-2',
                            todayReached && 'text-accent',
                          )}
                          title={t('colMinFull')}
                        >
                          <span className="inline-flex items-center gap-0.5">
                            {todayReached && (
                              <Check className="size-3.5" aria-label={t('reachedMin')} role="img" />
                            )}
                            {minValue}
                          </span>
                          <span className="text-[10px]">{weekValue}</span>
                        </span>
                      )}
                    </td>
                    {columns.map((c, i) => {
                      const row = c.rows.get(line.exerciseId);
                      const isToday = c.day.date === week.today;
                      const value = c.values[line.exerciseId] ?? 0;
                      // The week so far reached the minimum on this day.
                      const reached = Boolean(
                        row?.isActive &&
                        value > 0 &&
                        (sums[i]?.[line.exerciseId] ?? 0) >= row.minValue,
                      );
                      return (
                        <td
                          key={c.day.date}
                          className={cn('border-t border-line p-0.5', isToday && 'bg-surface-2')}
                        >
                          {c.future || !row ? (
                            <span className="flex h-11 items-center justify-center text-text-2">
                              ·
                            </span>
                          ) : c.editable && row.isActive ? (
                            <WeekCell
                              value={value}
                              reached={reached}
                              label={cellLabel(line.code, c.day.date)}
                              inputRef={(el) => {
                                (inputs.current[i] ??= [])[r] = el;
                              }}
                              onSet={(v) => update(i, line.exerciseId, v)}
                              onCommit={() => commit(i)}
                              onNext={() => {
                                const next = (inputs.current[i] ?? [])
                                  .slice(r + 1)
                                  .find((el) => el !== null && el !== undefined);
                                if (next) next.focus();
                                else inputs.current[i]?.[r]?.blur();
                              }}
                            />
                          ) : (
                            <span
                              aria-label={cellLabel(line.code, c.day.date)}
                              className={cn(
                                'flex h-11 items-center justify-center font-display text-base tabular-nums',
                                reached ? 'text-accent' : value === 0 ? 'text-text-2' : 'text-text',
                              )}
                            >
                              {value}
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="text-sm">
              <tr>
                <th
                  scope="row"
                  className={cn(
                    stickyCode,
                    'border-t-2 border-line py-2 pl-2 text-left font-normal text-text-2',
                  )}
                >
                  {t('rowPoints')}
                </th>
                <td className={cn(stickyMin, 'border-t-2 border-r border-line')} />
                {columns.map((c) => (
                  <td
                    key={c.day.date}
                    className={cn(
                      'border-t-2 border-line py-2 text-center font-display tabular-nums',
                      c.day.date === week.today && 'bg-surface-2',
                    )}
                  >
                    {c.future ? <span className="text-text-2">·</span> : c.points}
                  </td>
                ))}
              </tr>
              <tr>
                <th
                  scope="row"
                  className={cn(
                    stickyCode,
                    'border-t border-line py-2 pl-2 text-left font-normal text-text-2',
                  )}
                >
                  {t('rowStatus')}
                </th>
                <td className={cn(stickyMin, 'border-t border-r border-line')} />
                {columns.map((c) => (
                  <td
                    key={c.day.date}
                    className={cn(
                      'border-t border-line py-2 text-center',
                      c.day.date === week.today && 'bg-surface-2',
                    )}
                  >
                    {!c.future && (
                      <span className="inline-flex items-center gap-0.5">
                        <DayMark status={c.editable ? c.result.status : c.day.status} />
                        {c.day.enteredByOther && (
                          <PenLine
                            className="size-3 text-text-2"
                            aria-label={t('enteredByCaptain')}
                            role="img"
                          />
                        )}
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {anyEditable && (
        <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 lg:bottom-4">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface/95 p-3 backdrop-blur">
            <div className="flex items-baseline gap-2">
              <span className="font-display text-2xl tabular-nums">
                {today ? today.points : weekTotal}
              </span>
              <span className="text-sm text-text-2">{today ? t('total') : t('weekTotal')}</span>
            </div>
            <Button size="lg" onClick={() => void finish()}>
              <CheckCheck aria-hidden />
              {t('done')}
            </Button>
          </div>
        </div>
      )}

      <Dialog open={summaryOpen} onOpenChange={setSummaryOpen}>
        <DialogContent title={today ? t('summaryTitle') : t('weekTotal')}>
          <div className="flex items-end justify-between gap-3">
            <span className="font-display text-5xl tabular-nums">
              {today ? today.points : weekTotal}
            </span>
            {today && <StatusBadge status={weekStatus} />}
          </div>
          {today && (
            <div className="mt-4 text-[15px]">
              {!anyToday ? (
                <p className="text-text-2">{t('summaryNothing')}</p>
              ) : below.length === 0 ? (
                <p className="text-accent">{t('summaryAllMet')}</p>
              ) : (
                <>
                  <p>{t('summaryLeft', { count: below.length })}</p>
                  <p className="mt-3 text-sm text-text-2">{t('summaryBelow')}</p>
                  <ul className="mt-1 flex flex-col gap-1 text-sm tabular-nums">
                    {below.map((r) => (
                      <li key={r.exerciseId} className="flex justify-between gap-3">
                        <span>{r.code}</span>
                        <span className="text-text-2">
                          {t('summaryValue', {
                            value: weekSum[r.exerciseId] ?? 0,
                            min: r.minValue,
                          })}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
          <p className="mt-3 text-sm text-text-2">
            {t('weekTotal')}: {formatNumber(weekTotal, locale)}
          </p>
          {sync.combined.state === 'offline' && (
            <p className="mt-2 text-sm text-warning">{t('offline')}</p>
          )}
          <div className="mt-5 flex justify-end">
            <Button onClick={() => setSummaryOpen(false)}>{t('done')}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
