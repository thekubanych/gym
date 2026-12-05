import { type Exercise, type PlanItem } from '@club/db';
import { type ExerciseDto, type PlanItemDto } from '@club/shared';

export function toExerciseDto(e: Exercise): ExerciseDto {
  return {
    id: e.id,
    code: e.code,
    label: e.label,
    minValue: e.minValue,
    pointsPerUnit: e.pointsPerUnit,
    fullValue: e.fullValue,
    sortOrder: e.sortOrder,
    isActive: e.isActive,
  };
}

export function toPlanItemDto(p: PlanItem): PlanItemDto {
  return {
    id: p.id,
    code: p.code,
    label: p.label,
    block: p.block,
    sortOrder: p.sortOrder,
    isActive: p.isActive,
  };
}
