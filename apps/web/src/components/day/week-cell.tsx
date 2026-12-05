'use client';

import { ENTRY_VALUE_MAX } from '@club/shared';
import { cn } from '@club/ui';
import { type KeyboardEvent, useState } from 'react';

export function clampValue(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(ENTRY_VALUE_MAX, Math.trunc(n)));
}

/** One number of the weekly table: the member types into it. */
export function WeekCell({
  value,
  reached,
  label,
  onSet,
  onCommit,
  onNext,
  inputRef,
}: {
  value: number;
  reached: boolean;
  label: string;
  onSet: (value: number) => void;
  onCommit: () => void;
  onNext: () => void;
  inputRef: (el: HTMLInputElement | null) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      onNext();
    }
  };

  return (
    <input
      ref={inputRef}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      enterKeyHint="next"
      autoComplete="off"
      aria-label={label}
      value={draft ?? String(value)}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
        setDraft(digits);
        onSet(clampValue(digits === '' ? 0 : Number(digits)));
      }}
      onBlur={() => {
        setDraft(null);
        onCommit();
      }}
      onKeyDown={onKeyDown}
      className={cn(
        'h-11 w-full min-w-0 rounded-[8px] border bg-bg text-center font-display text-base tabular-nums text-text',
        'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus)]',
        reached ? 'border-accent' : 'border-line',
        value === 0 && 'text-text-2',
      )}
    />
  );
}
