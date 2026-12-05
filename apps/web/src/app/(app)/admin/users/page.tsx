'use client';

import {
  type AdminTeamDto,
  type AdminUserDto,
  type IssuedCredentials,
  type Role,
  ROLES,
  tracksDailyByDefault,
} from '@club/shared';
import { Button, Card, cn, Dialog, DialogContent, Input, Select } from '@club/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Pencil, Plus, Power, Search, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type FormEvent, useDeferredValue, useState } from 'react';
import {
  CheckboxField,
  ConfirmDialog,
  CredentialsDialog,
  Field,
  FormError,
} from '@/components/admin/common';
import { EmptyState, ErrorState, ListSkeleton, PageTitle } from '@/components/states';
import { api, queryKeys } from '@/lib/api';
import { useErrorText } from '@/lib/errors';
import { fullName } from '@/lib/format';
import { useMe } from '@/lib/me';

const TEAM_ROLES: Role[] = ['MEMBER', 'CAPTAIN'];

interface FormState {
  firstName: string;
  lastName: string;
  login: string;
  password: string;
  role: Role;
  teamId: string;
  coachId: string;
  tracksDaily: boolean;
  isActive: boolean;
}

function UserForm({
  initial,
  teams,
  coaches,
  editing,
  pending,
  error,
  onSubmit,
  onCancel,
}: {
  initial: FormState;
  teams: AdminTeamDto[];
  coaches: AdminUserDto[];
  editing: boolean;
  pending: boolean;
  error: string | null;
  onSubmit: (value: FormState) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('admin');
  const tRoles = useTranslations('roles');
  const tCommon = useTranslations('common');
  const [form, setForm] = useState(initial);
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit(form);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label={t('lastName')}>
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
      <Field label={t('firstName')}>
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
      {!editing && (
        <Field label={t('login')} hint={t('loginHint')}>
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
      )}
      {!editing && (
        <Field label={t('password')} hint={t('passwordHint')}>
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
              value={form.password}
              onChange={(e) => set('password', e.target.value)}
            />
          )}
        </Field>
      )}
      <Field label={t('role')}>
        {(id) => (
          <Select
            id={id}
            value={form.role}
            onChange={(e) => {
              const role = e.target.value as Role;
              setForm((f) => ({
                ...f,
                role,
                tracksDaily: editing ? f.tracksDaily : tracksDailyByDefault(role),
                teamId: TEAM_ROLES.includes(role) ? f.teamId : '',
                coachId: role === 'CAPTAIN' ? f.coachId : '',
              }));
            }}
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {tRoles(r)}
              </option>
            ))}
          </Select>
        )}
      </Field>
      {!editing && form.role === 'CAPTAIN' && (
        <Field label={t('coach')}>
          {(id) => (
            <Select id={id} value={form.coachId} onChange={(e) => set('coachId', e.target.value)}>
              <option value="">{t('noCoach')}</option>
              {coaches.map((c) => (
                <option key={c.id} value={c.id}>
                  {fullName(c)}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      {TEAM_ROLES.includes(form.role) && (editing || form.role !== 'CAPTAIN') && (
        <Field label={t('team')}>
          {(id) => (
            <Select id={id} value={form.teamId} onChange={(e) => set('teamId', e.target.value)}>
              <option value="">{t('noTeam')}</option>
              {teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name} · {t('membersCount', { count: team.memberCount })}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      {!tracksDailyByDefault(form.role) && (
        <CheckboxField
          label={t('tracksDaily')}
          checked={form.tracksDaily}
          onChange={(v) => set('tracksDaily', v)}
        />
      )}
      <FormError message={error} />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel}>
          {tCommon('cancel')}
        </Button>
        <Button type="submit" disabled={pending}>
          {tCommon('save')}
        </Button>
      </div>
    </form>
  );
}

export default function AdminUsersPage() {
  const t = useTranslations('admin');
  const tRoles = useTranslations('roles');
  const tCommon = useTranslations('common');
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const { user: me } = useMe();

  const [q, setQ] = useState('');
  const [role, setRole] = useState<Role | ''>('');
  const [inactive, setInactive] = useState(false);
  const [resetPassword, setResetPassword] = useState('');
  const query = useDeferredValue(q);

  const [dialog, setDialog] = useState<
    | { kind: 'create' }
    | { kind: 'edit'; user: AdminUserDto }
    | { kind: 'reset'; user: AdminUserDto }
    | { kind: 'deactivate'; user: AdminUserDto }
    | { kind: 'purge'; user: AdminUserDto }
    | null
  >(null);
  const [issued, setIssued] = useState<{ name: string; credentials: IssuedCredentials } | null>(
    null,
  );

  const users = useQuery({
    queryKey: queryKeys.adminUsers(query, role, inactive),
    queryFn: () =>
      api.admin.users.list({ q: query, role: role || undefined, includeInactive: inactive }),
  });
  const teams = useQuery({ queryKey: queryKeys.adminTeams, queryFn: api.admin.teams.list });
  const coaches = useQuery({
    queryKey: ['admin', 'coaches'],
    queryFn: () => api.admin.users.list({ q: '', role: 'COACH', includeInactive: false }),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin'] });
  };

  const create = useMutation({
    mutationFn: async (f: FormState) => {
      const res = await api.admin.users.create({
        firstName: f.firstName,
        lastName: f.lastName,
        login: f.login.trim() || undefined,
        password: f.password || undefined,
        role: f.role,
        teamId: f.role === 'CAPTAIN' ? null : f.teamId || null,
        tracksDaily: f.tracksDaily,
      });
      // The team of a new captain is opened by the server; put it under the chosen coach.
      if (f.role === 'CAPTAIN' && f.coachId && res.user.team?.id) {
        await api.admin.teams.update(res.user.team.id, { coachId: f.coachId });
      }
      return res;
    },
    onSuccess: (res) => {
      setDialog(null);
      setIssued({ name: fullName(res.user), credentials: res.credentials });
      invalidate();
    },
  });
  const update = useMutation({
    mutationFn: ({ id, f }: { id: string; f: FormState }) =>
      api.admin.users.update(id, {
        firstName: f.firstName,
        lastName: f.lastName,
        role: f.role,
        teamId: TEAM_ROLES.includes(f.role) ? f.teamId || null : null,
        tracksDaily: f.tracksDaily,
      }),
    onSuccess: () => {
      setDialog(null);
      invalidate();
    },
  });
  const reset = useMutation({
    mutationFn: ({ user, password }: { user: AdminUserDto; password: string }) =>
      api.admin.users.resetPassword(user.id, password || undefined),
    onSuccess: (credentials, { user }) => {
      setDialog(null);
      setResetPassword('');
      setIssued({ name: fullName(user), credentials });
    },
  });
  const toggleActive = useMutation({
    mutationFn: (u: AdminUserDto) =>
      u.isActive
        ? api.admin.users.deactivate(u.id)
        : api.admin.users.update(u.id, { isActive: true }),
    onSuccess: () => {
      setDialog(null);
      invalidate();
    },
  });

  const [purgeError, setPurgeError] = useState<string | null>(null);
  const purge = useMutation({
    mutationFn: (u: AdminUserDto) => api.admin.users.removePermanently(u.id),
    onSuccess: () => {
      setPurgeError(null);
      setDialog(null);
      invalidate();
    },
    onError: (err) => {
      setDialog(null);
      setPurgeError(errorText(err));
    },
  });

  const formError = (m: { error: unknown; isError: boolean }) =>
    m.isError ? errorText(m.error) : null;

  return (
    <>
      <PageTitle
        aside={
          <Button onClick={() => setDialog({ kind: 'create' })}>
            <Plus aria-hidden />
            <span className="sr-only sm:not-sr-only">{t('createUser')}</span>
          </Button>
        }
      >
        {t('usersTitle')}
      </PageTitle>

      <FormError message={purgeError} />
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_200px_auto] sm:items-center">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-text-2"
            aria-hidden
          />
          <Input
            type="search"
            aria-label={tCommon('search')}
            placeholder={t('searchPlaceholder')}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="pl-10"
          />
        </div>
        <Select
          aria-label={t('role')}
          value={role}
          onChange={(e) => setRole(e.target.value as Role | '')}
        >
          <option value="">{tCommon('all')}</option>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {tRoles(r)}
            </option>
          ))}
        </Select>
        <CheckboxField label={t('showInactive')} checked={inactive} onChange={setInactive} />
      </div>

      {users.isPending ? (
        <ListSkeleton rows={6} rowClass="h-14" />
      ) : users.isError ? (
        <ErrorState error={users.error} onRetry={() => void users.refetch()} />
      ) : users.data.length === 0 ? (
        <EmptyState>{t('noUsers')}</EmptyState>
      ) : (
        <Card className="divide-y divide-line">
          {users.data.map((u) => (
            <div
              key={u.id}
              className={cn(
                'grid gap-1 p-3 sm:grid-cols-[1.5fr_1fr_1fr_1fr_auto] sm:items-center sm:gap-2',
                !u.isActive && 'opacity-60',
              )}
            >
              <div>
                <div className="font-medium">{fullName(u)}</div>
                <div className="font-mono text-sm text-text-2">{u.login}</div>
              </div>
              <div className="flex flex-wrap gap-x-2 text-sm sm:contents">
                <div>{tRoles(u.role)}</div>
                <div className="text-text-2">{u.team?.name ?? t('noTeam')}</div>
                <div className="text-text-2">
                  {u.isActive ? (u.tracksDaily ? t('tracksDaily') : t('active')) : t('inactive')}
                </div>
              </div>
              <div className="-ml-2 flex gap-1 sm:ml-0 sm:justify-end">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`${t('editUser')}: ${fullName(u)}`}
                  title={t('editUser')}
                  onClick={() => setDialog({ kind: 'edit', user: u })}
                  disabled={!u.isActive}
                >
                  <Pencil aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`${t('resetPassword')}: ${fullName(u)}`}
                  title={t('resetPassword')}
                  onClick={() => {
                    reset.reset();
                    setResetPassword('');
                    setDialog({ kind: 'reset', user: u });
                  }}
                  disabled={!u.isActive}
                >
                  <KeyRound aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`${u.isActive ? t('deactivate') : t('activate')}: ${fullName(u)}`}
                  title={u.isActive ? t('deactivate') : t('activate')}
                  disabled={u.id === me.id}
                  onClick={() =>
                    u.isActive ? setDialog({ kind: 'deactivate', user: u }) : toggleActive.mutate(u)
                  }
                >
                  <Power className={u.isActive ? 'text-danger' : 'text-accent'} aria-hidden />
                </Button>
                {!u.isActive && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`${t('deletePermanently')}: ${fullName(u)}`}
                    title={t('deletePermanently')}
                    onClick={() => {
                      setPurgeError(null);
                      setDialog({ kind: 'purge', user: u });
                    }}
                  >
                    <Trash2 className="text-danger" aria-hidden />
                  </Button>
                )}
              </div>
            </div>
          ))}
        </Card>
      )}

      <Dialog
        open={dialog?.kind === 'create' || dialog?.kind === 'edit'}
        onOpenChange={(open) => {
          if (!open) {
            setDialog(null);
            create.reset();
            update.reset();
          }
        }}
      >
        {(dialog?.kind === 'create' || dialog?.kind === 'edit') && (
          <DialogContent title={dialog.kind === 'create' ? t('createUser') : t('editUser')}>
            <UserForm
              key={dialog.kind === 'edit' ? dialog.user.id : 'new'}
              editing={dialog.kind === 'edit'}
              teams={teams.data ?? []}
              coaches={coaches.data ?? []}
              initial={
                dialog.kind === 'edit'
                  ? {
                      firstName: dialog.user.firstName,
                      lastName: dialog.user.lastName,
                      login: dialog.user.login,
                      password: '',
                      role: dialog.user.role,
                      teamId: dialog.user.team?.id ?? '',
                      coachId: '',
                      tracksDaily: dialog.user.tracksDaily,
                      isActive: dialog.user.isActive,
                    }
                  : {
                      firstName: '',
                      lastName: '',
                      login: '',
                      password: '',
                      role: 'MEMBER',
                      teamId: '',
                      coachId: '',
                      tracksDaily: true,
                      isActive: true,
                    }
              }
              pending={create.isPending || update.isPending}
              error={dialog.kind === 'create' ? formError(create) : formError(update)}
              onCancel={() => setDialog(null)}
              onSubmit={(f) =>
                dialog.kind === 'create'
                  ? create.mutate(f)
                  : update.mutate({ id: dialog.user.id, f })
              }
            />
          </DialogContent>
        )}
      </Dialog>

      <Dialog open={dialog?.kind === 'reset'} onOpenChange={(open) => !open && setDialog(null)}>
        {dialog?.kind === 'reset' && (
          <DialogContent
            title={t('resetPassword')}
            description={t('resetConfirm', { name: fullName(dialog.user) })}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                reset.mutate({ user: dialog.user, password: resetPassword });
              }}
              className="flex flex-col gap-4"
            >
              <Field label={t('password')} hint={t('resetHint')}>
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
                    value={resetPassword}
                    onChange={(e) => setResetPassword(e.target.value)}
                  />
                )}
              </Field>
              <FormError message={reset.isError ? errorText(reset.error) : null} />
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setDialog(null)}>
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
      <ConfirmDialog
        open={dialog?.kind === 'deactivate'}
        title={t('deactivate')}
        text={
          dialog?.kind === 'deactivate'
            ? t('deactivateConfirm', { name: fullName(dialog.user) })
            : ''
        }
        confirmLabel={t('deactivate')}
        danger
        pending={toggleActive.isPending}
        onConfirm={() => dialog?.kind === 'deactivate' && toggleActive.mutate(dialog.user)}
        onCancel={() => setDialog(null)}
      />
      <ConfirmDialog
        open={dialog?.kind === 'purge'}
        title={t('deletePermanently')}
        text={
          dialog?.kind === 'purge'
            ? t('deletePermanentlyConfirm', { name: fullName(dialog.user) })
            : ''
        }
        confirmLabel={t('deletePermanently')}
        danger
        pending={purge.isPending}
        onConfirm={() => dialog?.kind === 'purge' && purge.mutate(dialog.user)}
        onCancel={() => setDialog(null)}
      />
      <CredentialsDialog
        credentials={issued?.credentials ?? null}
        name={issued?.name ?? ''}
        onClose={() => setIssued(null)}
      />
    </>
  );
}
