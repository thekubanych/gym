'use client';

import { type IssuedCredentials } from '@club/shared';
import { Button, Card, Dialog, DialogContent, Input } from '@club/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Crown, KeyRound, PenLine, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { ConfirmDialog, CredentialsDialog, Field, FormError } from '@/components/admin/common';
import { ReportExport } from '@/components/report-export';
import { EmptyState, ErrorState, ListSkeleton, PageTitle } from '@/components/states';
import { DayMark, StatusBadge } from '@/components/status-badge';
import { api, queryKeys } from '@/lib/api';
import { useErrorText } from '@/lib/errors';
import { formatDate, formatWeekday, fullName } from '@/lib/format';

function AddMemberButton() {
  const t = useTranslations('team');
  const tAdmin = useTranslations('admin');
  const tCommon = useTranslations('common');
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [issued, setIssued] = useState<{ name: string; credentials: IssuedCredentials } | null>(
    null,
  );

  const create = useMutation({
    mutationFn: () =>
      api.team.createMember({
        firstName,
        lastName,
        login: login.trim() || undefined,
        password: password || undefined,
      }),
    onSuccess: (res) => {
      setOpen(false);
      setFirstName('');
      setLastName('');
      setLogin('');
      setPassword('');
      setIssued({ name: fullName(res.user), credentials: res.credentials });
      void queryClient.invalidateQueries({ queryKey: queryKeys.team });
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };

  return (
    <>
      <Button
        onClick={() => {
          create.reset();
          setOpen(true);
        }}
      >
        <Plus aria-hidden />
        <span className="sr-only sm:not-sr-only">{t('addMember')}</span>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        {open && (
          <DialogContent title={t('addMemberTitle')}>
            <form onSubmit={submit} className="flex flex-col gap-4">
              <Field label={tAdmin('lastName')}>
                {(id) => (
                  <Input
                    id={id}
                    required
                    maxLength={60}
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                  />
                )}
              </Field>
              <Field label={tAdmin('firstName')}>
                {(id) => (
                  <Input
                    id={id}
                    required
                    maxLength={60}
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                  />
                )}
              </Field>
              <Field label={tAdmin('login')} hint={tAdmin('loginHint')}>
                {(id) => (
                  <Input
                    id={id}
                    maxLength={40}
                    pattern="[A-Za-z0-9._\-]{3,40}"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={login}
                    onChange={(e) => setLogin(e.target.value)}
                  />
                )}
              </Field>
              <Field label={tAdmin('password')} hint={tAdmin('passwordHint')}>
                {(id) => (
                  <Input
                    id={id}
                    type="text"
                    minLength={8}
                    maxLength={128}
                    autoComplete="off"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                )}
              </Field>
              <FormError message={create.isError ? errorText(create.error) : null} />
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setOpen(false)}>
                  {tCommon('cancel')}
                </Button>
                <Button type="submit" disabled={create.isPending}>
                  {tCommon('save')}
                </Button>
              </div>
            </form>
          </DialogContent>
        )}
      </Dialog>
      <CredentialsDialog
        credentials={issued?.credentials ?? null}
        name={issued?.name ?? ''}
        onClose={() => setIssued(null)}
      />
    </>
  );
}

function ResetPasswordButton({
  member,
}: {
  member: { id: string; firstName: string; lastName: string };
}) {
  const t = useTranslations('team');
  const tAdmin = useTranslations('admin');
  const tCommon = useTranslations('common');
  const errorText = useErrorText();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [issued, setIssued] = useState<IssuedCredentials | null>(null);

  const reset = useMutation({
    mutationFn: () => api.team.resetMemberPassword(member.id, password || undefined),
    onSuccess: (credentials) => {
      setOpen(false);
      setPassword('');
      setIssued(credentials);
    },
  });

  return (
    <>
      <Button
        variant="secondary"
        className="mt-2 w-full"
        onClick={() => {
          reset.reset();
          setPassword('');
          setOpen(true);
        }}
      >
        <KeyRound aria-hidden />
        {t('resetPassword')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        {open && (
          <DialogContent
            title={t('resetPassword')}
            description={tAdmin('resetConfirm', { name: fullName(member) })}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                reset.mutate();
              }}
              className="flex flex-col gap-4"
            >
              <Field label={tAdmin('password')} hint={tAdmin('resetHint')}>
                {(id) => (
                  <Input
                    id={id}
                    type="text"
                    minLength={8}
                    maxLength={128}
                    autoComplete="off"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                )}
              </Field>
              <FormError message={reset.isError ? errorText(reset.error) : null} />
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setOpen(false)}>
                  {tCommon('cancel')}
                </Button>
                <Button type="submit" disabled={reset.isPending}>
                  {t('resetPassword')}
                </Button>
              </div>
            </form>
          </DialogContent>
        )}
      </Dialog>
      <CredentialsDialog
        credentials={issued}
        name={fullName(member)}
        onClose={() => setIssued(null)}
      />
    </>
  );
}

