'use client';

import { NOTICE_TEXT_MAX, type NoticeAudienceKind, type SendNoticeResponse } from '@club/shared';
import { Button, cn, Dialog, DialogContent, DialogTrigger, Input, Label } from '@club/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, PenLine, Search, Send } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { ErrorState, ListSkeleton } from '@/components/states';
import { api, queryKeys } from '@/lib/api';
import { useErrorText } from '@/lib/errors';
import { fullName } from '@/lib/format';
import { useMe } from '@/lib/me';

function ToggleRow({
  checked,
  onChange,
  title,
  subtitle,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  title: string;
  subtitle?: string | null;
}) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-1.5">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-5 shrink-0 accent-[var(--accent)]"
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px]">{title}</span>
        {subtitle && <span className="block truncate text-xs text-text-2">{subtitle}</span>}
      </span>
    </label>
  );
}

function toggle(list: string[], id: string, on: boolean): string[] {
  return on ? [...list, id] : list.filter((x) => x !== id);
}

/**
 * Writing a notice: to everyone, a group, chosen teams or chosen people.
 * The server decides whom the sender may reach.
 */
export function ComposeNotice() {
  const t = useTranslations('notices');
  const { user } = useMe();
  // A captain writes only to the own team: "all" is the whole team.
  const kindLabel = (k: NoticeAudienceKind) =>
    user.role === 'CAPTAIN' && k === 'all' ? t('audience.myTeam') : t(`audience.${k}`);
  const tRoles = useTranslations('roles');
  const tCommon = useTranslations('common');
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<NoticeAudienceKind>('all');
  const [teamIds, setTeamIds] = useState<string[]>([]);
  const [userIds, setUserIds] = useState<string[]>([]);
  const [filter, setFilter] = useState('');
  const [body, setBody] = useState('');
  const [result, setResult] = useState<SendNoticeResponse | null>(null);

  const audience = useQuery({
    queryKey: queryKeys.noticeAudience,
    queryFn: api.notices.audience,
    enabled: open,
  });

  const people = useMemo(() => {
    const list = audience.data?.people ?? [];
    const q = filter.trim().toLowerCase();
    if (!q) return list;
    return list.filter((p) =>
      `${p.lastName} ${p.firstName} ${p.team?.name ?? ''}`.toLowerCase().includes(q),
    );
  }, [audience.data, filter]);

  const send = useMutation({
    mutationFn: () =>
      api.notices.send({
        audience: kind,
        body: body.trim(),
        ...(kind === 'teams' ? { teamIds } : {}),
        ...(kind === 'people' ? { userIds } : {}),
      }),
    onSuccess: (res) => {
      setResult(res);
      setBody('');
      setTeamIds([]);
      setUserIds([]);
      void queryClient.invalidateQueries({ queryKey: queryKeys.noticesSent });
    },
  });

  const ready =
    body.trim().length > 0 &&
    (kind !== 'teams' || teamIds.length > 0) &&
    (kind !== 'people' || userIds.length > 0);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setResult(null);
          send.reset();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" className="shrink-0">
          <PenLine aria-hidden />
          {t('compose')}
        </Button>
      </DialogTrigger>
      <DialogContent title={t('composeTitle')} className="sm:max-w-lg">
        {result ? (
          <div className="flex flex-col gap-4">
            <p role="status" className="flex items-start gap-2 text-[15px]">
              <Check className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden />
              <span>
                {t('sentTo', { count: result.recipients })}
                <span className="block text-sm text-text-2">
                  {t('deliveredTo', { count: result.delivered })}
                </span>
              </span>
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" size="lg" onClick={() => setResult(null)}>
                {t('writeMore')}
              </Button>
              <Button size="lg" onClick={() => setOpen(false)}>
                {tCommon('close')}
              </Button>
            </div>
          </div>
        ) : audience.isPending ? (
          <ListSkeleton rows={4} rowClass="h-11" />
        ) : audience.isError ? (
          <ErrorState error={audience.error} onRetry={() => void audience.refetch()} />
        ) : (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (ready) send.mutate();
            }}
          >
            <fieldset>
              <legend className="mb-1.5 text-xs uppercase tracking-wide text-text-2">
                {t('to')}
              </legend>
              <div className="flex flex-wrap gap-2">
                {audience.data.kinds.map((k) => (
                  <label key={k} className="cursor-pointer">
                    <input
                      type="radio"
                      name="notice-audience"
                      value={k}
                      checked={kind === k}
                      onChange={() => setKind(k)}
                      className="peer sr-only"
                    />
                    <span
                      className={cn(
                        'inline-flex min-h-10 items-center rounded-full border px-3.5 text-sm',
                        'peer-focus-visible:outline-2 peer-focus-visible:outline-[var(--focus)]',
                        kind === k
                          ? 'border-accent bg-accent text-on-accent'
                          : 'border-line bg-bg text-text',
                      )}
                    >
                      {kindLabel(k)}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            {kind === 'teams' && (
              <div className="max-h-56 divide-y divide-line overflow-y-auto rounded-[10px] border border-line">
                {audience.data.teams.map((team) => (
                  <ToggleRow
                    key={team.id}
                    checked={teamIds.includes(team.id)}
                    onChange={(on) => setTeamIds((l) => toggle(l, team.id, on))}
                    title={team.name}
                    subtitle={team.captain ? fullName(team.captain) : null}
                  />
                ))}
              </div>
            )}

            {kind === 'people' && (
              <div className="flex flex-col gap-2">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-2"
                    aria-hidden
                  />
                  <Input
                    type="search"
                    aria-label={t('filterPeople')}
                    placeholder={t('filterPeople')}
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    className="pl-9"
                  />
                </div>
                <div className="max-h-56 divide-y divide-line overflow-y-auto rounded-[10px] border border-line">
                  {people.map((p) => (
                    <ToggleRow
                      key={p.id}
                      checked={userIds.includes(p.id)}
                      onChange={(on) => setUserIds((l) => toggle(l, p.id, on))}
                      title={fullName(p)}
                      subtitle={[tRoles(p.role), p.team?.name].filter(Boolean).join(' · ')}
                    />
                  ))}
                  {people.length === 0 && (
                    <p className="p-3 text-sm text-text-2">{tCommon('empty')}</p>
                  )}
                </div>
                <p className="text-xs text-text-2">{t('chosen', { count: userIds.length })}</p>
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="notice-body">{t('text')}</Label>
              <textarea
                id="notice-body"
                required
                rows={4}
                maxLength={NOTICE_TEXT_MAX}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="min-h-28 w-full rounded-[10px] border border-line bg-surface px-3 py-2 text-[15px] text-text placeholder:text-text-2 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus)]"
              />
              <p className="text-right text-xs tabular-nums text-text-2">
                {body.length}/{NOTICE_TEXT_MAX}
              </p>
            </div>

            {send.isError && (
              <p role="alert" className="text-sm text-danger">
                {errorText(send.error)}
              </p>
            )}
            <Button type="submit" size="lg" className="w-full" disabled={!ready || send.isPending}>
              <Send aria-hidden />
              {send.isPending ? t('sending') : t('send')}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
