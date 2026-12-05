'use client';

import { Button, cn } from '@club/ui';
import { useQueryClient } from '@tanstack/react-query';
import { LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import {
  type Locale,
  LOCALE_COOKIE,
  setPreferenceCookie,
  type Theme,
  THEME_COOKIE,
} from '@/i18n/config';
import { api } from '@/lib/api';
import { fullName } from '@/lib/format';
import { useMe } from '@/lib/me';
import { clearOfflineData } from '@/lib/offline-store';
import { InstallButton } from './install-app';
import { Segmented } from './segmented';

type Variant = 'sidebar' | 'page';

function currentTheme(): Theme {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

/** Who is signed in, the language and theme of this device, and sign-out. */
export function AccountPanel({ variant, className }: { variant: Variant; className?: string }) {
  const t = useTranslations('nav');
  const tRoles = useTranslations('roles');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useMe();
  const [theme, setTheme] = useState<Theme>(currentTheme);

  const changeLocale = (value: Locale) => {
    setPreferenceCookie(LOCALE_COOKIE, value);
    router.refresh();
  };

  const changeTheme = (next: Theme) => {
    setPreferenceCookie(THEME_COOKIE, next);
    document.documentElement.dataset.theme = next;
    setTheme(next);
  };

  const logout = async () => {
    try {
      await api.auth.logout();
    } finally {
      queryClient.clear();
      clearOfflineData();
      // A full reload drops every in-memory cache of the previous user.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign('/login');
    }
  };

  return (
    <section
      aria-label={t('account')}
      className={cn('flex flex-col', variant === 'page' ? 'gap-5' : 'gap-3', className)}
    >
      <div className={variant === 'page' ? 'rounded-xl border border-line bg-surface p-4' : 'px-1'}>
        <div className={cn('font-medium', variant === 'page' ? 'text-lg' : 'text-[15px]')}>
          {fullName(user)}
        </div>
        <div className="text-sm text-text-2">
          {tRoles(user.role)}
          {user.teamName ? ` · ${user.teamName}` : ''}
        </div>
      </div>
      <Segmented
        legend={t('language')}
        value={locale}
        tall={variant === 'page'}
        onChange={changeLocale}
        options={[
          { value: 'ky', label: 'Кыргызча', lang: 'ky' },
          { value: 'ru', label: 'Русский', lang: 'ru' },
          { value: 'en', label: 'English', lang: 'en' },
        ]}
      />
      <Segmented
        legend={t('theme')}
        value={theme}
        tall={variant === 'page'}
        onChange={changeTheme}
        options={[
          { value: 'dark', label: t('themeDark') },
          { value: 'light', label: t('themeLight') },
        ]}
      />
      <InstallButton variant={variant} />
      <Button
        variant={variant === 'page' ? 'secondary' : 'ghost'}
        size={variant === 'page' ? 'lg' : 'sm'}
        className={variant === 'page' ? 'w-full' : 'justify-start px-2 text-text-2 hover:text-text'}
        onClick={() => void logout()}
      >
        <LogOut aria-hidden />
        {t('logout')}
      </Button>
    </section>
  );
}
