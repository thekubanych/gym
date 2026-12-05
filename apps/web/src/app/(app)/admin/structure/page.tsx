'use client';

import { type StructurePersonDto, type StructureTeamDto } from '@club/shared';
import { Button, Card, Dialog, DialogContent, Input, Select } from '@club/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardList, Crown, Pencil, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { ConfirmDialog, Field, FormError } from '@/components/admin/common';
import { EmptyState, ErrorState, ListSkeleton, PageTitle } from '@/components/states';
import { api, queryKeys } from '@/lib/api';
import { ApiRequestError } from '@/lib/api/client';
import { useErrorText } from '@/lib/errors';
import { fullName } from '@/lib/format';

interface Option {
  value: string;
  label: string;
}

function MoveSelect({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <Select
      aria-label={label}
      title={label}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      className="min-h-9 w-auto max-w-44 text-sm"
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </Select>
  );
}

function PersonRow({
  person,
  badge,
  teamId,
  teamOptions,
  onMove,
  pending,
}: {
  person: StructurePersonDto;
  badge?: boolean;
  teamId: string;
  teamOptions: Option[];
  onMove: (person: StructurePersonDto, teamId: string) => void;
  pending: boolean;
}) {
  const t = useTranslations('admin');
  const tRoles = useTranslations('roles');
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-1.5">
      <span className="flex items-center gap-2 text-[15px]">
        {badge && (
          <Crown className="size-4 text-accent" aria-label={tRoles('CAPTAIN')} role="img" />
        )}
        {fullName(person)}
        <span className="font-mono text-xs text-text-2">{person.login}</span>
      </span>
      <MoveSelect
        label={`${t('moveMember')}: ${fullName(person)}`}
        value={teamId}
        options={teamOptions}
        disabled={pending}
        onChange={(value) => onMove(person, value)}
      />
    </li>
  );
}

