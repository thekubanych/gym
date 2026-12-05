'use client';

import {
  type CleanlinessCategoryDto,
  CLEANLINESS_SCALE_MAX,
  type ClubSettings,
  type ExerciseDto,
  type PlanBlock,
  PLAN_BLOCKS,
  type PlanItemDto,
} from '@club/shared';
import { Button, Card, cn, Input, Select } from '@club/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Check, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type FormEvent, type ReactNode, useState } from 'react';
import { Field, FormError } from '@/components/admin/common';
import { ErrorState, ListSkeleton, PageTitle } from '@/components/states';
import { api, queryKeys } from '@/lib/api';
import { useErrorText } from '@/lib/errors';

const cellInput = 'min-h-9 px-2 text-sm';

function toInt(value: string): number {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? n : 0;
}

function Section({
  title,
  children,
  aside,
}: {
  title: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <section className="mb-8">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-display text-xl uppercase tracking-wide">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

// ---------- Settings ----------

function SettingsForm({ initial }: { initial: ClubSettings }) {
  const t = useTranslations('admin');
  const tCommon = useTranslations('common');
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const [form, setForm] = useState(initial);
  const save = useMutation({
    mutationFn: () => api.admin.settings.update(form),
    onSuccess: (saved) => {
      setForm(saved);
      queryClient.setQueryData(queryKeys.settings, saved);
      void queryClient.invalidateQueries({ queryKey: queryKeys.me });
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };
  return (
    <Card className="p-4">
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label={t('clubName')}>
          {(id) => (
            <Input
              id={id}
              required
              maxLength={40}
              value={form.clubName}
              onChange={(e) => setForm({ ...form, clubName: e.target.value })}
            />
          )}
        </Field>
        <Field label={t('timeZone')}>
          {(id) => (
            <Input
              id={id}
              required
              value={form.timeZone}
              onChange={(e) => setForm({ ...form, timeZone: e.target.value })}
            />
          )}
        </Field>
        <Field label={t('reminderFirst')}>
          {(id) => (
            <Input
              id={id}
              type="time"
              required
              value={form.reminderFirstTime}
              onChange={(e) => setForm({ ...form, reminderFirstTime: e.target.value })}
            />
          )}
        </Field>
        <Field label={t('reminderSecond')}>
          {(id) => (
            <Input
              id={id}
              type="time"
              required
              value={form.reminderSecondTime}
              onChange={(e) => setForm({ ...form, reminderSecondTime: e.target.value })}
            />
          )}
        </Field>
        <Field label={t('editDepth')} hint={t('editDepthHint')}>
          {(id) => (
            <Input
              id={id}
              type="number"
              inputMode="numeric"
              min={0}
              max={52}
              required
              value={form.editDepthWeeks}
              onChange={(e) => setForm({ ...form, editDepthWeeks: toInt(e.target.value) })}
            />
          )}
        </Field>
        <Field label={t('ratingWeight')} hint={t('ratingWeightHint')}>
          {(id) => (
            <Input
              id={id}
              type="number"
              inputMode="numeric"
              min={0}
              max={100}
              required
              value={form.ratingTeamWeight}
              onChange={(e) =>
                setForm({ ...form, ratingTeamWeight: Math.min(100, toInt(e.target.value)) })
              }
            />
          )}
        </Field>
        <div className="flex items-end justify-end gap-3 sm:col-span-2">
          {save.isSuccess && !save.isPending && (
            <span role="status" className="flex items-center gap-1 text-sm text-accent">
              <Check className="size-4" aria-hidden />
              {t('saved')}
            </span>
          )}
          <FormError message={save.isError ? errorText(save.error) : null} />
          <Button type="submit" disabled={save.isPending}>
            {tCommon('save')}
          </Button>
        </div>
      </form>
    </Card>
  );
}

// ---------- Exercises ----------

function ExerciseRow({
  exercise,
  onMove,
  first,
  last,
}: {
  exercise: ExerciseDto;
  onMove: (dir: -1 | 1) => void;
  first: boolean;
  last: boolean;
}) {
  const t = useTranslations('admin');
  const tCommon = useTranslations('common');
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<ExerciseDto>(exercise);
  const dirty = (
    ['code', 'label', 'minValue', 'pointsPerUnit', 'fullValue', 'isActive'] as const
  ).some((k) => draft[k] !== exercise[k]);

  const save = useMutation({
    mutationFn: () =>
      api.admin.exercises.update(exercise.id, {
        code: draft.code,
        label: draft.label,
        minValue: draft.minValue,
        pointsPerUnit: draft.pointsPerUnit,
        fullValue: draft.fullValue,
        isActive: draft.isActive,
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: queryKeys.adminExercises }),
  });

  return (
    <tr className={cn('border-t border-line align-middle', !draft.isActive && 'opacity-60')}>
      <td className="p-1.5">
        <div className="flex">
          <Button
            variant="ghost"
            size="sm"
            aria-label={`${t('moveUp')}: ${exercise.code}`}
            disabled={first}
            onClick={() => onMove(-1)}
          >
            <ArrowUp aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`${t('moveDown')}: ${exercise.code}`}
            disabled={last}
            onClick={() => onMove(1)}
          >
            <ArrowDown aria-hidden />
          </Button>
        </div>
      </td>
      <td className="p-1.5">
        <Input
          aria-label={t('code')}
          className={cn(cellInput, 'w-20')}
          maxLength={12}
          value={draft.code}
          onChange={(e) => setDraft({ ...draft, code: e.target.value })}
        />
      </td>
      <td className="p-1.5">
        <Input
          aria-label={t('label')}
          className={cn(cellInput, 'min-w-36')}
          maxLength={80}
          value={draft.label}
          onChange={(e) => setDraft({ ...draft, label: e.target.value })}
        />
      </td>
      <td className="p-1.5">
        <Input
          aria-label={t('minValue')}
          type="number"
          inputMode="numeric"
          min={0}
          max={9999}
          className={cn(cellInput, 'w-20')}
          value={draft.minValue}
          onChange={(e) => setDraft({ ...draft, minValue: toInt(e.target.value) })}
        />
      </td>
      <td className="p-1.5">
        <Input
          aria-label={t('pointsPerUnit')}
          type="number"
          inputMode="numeric"
          min={0}
          max={1000}
          className={cn(cellInput, 'w-20')}
          value={draft.pointsPerUnit}
          onChange={(e) => setDraft({ ...draft, pointsPerUnit: toInt(e.target.value) })}
        />
      </td>
      <td className="p-1.5">
        <Input
          aria-label={t('fullValue')}
          type="number"
          inputMode="numeric"
          min={0}
          max={9999}
          className={cn(cellInput, 'w-20')}
          value={draft.fullValue ?? ''}
          onChange={(e) =>
            setDraft({ ...draft, fullValue: e.target.value === '' ? null : toInt(e.target.value) })
          }
        />
      </td>
      <td className="p-1.5 text-center">
        <input
          type="checkbox"
          aria-label={`${t('isActive')}: ${exercise.code}`}
          checked={draft.isActive}
          onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })}
          className="size-5 accent-[var(--accent)]"
        />
      </td>
      <td className="p-1.5">
        {dirty && (
          <Button size="sm" disabled={save.isPending} onClick={() => save.mutate()}>
            {tCommon('save')}
          </Button>
        )}
        {save.isError && <p className="text-xs text-danger">{errorText(save.error)}</p>}
      </td>
    </tr>
  );
}

