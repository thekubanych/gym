'use client';

import { cn, Skeleton } from '@club/ui';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type ReactNode } from 'react';
import { api, queryKeys } from '@/lib/api';
import { MeProvider } from '@/lib/me';
import { homeFor, type NavItem, navFor, phoneNavFor } from '@/lib/nav';
import { DaySyncBridge } from './day-sync-bridge';
import { InstallHint } from './install-app';
import { ErrorState } from './states';
import { AccountPanel } from './account-panel';

function isActive(pathname: string, item: NavItem): boolean {
  if (item.href === '/admin') return pathname === '/admin';
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

/** A dot with the number of unread notices next to the "Notices" section. */
function UnreadBadge({ count, className }: { count: number; className?: string }) {
  const t = useTranslations('notices');
  if (count <= 0) return null;
  return (
    <span
      className={cn(
        'inline-flex min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-[11px] font-semibold leading-5 text-on-accent tabular-nums',
        className,
      )}
    >
      <span aria-hidden>{count > 99 ? '99+' : count}</span>
      <span className="sr-only">{t('unreadCount', { count })}</span>
    </span>
  );
}

/** Bottom tabs on phones, a side menu on desktops; the same screens in a wider grid. */
export function AppShell({ children }: { children: ReactNode }) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const me = useQuery({
    queryKey: queryKeys.me,
    queryFn: api.me,
    staleTime: 60_000,
    // Keeps the unread notices fresh while the portal is open.
    refetchInterval: 60_000,
  });

  if (me.isPending) {
    return (
      <div className="mx-auto flex max-w-xl flex-col gap-3 p-4">
        <Skeleton className="h-11 w-40" />
        <Skeleton className="h-32" />
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
      </div>
    );
  }
  if (me.isError) {
    return (
      <div className="mx-auto max-w-xl p-4">
        <ErrorState error={me.error} onRetry={() => void me.refetch()} />
      </div>
    );
  }

  const { user, club } = me.data;
  const sideItems = navFor(user);
  const phone = phoneNavFor(user);
  const unread = me.data.unreadNotices;

  return (
    <MeProvider value={me.data}>
      <DaySyncBridge />
      <div className="min-h-dvh lg:grid lg:grid-cols-[240px_1fr]">
        {/* Desktop side menu */}
        <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-surface p-3 lg:flex">
          <div className="px-2 py-2">
            <span className="font-display text-xl font-medium uppercase tracking-wide">
              {club.name}
            </span>
          </div>
          <nav aria-label={t('main')} className="mt-4 flex flex-col gap-1">
            {sideItems.map((item) => {
              const active = isActive(pathname, item);
              const Icon = item.icon;
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex min-h-11 items-center gap-3 rounded-[10px] px-3 text-[15px]',
                    active
                      ? 'bg-surface-2 text-text'
                      : 'text-text-2 hover:bg-surface-2 hover:text-text',
                  )}
                >
                  <Icon className={cn('size-5', active && 'text-accent')} aria-hidden />
                  {t(item.key)}
                  {item.key === 'notices' && <UnreadBadge count={unread} className="ml-auto" />}
                </Link>
              );
            })}
          </nav>
          <AccountPanel variant="sidebar" className="mt-auto border-t border-line pt-4" />
        </aside>

        <div className="flex min-h-dvh flex-col">
          {/* Phone header */}
          <header className="sticky top-0 z-30 flex min-h-12 items-center border-b border-line bg-bg/95 px-4 pt-[env(safe-area-inset-top)] backdrop-blur lg:hidden">
            <span className="font-display text-lg font-medium uppercase tracking-wide">
              {club.name}
            </span>
          </header>

          <main className="mx-auto w-full max-w-xl flex-1 px-4 pb-28 pt-4 lg:max-w-5xl lg:px-8 lg:pb-10 lg:pt-8">
            {pathname === homeFor(user) && <InstallHint />}
            {children}
          </main>

          {/* Phone bottom tabs */}
          <nav
            aria-label={t('main')}
            className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
          >
            <ul className="mx-auto flex max-w-xl">
              {phone.tabs.map((item) => {
                const active =
                  isActive(pathname, item) ||
                  (item.key === 'more' && phone.overflow.some((o) => isActive(pathname, o)));
                const Icon = item.icon;
                return (
                  <li key={item.key} className="flex-1">
                    <Link
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'relative flex min-h-14 flex-col items-center justify-center gap-0.5 px-0.5 text-[11px]',
                        active ? 'text-text' : 'text-text-2',
                      )}
                    >
                      <Icon className={cn('size-5', active && 'text-accent')} aria-hidden />
                      <span className="w-full truncate text-center">{t(item.key)}</span>
                      {item.key === 'notices' && (
                        <UnreadBadge
                          count={unread}
                          className="absolute left-1/2 top-1.5 ml-1.5 min-w-4 px-1 text-[10px] leading-4"
                        />
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      </div>
    </MeProvider>
  );
}
