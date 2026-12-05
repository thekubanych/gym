'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { ListSkeleton } from '@/components/states';
import { useMe } from '@/lib/me';
import { homeFor } from '@/lib/nav';

/** The start screen depends on the role. */
export default function HomePage() {
  const { user } = useMe();
  const router = useRouter();
  useEffect(() => {
    router.replace(homeFor(user));
  }, [router, user]);
  return <ListSkeleton rows={3} />;
}
