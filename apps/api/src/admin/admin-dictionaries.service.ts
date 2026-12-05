import { Injectable } from '@nestjs/common';
import { Prisma } from '@club/db';
import {
  type CreateExerciseRequest,
  type CreatePlanItemRequest,
  type ExerciseDto,
  type PlanItemDto,
  type UpdateExerciseRequest,
  type UpdatePlanItemRequest,
} from '@club/shared';
import { AuditService } from '../audit/audit.service';
import { type AuthUser } from '../auth/auth.types';
import { conflict, notFound } from '../common/api-error';
import { toExerciseDto, toPlanItemDto } from '../dictionaries/mappers';
import { PrismaService } from '../prisma/prisma.service';

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

/** Exercises and weekly plan items are data, edited only here. */
@Injectable()
export class AdminDictionariesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async exercises(): Promise<ExerciseDto[]> {
    const rows = await this.prisma.exercise.findMany({
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
    });
    return rows.map(toExerciseDto);
  }

  async createExercise(actor: AuthUser, input: CreateExerciseRequest): Promise<ExerciseDto> {
    const max = await this.prisma.exercise.aggregate({ _max: { sortOrder: true } });
    try {
      const row = await this.prisma.exercise.create({
        data: {
          ...input,
          fullValue: input.fullValue ?? null,
          sortOrder: input.sortOrder ?? (max._max.sortOrder ?? 0) + 10,
        },
      });
      await this.audit.log({
        actorId: actor.id,
        action: 'EXERCISE_CREATED',
        entity: 'Exercise',
        entityId: row.id,
        payload: { ...input },
      });
      return toExerciseDto(row);
    } catch (err) {
      if (isUniqueViolation(err)) throw conflict('DUPLICATE_CODE', 'Code already used');
      throw err;
    }
  }

  async updateExercise(
    actor: AuthUser,
    id: string,
    input: UpdateExerciseRequest,
  ): Promise<ExerciseDto> {
    if (!(await this.prisma.exercise.findUnique({ where: { id } }))) throw notFound();
    try {
      // Past days keep their snapshots; only new values use the new parameters.
      const row = await this.prisma.exercise.update({ where: { id }, data: input });
      await this.audit.log({
        actorId: actor.id,
        action: 'EXERCISE_UPDATED',
        entity: 'Exercise',
        entityId: id,
        payload: { ...input },
      });
      return toExerciseDto(row);
    } catch (err) {
      if (isUniqueViolation(err)) throw conflict('DUPLICATE_CODE', 'Code already used');
      throw err;
    }
  }

  async planItems(): Promise<PlanItemDto[]> {
    const rows = await this.prisma.planItem.findMany({
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
    });
    return rows.map(toPlanItemDto);
  }

  async createPlanItem(actor: AuthUser, input: CreatePlanItemRequest): Promise<PlanItemDto> {
    const max = await this.prisma.planItem.aggregate({ _max: { sortOrder: true } });
    try {
      const row = await this.prisma.planItem.create({
        data: { ...input, sortOrder: input.sortOrder ?? (max._max.sortOrder ?? 0) + 10 },
      });
      await this.audit.log({
        actorId: actor.id,
        action: 'PLAN_ITEM_CREATED',
        entity: 'PlanItem',
        entityId: row.id,
        payload: { ...input },
      });
      return toPlanItemDto(row);
    } catch (err) {
      if (isUniqueViolation(err)) throw conflict('DUPLICATE_CODE', 'Code already used');
      throw err;
    }
  }

  async updatePlanItem(
    actor: AuthUser,
    id: string,
    input: UpdatePlanItemRequest,
  ): Promise<PlanItemDto> {
    if (!(await this.prisma.planItem.findUnique({ where: { id } }))) throw notFound();
    try {
      const row = await this.prisma.planItem.update({ where: { id }, data: input });
      await this.audit.log({
        actorId: actor.id,
        action: 'PLAN_ITEM_UPDATED',
        entity: 'PlanItem',
        entityId: id,
        payload: { ...input },
      });
      return toPlanItemDto(row);
    } catch (err) {
      if (isUniqueViolation(err)) throw conflict('DUPLICATE_CODE', 'Code already used');
      throw err;
    }
  }
}
