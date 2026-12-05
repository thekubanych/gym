import { type ComponentProps } from 'react';
import { cn } from './cn';

export const fieldClass =
  'w-full min-h-11 rounded-[10px] border border-line bg-surface px-3 text-base text-text md:text-[15px] ' +
  'placeholder:text-text-2 focus-visible:outline-2 focus-visible:outline-offset-1 ' +
  'focus-visible:outline-[var(--focus)] aria-invalid:border-danger disabled:opacity-60';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(fieldClass, className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cn(fieldClass, 'min-h-20 py-2', className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return <select className={cn(fieldClass, 'appearance-auto pr-2', className)} {...props} />;
}

export function Label({ className, ...props }: ComponentProps<'label'>) {
  return <label className={cn('text-sm text-text-2', className)} {...props} />;
}
