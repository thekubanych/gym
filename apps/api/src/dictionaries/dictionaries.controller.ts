import { Controller, Get } from '@nestjs/common';
import { type ExerciseDto, type PlanItemDto } from '@club/shared';
import { PrismaService } from '../prisma/prisma.service';
import { toExerciseDto, toPlanItemDto } from './mappers';

/** Active dictionary entries for everyone signed in. */
@Controller()
export class DictionariesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('exercises')
  async exercises(): Promise<ExerciseDto[]> {
    const rows = await this.prisma.exercise.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
    });
    return rows.map(toExerciseDto);
  }

  @Get('plan-items')
  async planItems(): Promise<PlanItemDto[]> {
    const rows = await this.prisma.planItem.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
    });
    return rows.map(toPlanItemDto);
  }
}
