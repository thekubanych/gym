'use client';

import { useTranslations } from 'next-intl';
import { PageTitle } from './states';
import { type NavKey } from '@/lib/nav';

/** Temporary screen body until the screen is built. */
export function Placeholder({ navKey }: { navKey: NavKey }) {
  const t = useTranslations('nav');
  return <PageTitle>{t(navKey)}</PageTitle>;
}
