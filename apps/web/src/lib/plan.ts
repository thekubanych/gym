'use client';

import { type IsoDate, type PlanDto, type SavePlanRequest } from '@club/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, queryKeys } from './api';

/** Applies a change to a plan locally, for an instant response to a tap. */
export function applyPlanChange(plan: PlanDto, change: SavePlanRequest): PlanDto {
  let checks = plan.checks;
  for (const c of change.checks ?? []) {
    checks = checks.filter((x) => !(x.planItemId === c.planItemId && x.date === c.date));
    if (c.done !== null)
      checks = [...checks, { planItemId: c.planItemId, date: c.date, done: c.done }];
  }
  let values = plan.values;
  for (const v of change.values ?? []) {
    const rest = values.filter((x) => x.planItemId !== v.planItemId);
    values = [...rest, { planItemId: v.planItemId, count: v.count ?? null, text: v.text ?? null }];
  }
  return { ...plan, checks, values };
}

export function usePlan(weekStart: IsoDate, teamId?: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.plan(weekStart, teamId),
    queryFn: () => api.plans.get(weekStart, teamId),
    enabled,
  });
}

export function useSavePlan(weekStart: IsoDate, teamId?: string) {
  const queryClient = useQueryClient();
  const key = queryKeys.plan(weekStart, teamId);
  const mutationKey = ['plan-save', weekStart, teamId ?? 'own'];
  return useMutation({
    mutationKey,
    mutationFn: (change: SavePlanRequest) => api.plans.save(weekStart, change, teamId),
    onMutate: async (change) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<PlanDto>(key);
      if (previous) queryClient.setQueryData(key, applyPlanChange(previous, change));
      return { previous };
    },
    onError: (_err, _change, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(key, ctx.previous);
    },
    onSuccess: (plan) => {
      // With several taps in flight, the last answer wins.
      if (queryClient.isMutating({ mutationKey }) <= 1) queryClient.setQueryData(key, plan);
    },
  });
}

export type CheckState = boolean | null;

/** Unmarked → done → not done → unmarked. */
export function nextCheckState(state: CheckState): CheckState {
  if (state === null) return true;
  if (state) return false;
  return null;
}

export function checkState(plan: PlanDto, planItemId: string, date: IsoDate): CheckState {
  return plan.checks.find((c) => c.planItemId === planItemId && c.date === date)?.done ?? null;
}