function NewExerciseForm({ onDone }: { onDone: () => void }) {
  const t = useTranslations('admin');
  const tCommon = useTranslations('common');
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    code: '',
    label: '',
    minValue: 0,
    pointsPerUnit: 1,
    fullValue: '',
  });
  const create = useMutation({
    mutationFn: () =>
      api.admin.exercises.create({
        code: form.code,
        label: form.label || form.code,
        minValue: form.minValue,
        pointsPerUnit: form.pointsPerUnit,
        fullValue: form.fullValue === '' ? null : toInt(form.fullValue),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.adminExercises });
      onDone();
    },
  });
  return (
    <Card className="mt-3 p-3">
      <form
        className="grid gap-3 sm:grid-cols-5 sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        <Field label={t('code')}>
          {(id) => (
            <Input
              id={id}
              required
              maxLength={12}
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
            />
          )}
        </Field>
        <Field label={t('label')}>
          {(id) => (
            <Input
              id={id}
              maxLength={80}
              value={form.label}
              onChange={(e) => setForm({ ...form, label: e.target.value })}
            />
          )}
        </Field>
        <Field label={t('minValue')}>
          {(id) => (
            <Input
              id={id}
              type="number"
              inputMode="numeric"
              min={0}
              max={9999}
              value={form.minValue}
              onChange={(e) => setForm({ ...form, minValue: toInt(e.target.value) })}
            />
          )}
        </Field>
        <Field label={t('pointsPerUnit')}>
          {(id) => (
            <Input
              id={id}
              type="number"
              inputMode="numeric"
              min={0}
              max={1000}
              value={form.pointsPerUnit}
              onChange={(e) => setForm({ ...form, pointsPerUnit: toInt(e.target.value) })}
            />
          )}
        </Field>
        <Field label={t('fullValue')}>
          {(id) => (
            <Input
              id={id}
              type="number"
              inputMode="numeric"
              min={0}
              max={9999}
              value={form.fullValue}
              onChange={(e) => setForm({ ...form, fullValue: e.target.value })}
            />
          )}
        </Field>
        <div className="flex items-center justify-end gap-2 sm:col-span-5">
          <FormError message={create.isError ? errorText(create.error) : null} />
          <Button variant="secondary" onClick={onDone}>
            {tCommon('cancel')}
          </Button>
          <Button type="submit" disabled={create.isPending}>
            {tCommon('save')}
          </Button>
        </div>
      </form>
    </Card>
  );
}

