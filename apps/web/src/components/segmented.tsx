'use client';

import { cn } from '@club/ui';
import { useId } from 'react';

/** Two or more options side by side; native radio inputs keep it keyboard friendly. */
export function Segmented<T extends string>({
  legend,
  value,
  options,
  onChange,
  tall = false,
}: {
  legend: string;
  value: T;
  options: Array<{ value: T; label: string; lang?: string }>;
  onChange: (value: T) => void;
  /** Touch-sized options (44 px) instead of the compact ones of the side menu. */
  tall?: boolean;
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-1.5 text-xs uppercase tracking-wide text-text-2">{legend}</legend>
      <div
        className="grid gap-1 rounded-[10px] border border-line bg-bg p-1"
        style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      >
        {options.map((o) => (
          <label key={o.value} className="relative cursor-pointer" lang={o.lang}>
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
              className="peer sr-only"
            />
            <span
              className={cn(
                'flex items-center justify-center rounded-[8px] px-2 text-center text-sm text-text-2',
                'peer-checked:bg-surface-2 peer-checked:font-medium peer-checked:text-text',
                'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-1 peer-focus-visible:outline-[var(--focus)]',
                tall ? 'min-h-11' : 'min-h-9',
              )}
            >
              {o.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
