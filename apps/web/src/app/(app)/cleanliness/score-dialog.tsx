'use client';

import {
  type CleanlinessCategoryDto,
  type CleanlinessCheckDto,
  type CleanlinessWeekResponse,
  type IsoDate,
} from '@club/shared';
import { Button, cn, Dialog, DialogContent, Input, Textarea } from '@club/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { api, queryKeys } from '@/lib/api';
import { groupBySection, roomColor } from '@/lib/cleanliness';
import { useErrorText } from '@/lib/errors';
import { formatDate, formatNumber, formatWeekday, fullName } from '@/lib/format';

/** Buttons 0…max for short scales, a number field for long ones. */
function ScoreInput({
  category,
  value,
  onChange,
}: {
  category: CleanlinessCategoryDto;
  value: number | undefined;
  onChange: (value: number) => void;
}) {
  const locale = useLocale();
  const id = `score-${category.id}`;
  // Short scales (1–2) are graded in halves: 0, 0.5, 1.
  const step = category.maxScore <= 2 ? 0.5 : 1;
  if (category.maxScore > 10) {
    return (
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={0}
        max={category.maxScore}
        value={value ?? ''}
        aria-label={category.label}
        onChange={(e) => {
          const n = Number.parseInt(e.target.value, 10);
          if (Number.isFinite(n)) onChange(Math.max(0, Math.min(category.maxScore, n)));
        }}
        className="w-28 text-center tabular-nums"
      />
    );
  }
  return (
    <div role="radiogroup" aria-label={category.label} className="flex flex-wrap gap-1.5">
      {Array.from({ length: Math.round(category.maxScore / step) + 1 }, (_, i) => i * step).map(
        (n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            onClick={() => onChange(n)}
            className={cn(
              'flex size-11 items-center justify-center rounded-[10px] border text-[15px] tabular-nums',
              value === n
                ? 'border-accent bg-accent text-on-accent'
                : 'border-line bg-bg text-text',
            )}
          >
            {formatNumber(n, locale)}
          </button>
        ),
      )}
    </div>
  );
}

/** The inspector scores one team on one check day. */
export function ScoreDialog({
  board,
  teamId,
  date: firstDate,
  check,
  onClose,
}: {
  board: CleanlinessWeekResponse;
  teamId: string;
  date: IsoDate;
  check: CleanlinessCheckDto | null;
  onClose: () => void;
}) {
  const t = useTranslations('cleanliness');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const team = board.teams.find((x) => x.id === teamId)!;
  const [date, setDate] = useState<IsoDate>(firstDate);
  const [scores, setScores] = useState<Record<string, number>>(() =>
    Object.fromEntries((check?.scores ?? []).map((s) => [s.categoryId, s.score])),
  );
  const [comment, setComment] = useState(check?.comment ?? '');
  // Active categories, plus inactive ones already scored in this check.
  const categories = board.categories.filter((c) => c.isActive || c.id in scores);
  const complete = categories.every((c) => scores[c.id] !== undefined);
  const total = categories.reduce((sum, c) => sum + (scores[c.id] ?? 0), 0);
  const max = categories.reduce((sum, c) => sum + c.maxScore, 0);

  const save = useMutation({
    mutationFn: (clear: boolean) =>
      api.cleanliness.save(teamId, date, {
        scores: clear
          ? []
          : categories.map((c) => ({ categoryId: c.id, score: scores[c.id] ?? 0 })),
        comment: clear ? null : comment.trim() || null,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.cleanliness(board.weekStart) });
      onClose();
    },
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={team.name}
        description={[
          formatDate(date, locale, { weekday: 'long', day: 'numeric', month: 'long' }),
          team.captain ? t('captain', { name: fullName(team.captain) }) : null,
        ]
          .filter(Boolean)
          .join(' · ')}
        className="sm:max-w-lg"
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (complete) save.mutate(false);
          }}
        >
          {!check && board.editableDates.length > 1 && (
            <div role="radiogroup" aria-label={t('visitDay')} className="flex flex-wrap gap-1.5">
              {board.editableDates.map((d) => (
                <button
                  key={d}
                  type="button"
                  role="radio"
                  aria-checked={d === date}
                  onClick={() => setDate(d)}
                  className={cn(
                    'flex min-h-11 min-w-16 flex-col items-center justify-center rounded-[10px] border px-3 text-sm',
                    d === date
                      ? 'border-accent bg-accent text-on-accent'
                      : 'border-line bg-bg text-text',
                  )}
                >
                  <span className="text-xs first-letter:uppercase">{formatWeekday(d, locale)}</span>
                  <span className="tabular-nums">{formatDate(d, locale, { day: 'numeric' })}</span>
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-col gap-5">
            {groupBySection(categories).map((g, gi) => {
              const room = roomColor(gi);
              return (
                <section
                  key={g.section ?? ''}
                  className="flex flex-col gap-3 rounded-[10px] border-l-4 p-3"
                  style={{ borderLeftColor: room.color, background: room.soft }}
                >
                  {g.section && (
                    <h3
                      className="font-display text-lg uppercase tracking-wide"
                      style={{ color: room.color }}
                    >
                      {g.section}
                    </h3>
                  )}
                  <ul className="flex flex-col gap-4">
                    {g.items.map((c) => (
                      <li key={c.id} className="flex flex-col gap-2">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-medium">{c.label}</span>
                          <span className="text-xs text-text-2 tabular-nums">
                            {t('scale', { max: c.maxScore })}
                          </span>
                        </div>
                        <ScoreInput
                          category={c}
                          value={scores[c.id]}
                          onChange={(v) => setScores((s) => ({ ...s, [c.id]: v }))}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
          <div className="flex items-center justify-between rounded-[10px] bg-surface-2 px-3 py-2">
            <span className="text-sm text-text-2">{t('total')}</span>
            <span className="font-display text-2xl tabular-nums">
              {formatNumber(total, locale)}/{max}
            </span>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="cleanliness-comment" className="text-sm font-medium">
              {t('comment')}
            </label>
            <Textarea
              id="cleanliness-comment"
              value={comment}
              maxLength={500}
              placeholder={t('commentPlaceholder')}
              onChange={(e) => setComment(e.target.value)}
            />
          </div>
          {save.isError && (
            <p role="alert" className="text-sm text-danger">
              {errorText(save.error)}
            </p>
          )}
          {!complete && <p className="text-sm text-text-2">{t('scoreAll')}</p>}
          <div className="flex gap-2">
            {check && (
              <Button
                type="button"
                variant="secondary"
                size="lg"
                aria-label={t('remove')}
                disabled={save.isPending}
                onClick={() => save.mutate(true)}
              >
                <Trash2 aria-hidden />
              </Button>
            )}
            <Button
              type="submit"
              size="lg"
              className="flex-1"
              disabled={!complete || save.isPending}
            >
              {tCommon('save')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
