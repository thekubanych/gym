'use client';

import { type AdminUserDto, type IssuedCredentials, type Role } from '@club/shared';
import { Button, Card, Dialog, DialogContent, Input, Select } from '@club/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Link2, Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useState } from 'react';
import { ConfirmDialog, CredentialsDialog, Field, FormError } from '@/components/admin/common';
import { EmptyState, ErrorState, ListSkeleton, PageTitle } from '@/components/states';
import { api, queryKeys } from '@/lib/api';
import { useErrorText } from '@/lib/errors';
import { fullName } from '@/lib/format';
import { useMe } from '@/lib/me';
import { homeFor } from '@/lib/nav';

type CreatableRole = 'MEMBER' | 'CAPTAIN' | 'COACH';

interface FormState {
  firstName: string;
  lastName: string;
  login: string;
  password: string;
  role: CreatableRole;
  teamId: string;
  coachId: string;
  teamName: string;
}

const EMPTY: FormState = {
  firstName: '',
  lastName: '',
  login: '',
  password: '',
  role: 'MEMBER',
  teamId: '',
  coachId: '',
  teamName: '',
};

/** Coach: own captains and members. Head coach: the whole club. The server enforces the scope. */
export default function ManagePage() {
  const t = useTranslations('manage');
  const tAdmin = useTranslations('admin');
  const tRoles = useTranslations('roles');
  const tCommon = useTranslations('common');
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const router = useRouter();
  const { user } = useMe();
  const isHead = user.role === 'HEAD_COACH';
  const allowed = user.role === 'COACH' || isHead;

  useEffect(() => {
    if (!allowed) router.replace(homeFor(user));
  }, [allowed, router, user]);

  const people = useQuery({
    queryKey: queryKeys.manageUsers,
    queryFn: api.manage.list,
    enabled: allowed,
  });
  const teams = useQuery({
    queryKey: queryKeys.planTeams,
    queryFn: api.plans.teams,
    enabled: allowed,
  });

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [issued, setIssued] = useState<{ name: string; credentials: IssuedCredentials } | null>(
    null,
  );
  const [resetFor, setResetFor] = useState<AdminUserDto | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [removing, setRemoving] = useState<AdminUserDto | null>(null);
  const [assignFor, setAssignFor] = useState<AdminUserDto | null>(null);
  const [assignTo, setAssignTo] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.manageUsers });
    void queryClient.invalidateQueries({ queryKey: queryKeys.planTeams });
  };

  const create = useMutation({
    mutationFn: (f: FormState) =>
      api.manage.create({
        firstName: f.firstName,
        lastName: f.lastName,
        login: f.login.trim() || undefined,
        password: f.password || undefined,
        role: f.role,
        teamId: f.role === 'MEMBER' ? f.teamId || undefined : undefined,
        coachId: f.role === 'CAPTAIN' && isHead ? f.coachId || undefined : undefined,
        teamName: f.role === 'CAPTAIN' ? f.teamName.trim() || undefined : undefined,
      }),
    onSuccess: (res) => {
      setOpen(false);
      setForm(EMPTY);
      setIssued({ name: fullName(res.user), credentials: res.credentials });
      refresh();
    },
  });
  const reset = useMutation({
    mutationFn: ({ u, password }: { u: AdminUserDto; password: string }) =>
      api.manage.resetPassword(u.id, password || undefined),
    onSuccess: (credentials, { u }) => {
      setResetFor(null);
      setResetPassword('');
      setIssued({ name: fullName(u), credentials });
    },
  });
  const assign = useMutation({
    mutationFn: ({ u, to }: { u: AdminUserDto; to: string }) =>
      api.manage.assign(u.id, u.role === 'MEMBER' ? { captainId: to } : { coachId: to }),
    onSuccess: () => {
      setAssignFor(null);
      setAssignTo('');
      refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (u: AdminUserDto) => api.manage.remove(u.id),
    onSuccess: () => {
      setRemoving(null);
      setActionError(null);
      refresh();
    },
    onError: (err) => {
      setRemoving(null);
      setActionError(errorText(err));
    },
  });

  if (!allowed) return null;

  const roles: CreatableRole[] = isHead ? ['COACH', 'CAPTAIN', 'MEMBER'] : ['CAPTAIN', 'MEMBER'];
  // The head coach may also take a captain under themselves.
  const coaches: Array<{
    id: string;
    firstName: string;
    lastName: string;
    team?: { id: string; name: string } | null;
  }> = [
    ...(isHead ? [{ id: user.id, firstName: user.firstName, lastName: user.lastName }] : []),
    ...(people.data ?? []).filter((p) => p.role === 'COACH'),
  ];
  const captains = (people.data ?? []).filter((p) => p.role === 'CAPTAIN');
  // team -> who leads it, to show the links of every person
  const teamInfo = new Map((teams.data ?? []).map((team) => [team.id, team]));
  const linkText = (u: AdminUserDto): string => {
    if (u.role === 'COACH') return '';
    const team = u.team ? teamInfo.get(u.team.id) : undefined;
    const coach = team?.coach ? fullName(team.coach) : t('noCoachShort');
    if (u.role === 'CAPTAIN') return `${t('coachLabel')}: ${coach}`;
    const captain = team?.captain ? fullName(team.captain) : t('noCaptain');
    return `${t('captainLabel')}: ${captain} · ${t('coachLabel')}: ${coach}`;
  };
  const canAssign = (u: AdminUserDto) => u.role === 'MEMBER' || (u.role === 'CAPTAIN' && isHead);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate(form);
  };

  return (
    <>
      <PageTitle
        aside={
          <Button
            onClick={() => {
              create.reset();
              setForm({ ...EMPTY, role: roles[roles.length - 1]! });
              setOpen(true);
            }}
          >
            <Plus aria-hidden />
            <span className="sr-only sm:not-sr-only">{t('create')}</span>
          </Button>
        }
      >
        {t('title')}
      </PageTitle>

      <FormError message={actionError} />

      {people.isPending ? (
        <ListSkeleton rows={5} rowClass="h-16" />
      ) : people.isError ? (
        <ErrorState error={people.error} onRetry={() => void people.refetch()} />
      ) : people.data.length === 0 ? (
        <EmptyState>{t('noPeople')}</EmptyState>
      ) : (
        <Card className="divide-y divide-line">
          {people.data.map((u) => (
            <div key={u.id} className="flex items-center justify-between gap-3 p-3">
              <div className="min-w-0">
                <div className="truncate font-medium">{fullName(u)}</div>
                <div className="truncate text-sm text-text-2">
                  {tRoles(u.role)}
                  {u.team ? ` · ${u.team.name}` : ''} · <span className="font-mono">{u.login}</span>
                </div>
                {linkText(u) && <div className="truncate text-xs text-text-2">{linkText(u)}</div>}
              </div>
              <div className="flex shrink-0 gap-1">
                {canAssign(u) && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`${t('assign')}: ${fullName(u)}`}
                    title={t('assign')}
                    onClick={() => {
                      assign.reset();
                      setAssignTo('');
                      setAssignFor(u);
                    }}
                  >
                    <Link2 aria-hidden />
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`${t('reset')}: ${fullName(u)}`}
                  title={t('reset')}
                  onClick={() => {
                    reset.reset();
                    setResetPassword('');
                    setResetFor(u);
                  }}
                >
                  <KeyRound aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`${t('delete')}: ${fullName(u)}`}
                  title={t('delete')}
                  onClick={() => {
                    setActionError(null);
                    setRemoving(u);
                  }}
                >
                  <Trash2 className="text-danger" aria-hidden />
                </Button>
              </div>
            </div>
          ))}
        </Card>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        {open && (
          <DialogContent title={t('createTitle')}>
            <form onSubmit={submit} className="flex flex-col gap-4">
              <Field label={tAdmin('lastName')}>
                {(id) => (
                  <Input
                    id={id}
                    required
                    maxLength={60}
                    value={form.lastName}
                    onChange={(e) => set('lastName', e.target.value)}
                  />
                )}
              </Field>
              <Field label={tAdmin('firstName')}>
                {(id) => (
                  <Input
                    id={id}
                    required
                    maxLength={60}
                    value={form.firstName}
                    onChange={(e) => set('firstName', e.target.value)}
                  />
                )}
              </Field>
              <Field label={t('role')}>
                {(id) => (
                  <Select
                    id={id}
                    value={form.role}
                    onChange={(e) => set('role', e.target.value as Role as CreatableRole)}
                  >
                    {roles.map((r) => (
                      <option key={r} value={r}>
                        {tRoles(r)}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              {form.role === 'MEMBER' && (
                <Field label={t('team')}>
                  {(id) => (
                    <Select
                      id={id}
                      required
                      value={form.teamId}
                      onChange={(e) => set('teamId', e.target.value)}
                    >
                      <option value="">{t('pickTeam')}</option>
                      {(teams.data ?? []).map((team) => (
                        <option key={team.id} value={team.id}>
                          {team.captain ? `${fullName(team.captain)} · ` : ''}
                          {team.name}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
              )}
              {form.role === 'CAPTAIN' && isHead && (
                <Field label={t('coach')}>
                  {(id) => (
                    <Select
                      id={id}
                      required
                      value={form.coachId}
                      onChange={(e) => set('coachId', e.target.value)}
                    >
                      <option value="">{t('pickCoach')}</option>
                      {coaches.map((c) => (
                        <option key={c.id} value={c.id}>
                          {fullName(c)}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
              )}
              {form.role === 'CAPTAIN' && (
                <Field label={t('teamName')} hint={t('teamNameHint')}>
                  {(id) => (
                    <Input
                      id={id}
                      maxLength={60}
                      value={form.teamName}
                      onChange={(e) => set('teamName', e.target.value)}
                    />
                  )}
                </Field>
              )}
              <Field label={tAdmin('login')} hint={tAdmin('loginHint')}>
                {(id) => (
                  <Input
                    id={id}
                    maxLength={40}
                    pattern="[A-Za-z0-9._\-]{3,40}"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={form.login}
                    onChange={(e) => set('login', e.target.value)}
                  />
                )}
              </Field>
              <Field label={tAdmin('password')} hint={tAdmin('passwordHint')}>
                {(id) => (
                  <Input
                    id={id}
                    minLength={8}
                    maxLength={128}
                    autoComplete="off"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={form.password}
                    onChange={(e) => set('password', e.target.value)}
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

      <Dialog open={resetFor !== null} onOpenChange={(o) => !o && setResetFor(null)}>
        {resetFor && (
          <DialogContent
            title={t('reset')}
            description={tAdmin('resetConfirm', { name: fullName(resetFor) })}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                reset.mutate({ u: resetFor, password: resetPassword });
              }}
              className="flex flex-col gap-4"
            >
              <Field label={tAdmin('password')} hint={tAdmin('resetHint')}>
                {(id) => (
                  <Input
                    id={id}
                    minLength={8}
                    maxLength={128}
                    autoComplete="off"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={resetPassword}
                    onChange={(e) => setResetPassword(e.target.value)}
                  />
                )}
              </Field>
              <FormError message={reset.isError ? errorText(reset.error) : null} />
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setResetFor(null)}>
                  {tCommon('cancel')}
                </Button>
                <Button type="submit" disabled={reset.isPending}>
                  {t('reset')}
                </Button>
              </div>
            </form>
          </DialogContent>
        )}
      </Dialog>

      <Dialog open={assignFor !== null} onOpenChange={(o) => !o && setAssignFor(null)}>
        {assignFor && (
          <DialogContent
            title={assignFor.role === 'MEMBER' ? t('assignMember') : t('assignCaptain')}
            description={fullName(assignFor)}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                assign.mutate({ u: assignFor, to: assignTo });
              }}
              className="flex flex-col gap-4"
            >
              <Field label={assignFor.role === 'MEMBER' ? t('captainLabel') : t('coachLabel')}>
                {(id) => (
                  <Select
                    id={id}
                    required
                    value={assignTo}
                    onChange={(e) => setAssignTo(e.target.value)}
                  >
                    <option value="">
                      {assignFor.role === 'MEMBER' ? t('pickCaptain') : t('pickCoach')}
                    </option>
                    {(assignFor.role === 'MEMBER'
                      ? captains
                      : coaches.filter((c) => c.id !== user.id)
                    ).map((p) => (
                      <option key={p.id} value={p.id}>
                        {fullName(p)}
                        {p.team ? ` · ${p.team.name}` : ''}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <FormError message={assign.isError ? errorText(assign.error) : null} />
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setAssignFor(null)}>
                  {tCommon('cancel')}
                </Button>
                <Button type="submit" disabled={assign.isPending || !assignTo}>
                  {t('save')}
                </Button>
              </div>
            </form>
          </DialogContent>
        )}
      </Dialog>

      <ConfirmDialog
        open={removing !== null}
        title={t('deleteTitle')}
        text={removing ? t('deleteText', { name: fullName(removing) }) : ''}
        confirmLabel={t('delete')}
        danger
        pending={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing)}
        onCancel={() => setRemoving(null)}
      />
      <CredentialsDialog
        credentials={issued?.credentials ?? null}
        name={issued?.name ?? ''}
        onClose={() => setIssued(null)}
      />
    </>
  );
}
