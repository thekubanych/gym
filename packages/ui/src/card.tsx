import { type ComponentProps } from 'react';
import { cn } from './cn';

/** Depth comes from the difference of background and line, never from shadows. */
export function Card({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('rounded-xl border border-line bg-surface', className)} {...props} />;
}

export function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      aria-hidden
      className={cn('animate-pulse rounded-[10px] bg-surface-2', className)}
      {...props}
    />
  );
}

/** A thin progress bar; `value` from 0 to 1. */
export function ProgressBar({
  value,
  className,
  tone = 'accent',
  label,
}: {
  value: number;
  className?: string;
  tone?: 'accent' | 'warning' | 'muted';
  label?: string;
}) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  const color = tone === 'accent' ? 'bg-accent' : tone === 'warning' ? 'bg-warning' : 'bg-text-2';
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      className={cn('h-1 w-full overflow-hidden rounded-full bg-line', className)}
    >
      <div
        className={cn('h-full rounded-full transition-[width] duration-200', color)}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
