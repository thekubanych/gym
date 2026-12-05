'use client';

import {
  addDays,
  type CellState,
  type IsoDate,
  isIsoDate,
  type MonitoringExportScope,
  monthBounds,
  type ProgressStatus,
  type ReportLocale,
  type RequirementState,
  weekStartOf,
} from '@club/shared';
import { Button, cn } from '@club/ui';
import { useMutation } from '@tanstack/react-query';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  Clock3,
  Download,
  XCircle,
} from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode } from 'react';
import { Segmented } from '@/components/segmented';
import { api } from '@/lib/api';
import { useClubToday } from '@/lib/club-time';
import { useErrorText } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import { saveFile } from '@/lib/save-file';

export type Tone = 'good' | 'bad' | 'progress' | 'idle';

const TONE: Record<Tone, string> = {
  good: 'bg-accent-soft text-accent',
  bad: 'bg-danger-soft text-danger',
  progress: 'bg-warning-soft text-warning',
  idle: 'bg-surface-2 text-text-2',
};
const ICON = { good: CheckCircle2, bad: XCircle, progress: Clock3, idle: CircleDashed } as const;

/** Color and icon together with the word: the state never rests on color alone. */
export function Chip({ tone, children }: { tone: Tone; children: ReactNode }) {
  const Icon = ICON[tone];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium',
        TONE[tone],
      )}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden />
      {children}
    </span>
  );
}

const STATUS_TONE: Record<ProgressStatus, Tone> = {
  ON_TRACK: 'good',
  AT_RISK: 'progress',
  BEHIND: 'bad',
  NOT_STARTED: 'idle',
};
const REQUIREMENT_TONE: Record<RequirementState, Tone> = {
  ACHIEVED: 'good',
  NOT_ACHIEVED: 'bad',
  IN_PROGRESS: 'progress',
  NOT_STARTED: 'idle',
};
const CELL_TONE: Record<CellState, Tone> = {
  DONE: 'good',
  INCOMPLETE: 'progress',
  MISSED: 'bad',
  PENDING: 'idle',
};

export function StatusChip({ status }: { status: ProgressStatus }) {
  const t = useTranslations('monitoring');
  return <Chip tone={STATUS_TONE[status]}>{t(`status.${status}`)}</Chip>;
}
export function RequirementChip({ state }: { state: RequirementState }) {
  const t = useTranslations('monitoring');
  return <Chip tone={REQUIREMENT_TONE[state]}>{t(`requirement.${state}`)}</Chip>;
}
export function CellChip({ state }: { state: CellState }) {
  const t = useTranslations('monitoring');
  return <Chip tone={CELL_TONE[state]}>{t(`cell.${state}`)}</Chip>;
}

/** Percent with a thin bar; the number is always written out. */
export function PercentBar({ value }: { value: number }) {
  const tone = value >= 80 ? 'bg-accent' : value >= 50 ? 'bg-warning' : 'bg-danger';
  return (
    <div className="flex min-w-24 flex-col items-end gap-1">
      <span className="font-display tabular-nums">{value}%</span>
      <span className="h-1.5 w-24 overflow-hidden rounded-full bg-surface-2" aria-hidden>
        <span className={cn('block h-full rounded-full', tone)} style={{ width: `${value}%` }} />
      </span>
    </div>
  );
}

export type Preset = 'week' | 'month';