function ExercisesTable() {
  const t = useTranslations('admin');
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);
  const list = useQuery({ queryKey: queryKeys.adminExercises, queryFn: api.admin.exercises.list });
  const swap = useMutation({
    mutationFn: async ([a, b]: [ExerciseDto, ExerciseDto]) => {
      await api.admin.exercises.update(a.id, { sortOrder: b.sortOrder });
      await api.admin.exercises.update(b.id, { sortOrder: a.sortOrder });
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: queryKeys.adminExercises }),
  });

  return (
    <Section
      title={t('exercises')}
      aside={
        <Button variant="secondary" onClick={() => setAdding(true)} disabled={adding}>
          <Plus aria-hidden />
          <span className="sr-only sm:not-sr-only">{t('addExercise')}</span>
        </Button>
      }
    >
      {list.isPending ? (
        <ListSkeleton rows={6} rowClass="h-10" />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-text-2">
              <tr>
                <th className="p-2 font-normal">{t('sortOrder')}</th>
                <th className="p-2 font-normal">{t('code')}</th>
                <th className="p-2 font-normal">{t('label')}</th>
                <th className="p-2 font-normal">{t('minValue')}</th>
                <th className="p-2 font-normal">{t('pointsPerUnit')}</th>
                <th className="p-2 font-normal">{t('fullValue')}</th>
                <th className="p-2 font-normal">{t('isActive')}</th>
                <th className="p-2" />
              </tr>
            </thead>
            <tbody>
              {list.data.map((e, i) => (
                <ExerciseRow
                  key={JSON.stringify(e)}
                  exercise={e}
                  first={i === 0}
                  last={i === list.data.length - 1}
                  onMove={(dir) => {
                    const other = list.data[i + dir];
                    if (other) swap.mutate([e, other]);
                  }}
                />
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {adding && <NewExerciseForm onDone={() => setAdding(false)} />}
    </Section>
  );
}

// ---------- Plan items ----------

function PlanItemRow({
  item,
  onMove,
  first,
  last,
}: {
  item: PlanItemDto;
  onMove: (dir: -1 | 1) => void;
  first: boolean;
  last: boolean;
}) {
  const t = useTranslations('admin');
  const tCommon = useTranslations('common');
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(item);
  const dirty =
    draft.code !== item.code ||
    draft.label !== item.label ||
    draft.block !== item.block ||
    draft.isActive !== item.isActive;
  const save = useMutation({
    mutationFn: () =>
      api.admin.planItems.update(item.id, {
        code: draft.code,
        label: draft.label,
        block: draft.block,
        isActive: draft.isActive,
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: queryKeys.adminPlanItems }),
  });
  return (
    <tr className={cn('border-t border-line', !draft.isActive && 'opacity-60')}>
      <td className="p-1.5">
        <div className="flex">
          <Button
            variant="ghost"
            size="sm"
            aria-label={`${t('moveUp')}: ${item.code}`}
            disabled={first}
            onClick={() => onMove(-1)}
          >
            <ArrowUp aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`${t('moveDown')}: ${item.code}`}
            disabled={last}
            onClick={() => onMove(1)}
          >
            <ArrowDown aria-hidden />
          </Button>
        </div>
      </td>
      <td className="p-1.5">
        <Input
          aria-label={t('code')}
          className={cn(cellInput, 'w-20')}
          maxLength={12}
          value={draft.code}
          onChange={(e) => setDraft({ ...draft, code: e.target.value })}
        />
      </td>
      <td className="p-1.5">
        <Input
          aria-label={t('label')}
          className={cn(cellInput, 'min-w-36')}
          maxLength={80}
          value={draft.label}
          onChange={(e) => setDraft({ ...draft, label: e.target.value })}
        />
      </td>
      <td className="p-1.5">
        <Select
          aria-label={t('block')}
          className={cn(cellInput, 'w-48')}
          value={draft.block}
          onChange={(e) => setDraft({ ...draft, block: e.target.value as PlanBlock })}
        >
          {PLAN_BLOCKS.map((b) => (
            <option key={b} value={b}>
              {t(`blocks.${b}`)}
            </option>
          ))}
        </Select>
      </td>
      <td className="p-1.5 text-center">
        <input
          type="checkbox"
          aria-label={`${t('isActive')}: ${item.code}`}
          checked={draft.isActive}
          onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })}
          className="size-5 accent-[var(--accent)]"
        />
      </td>
      <td className="p-1.5">
        {dirty && (
          <Button size="sm" disabled={save.isPending} onClick={() => save.mutate()}>
            {tCommon('save')}
          </Button>
        )}
        {save.isError && <p className="text-xs text-danger">{errorText(save.error)}</p>}
      </td>
    </tr>
  );
}

