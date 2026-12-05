'use client';

import { type IssuedCredentials } from '@club/shared';
import { Button, Dialog, DialogContent, Label } from '@club/ui';
import { Check, Copy } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useId, useState } from 'react';

export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: (id: string) => ReactNode;
  hint?: string;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children(id)}
      {hint && <p className="text-xs text-text-2">{hint}</p>}
    </div>
  );
}

export function CheckboxField({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px]">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-5 accent-[var(--accent)]"
      />
      {label}
    </label>
  );
}

export function CopyButton({
  text,
  label,
  iconOnly,
}: {
  text: string;
  label?: string;
  iconOnly?: boolean;
}) {
  const t = useTranslations('common');
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard unavailable: the text stays visible for manual copying
    }
  };
  return (
    <Button
      variant="secondary"
      size={iconOnly ? 'icon' : 'sm'}
      className="shrink-0"
      onClick={() => void copy()}
      aria-label={copied ? t('copied') : (label ?? t('copy'))}
      title={label ?? t('copy')}
    >
      {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
      {!iconOnly && (copied ? t('copied') : (label ?? t('copy')))}
    </Button>
  );
}

/** Shows an issued login and password once. */
export function CredentialsDialog({
  credentials,
  name,
  onClose,
}: {
  credentials: IssuedCredentials | null;
  name: string;
  onClose: () => void;
}) {
  const t = useTranslations('admin');
  const tCommon = useTranslations('common');
  return (
    <Dialog open={credentials !== null} onOpenChange={(open) => !open && onClose()}>
      {credentials && (
        <DialogContent
          title={t('credentialsTitle')}
          description={`${name}. ${t('credentialsHint')}`}
        >
          <dl className="flex flex-col gap-3">
            {(
              [
                [t('login'), credentials.login],
                [t('password'), credentials.password],
              ] as const
            ).map(([label, value]) => (
              <div
                key={label}
                className="flex items-center justify-between gap-3 rounded-[10px] border border-line p-3"
              >
                <div className="min-w-0">
                  <dt className="text-xs text-text-2">{label}</dt>
                  <dd className="font-mono text-xl tracking-wider break-all">{value}</dd>
                </div>
                <CopyButton text={value} iconOnly />
              </div>
            ))}
          </dl>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <CopyButton
              text={`${t('login')}: ${credentials.login}\n${t('password')}: ${credentials.password}`}
              label={t('copyBoth')}
            />
            <Button onClick={onClose}>{tCommon('close')}</Button>
          </div>
        </DialogContent>
      )}
    </Dialog>
  );
}

export function ConfirmDialog({
  open,
  title,
  text,
  confirmLabel,
  danger,
  pending,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  text: string;
  confirmLabel: string;
  danger?: boolean;
  pending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const tCommon = useTranslations('common');
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onCancel()}>
      <DialogContent title={title} description={text}>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onCancel}>
            {tCommon('cancel')}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} disabled={pending} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-sm text-danger">
      {message}
    </p>
  );
}