/** The period lives in the address (`p` = week | month, `d` = a day inside it). */
export function usePeriod() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const today = useClubToday();
  const raw = params.get('d');
  const anchor: IsoDate = raw && isIsoDate(raw) ? raw : today;
  const preset: Preset = params.get('p') === 'month' ? 'month' : 'week';
  const bounds =
    preset === 'month'
      ? monthBounds(anchor)
      : { from: weekStartOf(anchor), to: addDays(weekStartOf(anchor), 6) };

  const go = (next: { p?: Preset; d?: IsoDate }) => {
    const q = new URLSearchParams(params.toString());
    q.set('p', next.p ?? preset);
    q.set('d', next.d ?? anchor);
    router.replace(`${pathname}?${q.toString()}`, { scroll: false });
  };
  const shift = (delta: number) => {
    if (preset === 'week') return go({ d: addDays(anchor, delta * 7) });
    const d = new Date(`${bounds.from}T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + delta);
    go({ d: d.toISOString().slice(0, 10) });
  };
  return {
    preset,
    ...bounds,
    today,
    setPreset: (p: Preset) => go({ p, d: today < anchor ? today : anchor }),
    prev: () => shift(-1),
    next: () => shift(1),
    canNext: bounds.to < today,
    search: new URLSearchParams({ p: preset, d: anchor }).toString(),
  };
}

export function PeriodBar({ period }: { period: ReturnType<typeof usePeriod> }) {
  const t = useTranslations('monitoring');
  const locale = useLocale();
  return (
    <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="sm:w-64">
        <Segmented
          legend={t('period')}
          value={period.preset}
          onChange={period.setPreset}
          options={[
            { value: 'week', label: t('week') },
            { value: 'month', label: t('month') },
          ]}
        />
      </div>
      <div className="flex items-center justify-between gap-2 sm:justify-end">
        <Button variant="ghost" size="icon" aria-label={t('prev')} onClick={period.prev}>
          <ChevronLeft aria-hidden />
        </Button>
        <div className="min-w-44 text-center font-medium tabular-nums" aria-live="polite">
          {formatDate(period.from, locale, { day: 'numeric', month: 'short' })} —{' '}
          {formatDate(period.to, locale, { day: 'numeric', month: 'short' })}
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('next')}
          disabled={!period.canNext}
          onClick={period.next}
        >
          <ChevronRight aria-hidden />
        </Button>
      </div>
    </div>
  );
}

/** Downloads the Excel report of a person, a team, a trainer's teams or everyone in scope. */
export function ExportButton({
  scope,
  id,
  from,
  to,
  label,
}: {
  scope: MonitoringExportScope;
  id?: string;
  from: IsoDate;
  to: IsoDate;
  label?: string;
}) {
  const t = useTranslations('monitoring');
  const locale = useLocale();
  const errorText = useErrorText();
  const download = useMutation({
    mutationFn: () =>
      api.monitoring.download({ scope, id, from, to, locale: locale as ReportLocale }),
    onSuccess: (file) => saveFile(file.blob, file.filename ?? `progress-${from}_${to}.xlsx`),
  });
  return (
    <div className="flex flex-col items-end gap-1">
      <Button variant="secondary" disabled={download.isPending} onClick={() => download.mutate()}>
        <Download aria-hidden />
        {label ?? t('export')}
      </Button>
      {download.isError && (
        <p role="alert" className="text-xs text-danger">
          {errorText(download.error)}
        </p>
      )}
    </div>
  );
}

/** Counters of one summary as small tiles. */
export function SummaryTiles({
  s,
}: {
  s: {
    assigned: number;
    completed: number;
    incomplete: number;
    pending: number;
    missed: number;
    minAchieved: number;
    minNotAchieved: number;
    percent: number;
    minPercent: number;
    totalPoints: number;
    minPoints: number;
  };
}) {
  const t = useTranslations('monitoring');
  const tiles: Array<[string, string | number, Tone | null]> = [
    [t('assigned'), s.assigned, null],
    [t('completed'), s.completed, 'good'],
    [t('incomplete'), s.incomplete, 'progress'],
    [t('pending'), s.pending, 'idle'],
    [t('missed'), s.missed, 'bad'],
    [t('minAchieved'), s.minAchieved, 'good'],
    [t('minNotAchieved'), s.minNotAchieved, 'bad'],
    [t('percent'), `${s.percent}%`, null],
    [t('minPercent'), `${s.minPercent}%`, null],
    [t('points'), s.totalPoints, null],
    [t('minPoints'), s.minPoints, null],
  ];
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
      {tiles.map(([label, value, tone]) => (
        <div key={label} className="rounded-[10px] border border-line bg-surface p-3">
          <dt className="text-xs text-text-2">{label}</dt>
          <dd
            className={cn(
              'font-display text-2xl tabular-nums',
              tone === 'good' && 'text-accent',
              tone === 'bad' && 'text-danger',
              tone === 'progress' && 'text-warning',
            )}
          >
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