export default function AdminStructurePage() {
  const t = useTranslations('admin');
  const tCommon = useTranslations('common');
  const tPlan = useTranslations('plan');
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const structure = useQuery({ queryKey: queryKeys.structure, queryFn: api.admin.structure });

  const [teamDialog, setTeamDialog] = useState<
    { kind: 'create' } | { kind: 'rename'; team: StructureTeamDto } | null
  >(null);
  const [teamName, setTeamName] = useState('');
  const [teamCoach, setTeamCoach] = useState('');
  const [removing, setRemoving] = useState<StructureTeamDto | null>(null);
  const [removingWithPlans, setRemovingWithPlans] = useState<StructureTeamDto | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['admin'] });
  const onError = (err: unknown) => setActionError(errorText(err));

  const moveMember = useMutation({
    mutationFn: ({ person, teamId }: { person: StructurePersonDto; teamId: string }) =>
      api.admin.users.update(person.id, { teamId: teamId || null }),
    onSuccess: () => {
      setActionError(null);
      refresh();
    },
    onError,
  });
  const moveTeam = useMutation({
    mutationFn: ({ teamId, coachId }: { teamId: string; coachId: string }) =>
      api.admin.teams.update(teamId, { coachId: coachId || null }),
    onSuccess: () => {
      setActionError(null);
      refresh();
    },
    onError,
  });
  const saveTeam = useMutation({
    mutationFn: () =>
      teamDialog?.kind === 'rename'
        ? api.admin.teams.update(teamDialog.team.id, { name: teamName })
        : api.admin.teams.create({ name: teamName, coachId: teamCoach || null }),
    onSuccess: () => {
      setTeamDialog(null);
      refresh();
    },
  });
  const removeTeam = useMutation({
    mutationFn: ({ team, deletePlans }: { team: StructureTeamDto; deletePlans: boolean }) =>
      api.admin.teams.remove(team.id, deletePlans),
    onSuccess: () => {
      setRemoving(null);
      setRemovingWithPlans(null);
      refresh();
    },
    onError: (err, { team }) => {
      setRemoving(null);
      setRemovingWithPlans(null);
      // Filled plans: ask once more, explicitly, before deleting them with the team.
      if (err instanceof ApiRequestError && err.code === 'TEAM_HAS_PLANS') {
        setRemovingWithPlans(team);
        return;
      }
      onError(err);
    },
  });

  if (structure.isPending) return <ListSkeleton rows={4} rowClass="h-32" />;
  if (structure.isError) {
    return <ErrorState error={structure.error} onRetry={() => void structure.refetch()} />;
  }

  const data = structure.data;
  const allTeams = [...data.coaches.flatMap((c) => c.teams), ...data.unassignedTeams];
  const teamOptions: Option[] = [
    { value: '', label: t('noTeam') },
    ...allTeams.map((team) => ({ value: team.id, label: team.name })),
  ];
  const coachOptions: Option[] = [
    { value: '', label: t('noCoach') },
    ...data.coaches.map((c) => ({ value: c.id, label: fullName(c) })),
  ];
  const pending = moveMember.isPending || moveTeam.isPending;

  const renderTeam = (team: StructureTeamDto, coachId: string) => (
    <Card key={team.id} className="p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <h3 className="font-display text-lg uppercase tracking-wide">{team.name}</h3>
          <span className="text-sm tabular-nums text-text-2">
            {t('membersCount', { count: team.members.length })}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <MoveSelect
            label={`${t('moveTeam')}: ${team.name}`}
            value={coachId}
            options={coachOptions}
            disabled={pending}
            onChange={(value) => moveTeam.mutate({ teamId: team.id, coachId: value })}
          />
          <Button variant="ghost" size="icon" asChild title={tPlan('title')}>
            <Link href={`/plan?team=${team.id}`} aria-label={`${tPlan('title')}: ${team.name}`}>
              <ClipboardList aria-hidden />
            </Link>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            title={t('renameTeam')}
            aria-label={`${t('renameTeam')}: ${team.name}`}
            onClick={() => {
              setTeamName(team.name);
              setTeamDialog({ kind: 'rename', team });
            }}
          >
            <Pencil aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            title={t('deleteTeam')}
            aria-label={`${t('deleteTeam')}: ${team.name}`}
            onClick={() => setRemoving(team)}
          >
            <Trash2 className="text-danger" aria-hidden />
          </Button>
        </div>
      </div>
      <ul className="mt-2 divide-y divide-line">
        {team.captain && (
          <PersonRow
            person={team.captain}
            badge
            teamId={team.id}
            teamOptions={teamOptions}
            pending={pending}
            onMove={(person, teamId) => moveMember.mutate({ person, teamId })}
          />
        )}
        {team.members.map((m) => (
          <PersonRow
            key={m.id}
            person={m}
            teamId={team.id}
            teamOptions={teamOptions}
            pending={pending}
            onMove={(person, teamId) => moveMember.mutate({ person, teamId })}
          />
        ))}
      </ul>
    </Card>
  );

  const submitTeam = (e: FormEvent) => {
    e.preventDefault();
    saveTeam.mutate();
  };

  return (
    <>
      <PageTitle
        aside={
          <Button
            onClick={() => {
              setTeamName('');
              setTeamCoach('');
              setTeamDialog({ kind: 'create' });
            }}
          >
            <Plus aria-hidden />
            <span className="sr-only sm:not-sr-only">{t('createTeam')}</span>
          </Button>
        }
      >
        {t('structureTitle')}
      </PageTitle>

      <FormError message={actionError} />

      <section className="mb-6">
        <h2 className="mb-2 text-sm uppercase tracking-wide text-text-2">{t('headCoach')}</h2>
        <Card className="p-3 text-[15px]">
          {data.headCoach ? fullName(data.headCoach) : t('noHeadCoach')}
        </Card>
      </section>

      {data.coaches.map((coach) => (
        <section key={coach.id} className="mb-6 border-l-2 border-line pl-3 lg:pl-5">
          <h2 className="mb-2 font-medium">
            {fullName(coach)} <span className="font-mono text-xs text-text-2">{coach.login}</span>
          </h2>
          <div className="grid gap-3 lg:grid-cols-2">
            {coach.teams.length === 0 ? (
              <EmptyState />
            ) : (
              coach.teams.map((team) => renderTeam(team, coach.id))
            )}
          </div>
        </section>
      ))}

      {data.unassignedTeams.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-2 text-sm uppercase tracking-wide text-text-2">
            {t('unassignedTeams')}
          </h2>
          <div className="grid gap-3 lg:grid-cols-2">
            {data.unassignedTeams.map((team) => renderTeam(team, ''))}
          </div>
        </section>
      )}

      {data.unassignedPeople.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-2 text-sm uppercase tracking-wide text-text-2">
            {t('unassignedPeople')}
          </h2>
          <Card className="p-3">
            <ul className="divide-y divide-line">
              {data.unassignedPeople.map((p) => (
                <PersonRow
                  key={p.id}
                  person={p}
                  teamId=""
                  teamOptions={teamOptions}
                  pending={pending}
                  onMove={(person, teamId) => moveMember.mutate({ person, teamId })}
                />
              ))}
            </ul>
          </Card>
        </section>
      )}

      <Dialog open={teamDialog !== null} onOpenChange={(open) => !open && setTeamDialog(null)}>
        {teamDialog && (
          <DialogContent title={teamDialog.kind === 'create' ? t('createTeam') : t('renameTeam')}>
            <form onSubmit={submitTeam} className="flex flex-col gap-4">
              <Field label={t('teamName')}>
                {(id) => (
                  <Input
                    id={id}
                    required
                    maxLength={60}
                    value={teamName}
                    onChange={(e) => setTeamName(e.target.value)}
                  />
                )}
              </Field>
              {teamDialog.kind === 'create' && (
                <Field label={t('filterCoach')}>
                  {(id) => (
                    <Select
                      id={id}
                      value={teamCoach}
                      onChange={(e) => setTeamCoach(e.target.value)}
                    >
                      {coachOptions.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
              )}
              <FormError message={saveTeam.isError ? errorText(saveTeam.error) : null} />
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setTeamDialog(null)}>
                  {tCommon('cancel')}
                </Button>
                <Button type="submit" disabled={saveTeam.isPending || !teamName.trim()}>
                  {tCommon('save')}
                </Button>
              </div>
            </form>
          </DialogContent>
        )}
      </Dialog>

      <ConfirmDialog
        open={removing !== null}
        title={t('deleteTeam')}
        text={removing?.name ?? ''}
        confirmLabel={t('deleteTeam')}
        danger
        pending={removeTeam.isPending}
        onConfirm={() => removing && removeTeam.mutate({ team: removing, deletePlans: false })}
        onCancel={() => setRemoving(null)}
      />
      <ConfirmDialog
        open={removingWithPlans !== null}
        title={t('deleteTeamWithPlans')}
        text={
          removingWithPlans ? t('deleteTeamWithPlansText', { name: removingWithPlans.name }) : ''
        }
        confirmLabel={t('deleteTeamWithPlansConfirm')}
        danger
        pending={removeTeam.isPending}
        onConfirm={() =>
          removingWithPlans && removeTeam.mutate({ team: removingWithPlans, deletePlans: true })
        }
        onCancel={() => setRemovingWithPlans(null)}
      />
    </>
  );
}
