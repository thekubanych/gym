'use client';

import { Card, Input } from '@club/ui';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Search, Users, X } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { ListSkeleton } from '@/components/states';
import { api, queryKeys } from '@/lib/api';
import { fullName } from '@/lib/format';

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return debounced;
}

/**
 * Search of people and teams within what the viewer sees:
 * the head coach — the club, a coach — own teams.
 */
export function PeopleSearch() {
  const t = useTranslations('people');
  const tRoles = useTranslations('roles');
  const [text, setText] = useState('');
  const q = useDebounced(text.trim(), 250);

  const result = useQuery({
    queryKey: queryKeys.peopleSearch(q),
    queryFn: () => api.people.search(q),
    enabled: q.length > 0,
    staleTime: 30_000,
  });

  return (
    <div role="search" className="mb-4">
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-2"
          aria-hidden
        />
        <Input
          type="search"
          aria-label={t('search')}
          placeholder={t('searchPlaceholder')}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="pl-9 pr-10 [&::-webkit-search-cancel-button]:appearance-none"
          enterKeyHint="search"
          autoComplete="off"
        />
        {text && (
          <button
            type="button"
            aria-label={t('clear')}
            onClick={() => setText('')}
            className="absolute right-1 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full text-text-2 hover:text-text"
          >
            <X className="size-4" aria-hidden />
          </button>
        )}
      </div>

      {q.length > 0 && (
        <Card className="mt-2 overflow-hidden" aria-live="polite">
          {result.isPending ? (
            <div className="p-3">
              <ListSkeleton rows={3} rowClass="h-10" />
            </div>
          ) : result.isError ? (
            <p className="p-4 text-sm text-danger">{t('searchFailed')}</p>
          ) : result.data.people.length === 0 && result.data.teams.length === 0 ? (
            <p className="p-4 text-sm text-text-2">{t('notFound')}</p>
          ) : (
            <ul className="max-h-[60dvh] divide-y divide-line overflow-y-auto">
              {result.data.teams.map((team) => (
                <li key={`team-${team.id}`}>
                  <Link
                    href={`/plan?team=${team.id}`}
                    className="flex min-h-14 items-center gap-3 px-4 py-2 hover:bg-surface-2"
                  >
                    <Users className="size-5 shrink-0 text-text-2" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{team.name}</span>
                      <span className="block truncate text-xs text-text-2">
                        {t('teamPlan')}
                        {team.captain ? ` · ${fullName(team.captain)}` : ''}
                      </span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-text-2" aria-hidden />
                  </Link>
                </li>
              ))}
              {result.data.people.map((p) => (
                <li key={p.id}>
                  <Link
                    href={`/people/${p.id}`}
                    className="flex min-h-14 items-center gap-3 px-4 py-2 hover:bg-surface-2"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{fullName(p)}</span>
                      <span className="block truncate text-xs text-text-2">
                        {tRoles(p.role)}
                        {p.team ? ` · ${p.team.name}` : ''}
                      </span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-text-2" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
