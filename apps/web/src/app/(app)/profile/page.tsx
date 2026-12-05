'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { AccountPanel } from '@/components/account-panel';
import { PushCard } from '@/components/push-card';
import { PageTitle } from '@/components/states';
import { useMe } from '@/lib/me';
import { phoneNavFor } from '@/lib/nav';

/** Phone tab: sections that did not fit the tabs, notifications of this device and the account. */
export default function ProfilePage() {
  const t = useTranslations('nav');
  const { user } = useMe();
  const { overflow } = phoneNavFor(user);
  return (
    <div className="max-w-md">
      <PageTitle>{t(overflow.length > 0 ? 'more' : 'profile')}</PageTitle>
      {overflow.length > 0 && (
        <nav
          aria-label={t('sections')}
          className="mb-5 divide-y divide-line rounded-xl border border-line bg-surface lg:hidden"
        >
          {overflow.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.key}
                href={item.href}
                className="flex min-h-14 items-center gap-3 px-4 text-[15px]"
              >
                <Icon className="size-5 text-text-2" aria-hidden />
                <span className="flex-1">{t(item.key)}</span>
                <ChevronRight className="size-4 text-text-2" aria-hidden />
              </Link>
            );
          })}
        </nav>
      )}
      <div className="mb-5">
        <PushCard always />
      </div>
      <AccountPanel variant="page" />
    </div>
  );
}