function RemoveMemberButton({
  member,
}: {
  member: { id: string; firstName: string; lastName: string };
}) {
  const t = useTranslations('team');
  const tManage = useTranslations('manage');
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = useMutation({
    mutationFn: () => api.team.removeMember(member.id),
    onSuccess: () => {
      setOpen(false);
      void queryClient.invalidateQueries({ queryKey: queryKeys.team });
    },
    onError: (err) => {
      setOpen(false);
      setError(errorText(err));
    },
  });

  return (
    <>
      <Button
        variant="ghost"
        className="mt-2 w-full text-danger"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      >
        <Trash2 aria-hidden />
        {t('removeMember')}
      </Button>
      <FormError message={error} />
      <ConfirmDialog
        open={open}
        title={tManage('deleteTitle')}
        text={tManage('deleteText', { name: fullName(member) })}
        confirmLabel={tManage('delete')}
        danger
        pending={remove.isPending}
        onConfirm={() => remove.mutate()}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}

export default function TeamPage() {
  const t = useTranslations('team');
  const tStatus = useTranslations('status');
  const locale = useLocale();
  const team = useQuery({ queryKey: queryKeys.team, queryFn: api.team.get });

  if (team.isPending) {
    return (
      <>
        <PageTitle>{t('title')}</PageTitle>
        <ListSkeleton rows={6} rowClass="h-32" />
      </>
    );
  }
  if (team.isError) {
    return (
      <>
        <PageTitle>{t('title')}</PageTitle>
        <ErrorState error={team.error} onRetry={() => void team.refetch()} />
      </>
    );
  }

  const { members, editFrom } = team.data;

  return (
    <>
      <PageTitle
        aside={
          <div className="flex items-center gap-2">
            <AddMemberButton />
            <ReportExport />
          </div>
        }
      >
        {team.data.team.name}
      </PageTitle>
      <p className="-mt-2 mb-1 text-sm text-text-2">
        {t('coachLabel')}: {team.data.coach ? fullName(team.data.coach) : t('noCoach')}
      </p>
      <p className="mb-4 text-sm text-text-2">
        {t('editFrom', { date: formatDate(editFrom, locale, { day: 'numeric', month: 'long' }) })}
      </p>

      {members.length === 0 ? (
        <EmptyState>{t('empty')}</EmptyState>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {members.map((m) => (
            <li key={m.id}>
              <Card className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 font-medium">
                      {m.isCaptain && (
                        <Crown
                          className="size-4 text-accent"
                          aria-label={t('captain')}
                          role="img"
                        />
                      )}
                      <span className="truncate">{fullName(m)}</span>
                    </div>
                    <div className="mt-1">
                      <StatusBadge status={m.today.status} />
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-display text-2xl tabular-nums">{m.today.totalPoints}</div>
                    <div className="text-xs text-text-2">{t('todayPoints')}</div>
                  </div>
                </div>

                <div className="mt-3">
                  <div className="mb-1 text-xs text-text-2">{t('last7')}</div>
                  <ol className="grid grid-cols-7 gap-1">
                    {m.last7.map((d) => (
                      <li key={d.date}>
                        <Link
                          href={`/team/${m.id}?date=${d.date}`}
                          className="flex min-h-11 flex-col items-center justify-center rounded-[8px] border border-line text-[11px] text-text-2 hover:bg-surface-2"
                          aria-label={`${formatDate(d.date, locale, { weekday: 'long', day: 'numeric' })}: ${tStatus(d.status === 'NOT_FILLED' ? 'NOT_FILLED' : 'FILLED')}`}
                        >
                          <span className="uppercase">{formatWeekday(d.date, locale)}</span>
                          <DayMark status={d.status} />
                        </Link>
                      </li>
                    ))}
                  </ol>
                </div>

                <Button variant="secondary" asChild className="mt-3 w-full">
                  <Link href={`/team/${m.id}`}>
                    <PenLine aria-hidden />
                    {t('fillFor')}
                  </Link>
                </Button>
                {!m.isCaptain && <ResetPasswordButton member={m} />}
                {!m.isCaptain && <RemoveMemberButton member={m} />}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
