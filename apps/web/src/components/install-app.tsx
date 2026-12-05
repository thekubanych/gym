'use client';

import { Button, Card, Dialog, DialogClose, DialogContent, DialogTrigger } from '@club/ui';
import { Download, Share, Smartphone, SquarePlus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useInstall } from '@/lib/install';
import { useMe } from '@/lib/me';

/** Safari installs only by hand: the two taps, in order. */
function IosSteps() {
  const t = useTranslations('install');
  return (
    <ol className="flex flex-col gap-2 text-sm">
      <li className="flex items-start gap-2">
        <Share className="mt-0.5 size-4 shrink-0 text-text-2" aria-hidden />
        <span>1. {t('iosStep1')}</span>
      </li>
      <li className="flex items-start gap-2">
        <SquarePlus className="mt-0.5 size-4 shrink-0 text-text-2" aria-hidden />
        <span>2. {t('iosStep2')}</span>
      </li>
    </ol>
  );
}

/**
 * A hint on the first screen after sign-in, until the portal is installed or the hint is hidden.
 * iPhone users who keep a diary get the same steps from the reminders card of "Today".
 */
export function InstallHint() {
  const t = useTranslations('install');
  const { user } = useMe();
  const { state, hintHidden, install, hideHint } = useInstall();

  const offered = state === 'prompt' || (state === 'ios' && !user.tracksDaily);
  if (!offered || hintHidden) return null;

  return (
    <Card className="mb-4 p-4" role="region" aria-labelledby="install-hint-title">
      <h2 id="install-hint-title" className="flex items-center gap-2 font-medium">
        <Smartphone className="size-5 shrink-0 text-accent" aria-hidden />
        {t('title')}
      </h2>
      <p className="mt-1 text-sm text-text-2">{t('text')}</p>
      {state === 'ios' && (
        <div className="mt-3">
          <IosSteps />
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {state === 'prompt' && (
          <Button onClick={() => void install()}>
            <Download aria-hidden />
            {t('install')}
          </Button>
        )}
        <Button variant="ghost" onClick={hideHint}>
          {t('hide')}
        </Button>
      </div>
    </Card>
  );
}

/** The same offer, always at hand in the profile — also after the hint was hidden. */
export function InstallButton({ variant }: { variant: 'sidebar' | 'page' }) {
  const t = useTranslations('install');
  const tCommon = useTranslations('common');
  const { state, install } = useInstall();
  if (state !== 'prompt' && state !== 'ios') return null;

  const look =
    variant === 'page'
      ? ({ variant: 'secondary', size: 'lg', className: 'w-full' } as const)
      : ({
          variant: 'ghost',
          size: 'sm',
          className: 'justify-start px-2 text-text-2 hover:text-text',
        } as const);
  const content = (
    <>
      <Download aria-hidden />
      {t('installApp')}
    </>
  );

  if (state === 'prompt') {
    return (
      <Button {...look} onClick={() => void install()}>
        {content}
      </Button>
    );
  }
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button {...look}>{content}</Button>
      </DialogTrigger>
      <DialogContent title={t('iosTitle')} description={t('text')}>
        <IosSteps />
        <DialogClose asChild>
          <Button variant="secondary" className="mt-4 w-full">
            {tCommon('close')}
          </Button>
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}
