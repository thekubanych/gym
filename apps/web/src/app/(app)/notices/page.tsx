'use client';

import { NOTICE_SENDERS, type NoticeDto, type SentNoticeDto } from '@club/shared';
import { Card, cn } from '@club/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { ComposeNotice } from '@/components/notices/compose-notice';
import { PushCard } from '@/components/push-card';
import { Segmented } from '@/components/segmented';
import { EmptyState, ErrorState, ListSkeleton, PageTitle } from '@/components/states';
import { api, queryKeys } from '@/lib/api';
import { formatStamp, fullName } from '@/lib/format';
import { useMe } from '@/lib/me';

function InboxItem({ notice }: { notice: NoticeDto }) {
  const tRoles = useTranslations('roles');
  const locale = useLocale();
  const { club } = useMe();
  const unread = notice.readAt === null;
  return (
    <Card className={cn('p-4', unread && 'border-accent')}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 font-medium">
            {unread && <span className="size-2 shrink-0 rounded-full bg-accent" aria-hidden />}
            <span className="truncate">{fullName(notice.sender)}</span>
          </div>
          <div className="text-xs text-text-2">{tRoles(notice.sender.role)}</div>
        </div>
        <time dateTime={notice.createdAt} className="shrink-0 text-xs text-text-2">
          {formatStamp(notice.createdAt, locale, club.timeZone)}
        </time>
      </div>
      <p className="mt-2 whitespace-pre-wrap break-words text-[15px]">{notice.body}</p>
    </Card>
  );
}

function SentItem({ notice }: { notice: SentNoticeDto }) {
  const t = useTranslations('notices');
  const locale = useLocale();
  const { club, user } = useMe();
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3 text-xs text-text-2">
        <span>
          {user.role === 'CAPTAIN' && notice.audience === 'all'
            ? t('audience.myTeam')
            : t(`audience.${notice.audience}`)}
        </span>
        <time dateTime={notice.createdAt}>
          {formatStamp(notice.createdAt, locale, club.timeZone)}
        </time>
      </div>
      <p className="mt-2 whitespace-pre-wrap break-words text-[15px]">{notice.body}</p>
      <p className="mt-2 text-sm text-text-2">
        {t('readOf', { read: notice.read, total: notice.recipients })}
      </p>
    </Card>
  );
}

/** Notices to the signed-in user; senders also write and see what they sent. */
export default function NoticesPage() {
  const t = useTranslations('notices');
  const queryClient = useQueryClient();
  const { user } = useMe();
  const canSend = NOTICE_SENDERS.includes(user.role);
  const [tab, setTab] = useState<'inbox' | 'sent'>('inbox');

  const inbox = useQuery({
    queryKey: queryKeys.notices,
    queryFn: api.notices.inbox,
    refetchInterval: 60_000,
  });
  const sent = useQuery({
    queryKey: queryKeys.noticesSent,
    queryFn: api.notices.sent,
    enabled: canSend && tab === 'sent',
  });

  // Opening the list reads what is new; the marks stay until the next visit.
  const unread = inbox.data?.unread ?? 0;
  useEffect(() => {
    if (unread === 0) return;
    void api.notices
      .read()
      .then(() => queryClient.invalidateQueries({ queryKey: queryKeys.me }))
      .catch(() => undefined);
  }, [unread, queryClient]);

  return (
    <div className="max-w-2xl">
      <PageTitle aside={canSend ? <ComposeNotice /> : undefined}>{t('title')}</PageTitle>
      <div className="mb-4">
        <PushCard hideWhenOn />
      </div>
      {canSend && (
        <div className="mb-4">
          <Segmented
            legend={t('list')}
            value={tab}
            tall
            onChange={setTab}
            options={[
              { value: 'inbox', label: t('inbox') },
              { value: 'sent', label: t('sent') },
            ]}
          />
        </div>
      )}

      {tab === 'inbox' ? (
        inbox.isPending ? (
          <ListSkeleton rows={3} rowClass="h-24" />
        ) : inbox.isError ? (
          <ErrorState error={inbox.error} onRetry={() => void inbox.refetch()} />
        ) : inbox.data.notices.length === 0 ? (
          <EmptyState>{t('empty')}</EmptyState>
        ) : (
          <ul className="flex flex-col gap-3">
            {inbox.data.notices.map((n) => (
              <li key={n.id}>
                <InboxItem notice={n} />
              </li>
            ))}
          </ul>
        )
      ) : sent.isPending ? (
        <ListSkeleton rows={3} rowClass="h-24" />
      ) : sent.isError ? (
        <ErrorState error={sent.error} onRetry={() => void sent.refetch()} />
      ) : sent.data.length === 0 ? (
        <EmptyState>{t('sentEmpty')}</EmptyState>
      ) : (
        <ul className="flex flex-col gap-3">
          {sent.data.map((n) => (
            <li key={n.id}>
              <SentItem notice={n} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