function PlanItemsTable() {
  const t = useTranslations('admin');
  const tCommon = useTranslations('common');
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: queryKeys.adminPlanItems, queryFn: api.admin.planItems.list });
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<{ code: string; label: string; block: PlanBlock }>({
    code: '',
    label: '',
    block: 'DAILY_CHECK',
  });
  const swap = useMutation({
    mutationFn: async ([a, b]: [PlanItemDto, PlanItemDto]) => {
      await api.admin.planItems.update(a.id, { sortOrder: b.sortOrder });
      await api.admin.planItems.update(b.id, { sortOrder: a.sortOrder });
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: queryKeys.adminPlanItems }),
  });
  const create = useMutation({
    mutationFn: () => api.admin.planItems.create({ ...form, label: form.label || form.code }),
    onSuccess: () => {
      setAdding(false);
      setForm({ code: '', label: '', block: 'DAILY_CHECK' });
      void queryClient.invalidateQueries({ queryKey: queryKeys.adminPlanItems });
    },
  });

  return (
    <Section
      title={t('planItems')}
      aside={
        <Button variant="secondary" onClick={() => setAdding(true)} disabled={adding}>
          <Plus aria-hidden />
          <span className="sr-only sm:not-sr-only">{t('addPlanItem')}</span>
        </Button>
      }
    >
      {list.isPending ? (
        <ListSkeleton rows={6} rowClass="h-10" />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-text-2">
              <tr>
                <th className="p-2 font-normal">{t('sortOrder')}</th>
                <th className="p-2 font-normal">{t('code')}</th>
                <th className="p-2 font-normal">{t('label')}</th>
                <th className="p-2 font-normal">{t('block')}</th>
                <th className="p-2 font-normal">{t('isActive')}</th>
                <th className="p-2" />
              </tr>
            </thead>
            <tbody>
              {list.data.map((item, i) => (
                <PlanItemRow
                  key={JSON.stringify(item)}
                  item={item}
                  first={i === 0}
                  last={i === list.data.length - 1}
                  onMove={(dir) => {
                    const other = list.data[i + dir];
                    if (other) swap.mutate([item, other]);
                  }}
                />
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {adding && (
        <Card className="mt-3 p-3">
          <form
            className="grid gap-3 sm:grid-cols-3 sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate();
            }}
          >
            <Field label={t('code')}>
              {(id) => (
                <Input
                  id={id}
                  required
                  maxLength={12}
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                />
              )}
            </Field>
            <Field label={t('label')}>
              {(id) => (
                <Input
                  id={id}
                  maxLength={80}
                  value={form.label}
                  onChange={(e) => setForm({ ...form, label: e.target.value })}
                />
              )}
            </Field>
            <Field label={t('block')}>
              {(id) => (
                <Select
                  id={id}
                  value={form.block}
                  onChange={(e) => setForm({ ...form, block: e.target.value as PlanBlock })}
                >
                  {PLAN_BLOCKS.map((b) => (
                    <option key={b} value={b}>
                      {t(`blocks.${b}`)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <div className="flex items-center justify-end gap-2 sm:col-span-3">
              <FormError message={create.isError ? errorText(create.error) : null} />
              <Button variant="secondary" onClick={() => setAdding(false)}>
                {tCommon('cancel')}
              </Button>
              <Button type="submit" disabled={create.isPending}>
                {tCommon('save')}
              </Button>
            </div>
          </form>
        </Card>
      )}
    </Section>
  );
}

// ---------- Cleanliness categories ----------

function CategoryRow({
  item,
  onMove,
  first,
  last,
}: {
  item: CleanlinessCategoryDto;
  onMove: (dir: -1 | 1) => void;
  first: boolean;
  last: boolean;
}) {
  const t = useTranslations('admin');
  const tCommon = useTranslations('common');
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(item);
  const dirty =
    draft.label !== item.label ||
    draft.section !== item.section ||
    draft.maxScore !== item.maxScore ||
    draft.isActive !== item.isActive;
  const save = useMutation({
    mutationFn: () =>
      api.admin.cleanlinessCategories.update(item.id, {
        label: draft.label,
        section: draft.section?.trim() ? draft.section.trim() : null,
        maxScore: draft.maxScore,
        isActive: draft.isActive,
      }),
    onSuccess: () =>
      void queryClient.invalidateQueries({ queryKey: queryKeys.adminCleanlinessCategories }),
  });
  return (
    <li className={cn('flex flex-col gap-2 p-3', !draft.isActive && 'opacity-60')}>
      <div className="flex items-center gap-2">
        <Input
          aria-label={t('label')}
          className="min-w-0 flex-1"
          maxLength={80}
          value={draft.label}
          onChange={(e) => setDraft({ ...draft, label: e.target.value })}
        />
        <Button
          variant="ghost"
          size="icon"
          aria-label={`${t('moveUp')}: ${item.label}`}
          disabled={first}
          onClick={() => onMove(-1)}
        >
          <ArrowUp aria-hidden />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`${t('moveDown')}: ${item.label}`}
          disabled={last}
          onClick={() => onMove(1)}
        >
          <ArrowDown aria-hidden />
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-text-2">
          {t('section')}
          <Input
            className="w-36"
            maxLength={60}
            value={draft.section ?? ''}
            onChange={(e) => setDraft({ ...draft, section: e.target.value })}
          />
        </label>
        <label className="flex items-center gap-2 text-sm text-text-2">
          {t('maxScore')}
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={CLEANLINESS_SCALE_MAX}
            className="w-20 text-center"
            value={draft.maxScore}
            onChange={(e) =>
              setDraft({
                ...draft,
                maxScore: Math.max(1, Math.min(CLEANLINESS_SCALE_MAX, toInt(e.target.value))),
              })
            }
          />
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={draft.isActive}
            onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })}
            className="size-5 accent-[var(--accent)]"
          />
          {t('isActive')}
        </label>
        {dirty && (
          <Button
            size="sm"
            className="ml-auto"
            disabled={save.isPending}
            onClick={() => save.mutate()}
          >
            {tCommon('save')}
          </Button>
        )}
      </div>
      {save.isError && <p className="text-xs text-danger">{errorText(save.error)}</p>}
    </li>
  );
}

function CleanlinessCategories() {
  const t = useTranslations('admin');
  const tCommon = useTranslations('common');
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: queryKeys.adminCleanlinessCategories,
    queryFn: api.admin.cleanlinessCategories.list,
  });
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ label: '', section: '', maxScore: 5 });
  const invalidate = () =>
    void queryClient.invalidateQueries({ queryKey: queryKeys.adminCleanlinessCategories });
  const swap = useMutation({
    mutationFn: async ([a, b]: [CleanlinessCategoryDto, CleanlinessCategoryDto]) => {
      await api.admin.cleanlinessCategories.update(a.id, { sortOrder: b.sortOrder });
      await api.admin.cleanlinessCategories.update(b.id, { sortOrder: a.sortOrder });
    },
    onSettled: invalidate,
  });
  const create = useMutation({
    mutationFn: () =>
      api.admin.cleanlinessCategories.create({
        ...form,
        section: form.section.trim() ? form.section.trim() : null,
      }),
    onSuccess: () => {
      setAdding(false);
      setForm({ label: '', section: '', maxScore: 5 });
      invalidate();
    },
  });

  const preset = useMutation({
    mutationFn: api.admin.cleanlinessCategories.preset,
    onSuccess: invalidate,
  });

  return (
    <Section
      title={t('cleanlinessCategories')}
      aside={
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => preset.mutate()} disabled={preset.isPending}>
            {t('loadPreset')}
          </Button>
          <Button variant="secondary" onClick={() => setAdding(true)} disabled={adding}>
            <Plus aria-hidden />
            <span className="sr-only sm:not-sr-only">{t('addCategory')}</span>
          </Button>
        </div>
      }
    >
      {preset.isSuccess && (
        <p role="status" className="mb-3 text-sm text-text-2">
          {t('presetAdded', { count: preset.data.added })}
        </p>
      )}
      {preset.isError && (
        <p role="alert" className="mb-3 text-sm text-danger">
          {errorText(preset.error)}
        </p>
      )}
      <p className="mb-3 text-sm text-text-2">{t('cleanlinessHint')}</p>
      {list.isPending ? (
        <ListSkeleton rows={3} rowClass="h-24" />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data.length === 0 && !adding ? (
        <Card className="p-4 text-sm text-text-2">{t('noCategories')}</Card>
      ) : (
        <Card>
          <ul className="divide-y divide-line">
            {list.data.map((item, i) => (
              <CategoryRow
                key={JSON.stringify(item)}
                item={item}
                first={i === 0}
                last={i === list.data.length - 1}
                onMove={(dir) => {
                  const other = list.data[i + dir];
                  if (other) swap.mutate([item, other]);
                }}
              />
            ))}
          </ul>
        </Card>
      )}
      {adding && (
        <Card className="mt-3 p-3">
          <form
            className="grid gap-3 sm:grid-cols-[1fr_8rem] sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate();
            }}
          >
            <Field label={t('label')}>
              {(id) => (
                <Input
                  id={id}
                  required
                  maxLength={80}
                  value={form.label}
                  onChange={(e) => setForm({ ...form, label: e.target.value })}
                />
              )}
            </Field>
            <Field label={t('section')}>
              {(id) => (
                <Input
                  id={id}
                  maxLength={60}
                  value={form.section}
                  onChange={(e) => setForm({ ...form, section: e.target.value })}
                />
              )}
            </Field>
            <Field label={t('maxScore')}>
              {(id) => (
                <Input
                  id={id}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={CLEANLINESS_SCALE_MAX}
                  required
                  value={form.maxScore}
                  onChange={(e) => setForm({ ...form, maxScore: toInt(e.target.value) })}
                />
              )}
            </Field>
            <div className="flex items-center justify-end gap-2 sm:col-span-2">
              <FormError message={create.isError ? errorText(create.error) : null} />
              <Button variant="secondary" onClick={() => setAdding(false)}>
                {tCommon('cancel')}
              </Button>
              <Button type="submit" disabled={create.isPending}>
                {tCommon('save')}
              </Button>
            </div>
          </form>
        </Card>
      )}
    </Section>
  );
}

export default function AdminSettingsPage() {
  const t = useTranslations('admin');
  const settings = useQuery({ queryKey: queryKeys.settings, queryFn: api.admin.settings.get });
  return (
    <>
      <PageTitle>{t('dictTitle')}</PageTitle>
      <Section title={t('settingsTitle')}>
        {settings.isPending ? (
          <ListSkeleton rows={2} rowClass="h-24" />
        ) : settings.isError ? (
          <ErrorState error={settings.error} onRetry={() => void settings.refetch()} />
        ) : (
          <SettingsForm initial={settings.data} />
        )}
      </Section>
      <ExercisesTable />
      <PlanItemsTable />
      <CleanlinessCategories />
    </>
  );
}
