'use client';

import {
  addDays,
  type IsoDate,
  monthBounds,
  type ReportLocale,
  type ReportPeriod,
  weekStartOf,
} from '@club/shared';
import { Button, Dialog, DialogContent, DialogTrigger } from '@club/ui';
import { ChevronLeft, ChevronRight, Download, FileSpreadsheet } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useClubToday } from '@/lib/club-time';
import { useErrorText } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import { useMe } from '@/lib/me';
import { saveFile } from '@/lib/save-file';
import { Segmented } from './segmented';

function boundsOf(period: ReportPeriod, date: IsoDate): { from: IsoDate; to: IsoDate } {
  if (period === 'month') return monthBounds(date);
  const from = weekStartOf(date);
  return { from, to: addDays(from, 6) };
}

/**
 * The weekly or monthly Excel report. The server decides what goes in:
 * the captain's team, the coach's teams or the whole club.
 */
export function ReportExport() {
  const t = useTranslations('report');
  const locale = useLocale() as ReportLocale;
  const errorText = useErrorText();
  const { user } = useMe();
  const today = useClubToday();
  const [open, setOpen] = useState(false);
  const [period, setPeriod] = useState<ReportPeriod>('week');
  const [date, setDate] = useState<IsoDate | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const { from, to } = boundsOf(period, date ?? today);
  const nextStart = addDays(to, 1);
  const label =
    period === 'month'
      ? formatDate(from, locale, { month: 'long', year: 'numeric' })
      : t('range', {
          from: formatDate(from, locale, { day: 'numeric', month: 'short' }),
          to: formatDate(to, locale, { day: 'numeric', month: 'short' }),
        });
  const scope =
    user.role === 'CAPTAIN'
      ? t('scopeTeam')
      : user.role === 'COACH'
        ? t('scopeTeams')
        : t('scopeClub');

  const download = async () => {
    setBusy(true);
    setError(null);
    try {
      const file = await api.reports.download({ period, date: from, locale });
      saveFile(file.blob, file.filename ?? `club-report-${from}.xlsx`);
      setOpen(false);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setDate(null);
          setError(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm" aria-label={t('button')} className="shrink-0">
          <FileSpreadsheet aria-hidden />
          <span aria-hidden className="sm:hidden">
            Excel
          </span>
          <span aria-hidden className="hidden sm:inline">
            {t('button')}
          </span>
        </Button>
      </DialogTrigger>
      <DialogContent title={t('title')} description={`${t('description')} ${scope}`}>
        <div className="flex flex-col gap-4">
          <Segmented
            legend={t('period')}
            value={period}
            tall
            onChange={(next) => {
              setPeriod(next);
              setDate(null);
            }}
            options={[
              { value: 'week', label: t('week') },
              { value: 'month', label: t('month') },
            ]}
          />
          <div className="flex items-center justify-between gap-2">
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('prev')}
              onClick={() => setDate(addDays(from, -1))}
            >
              <ChevronLeft aria-hidden />
            </Button>
            <div className="text-center font-medium tabular-nums" aria-live="polite">
              {label}
            </div>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('next')}
              disabled={nextStart > today}
              onClick={() => setDate(nextStart)}
            >
              <ChevronRight aria-hidden />
            </Button>
          </div>
          {error !== null && (
            <p role="alert" className="text-sm text-danger">
              {t('failed')}. {errorText(error)}
            </p>
          )}
          <Button size="lg" className="w-full" disabled={busy} onClick={() => void download()}>
            <Download aria-hidden />
            {busy ? t('preparing') : t('download')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
