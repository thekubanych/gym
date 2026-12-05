'use client';

import { type DayStatus } from '@club/shared';
import { cn } from '@club/ui';
import { BadgeCheck, CircleAlert, CircleCheck, CircleDashed, type LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';

export const STATUS_STYLE: Record<DayStatus, { icon: LucideIcon; text: string; bg: string }> = {
  NOT_FILLED: { icon: CircleDashed, text: 'text-danger', bg: 'bg-danger-soft' },
  BELOW_MIN: { icon: CircleAlert, text: 'text-warning', bg: 'bg-warning-soft' },
  MIN_MET: { icon: CircleCheck, text: 'text-accent', bg: 'bg-accent-soft' },
  FULL_NORM: { icon: BadgeCheck, text: 'text-accent', bg: 'bg-accent-soft' },
};

/** Status is told by an icon and words, never by color alone. */
export function StatusBadge({
  status,
  className,
  compact,
}: {
  status: DayStatus;
  className?: string;
  compact?: boolean;
}) {
  const t = useTranslations('status');
  const style = STATUS_STYLE[status];
  const Icon = style.icon;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-medium',
        style.bg,
        style.text,
        className,
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      <span className={compact ? 'sr-only' : undefined}>{t(status)}</span>
    </span>
  );
}

export function StatusIcon({ status, className }: { status: DayStatus; className?: string }) {
  const t = useTranslations('status');
  const style = STATUS_STYLE[status];
  const Icon = style.icon;
  return <Icon className={cn('size-4', style.text, className)} aria-label={t(status)} role="img" />;
}

/** A day tells only whether it was filled in: the minimum is counted per week. */
export function dayMarkStyle(status: DayStatus): { icon: LucideIcon; text: string; bg: string } {
  return status === 'NOT_FILLED'
    ? STATUS_STYLE.NOT_FILLED
    : { icon: CircleCheck, text: 'text-text', bg: 'bg-surface-2' };
}

export function DayMark({ status, className }: { status: DayStatus; className?: string }) {
  const t = useTranslations('status');
  const style = dayMarkStyle(status);
  const Icon = style.icon;
  return (
    <Icon
      className={cn('size-4', style.text, className)}
      aria-label={t(status === 'NOT_FILLED' ? 'NOT_FILLED' : 'FILLED')}
      role="img"
    />
  );
}
