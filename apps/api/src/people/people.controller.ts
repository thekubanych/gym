import { Controller, Get, Param, Query } from '@nestjs/common';
import { type Prisma } from '@club/db';
import {
  type DailyRangeResponse,
  dailyRangeQuerySchema,
  type IsoDate,
  peopleSearchQuerySchema,
  type PeopleSearchResponse,
  type PersonCardDto,
  type WeekDto,
} from '@club/shared';
import { AccessService } from '../access/access.service';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { IdPipe, IsoDatePipe, ZodPipe } from '../common/zod.pipe';
import { DailyService } from '../daily/daily.service';
import { PrismaService } from '../prisma/prisma.service';

const person = { id: true, firstName: true, lastName: true } as const;
const card = {
  ...person,
  role: true,
  tracksDaily: true,
  team: { select: { id: true, name: true } },
} as const;

const SEARCH_LIMIT = 30;

/**
 * People as seen by a coach (own captains and their members) and by the head coach
 * and the administrator (everyone): search and the diary history of one person.
 */
@Controller('people')
@Roles('COACH', 'HEAD_COACH', 'ADMIN')
export class PeopleController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly daily: DailyService,
  ) {}

  @Get()
  async search(
    @CurrentUser() viewer: AuthUser,
    @Query(new ZodPipe(peopleSearchQuerySchema)) query: { q: string },
  ): Promise<PeopleSearchResponse> {
    const teamIds = await this.access.visibleTeamIds(viewer);
    const words = query.q.split(/\s+/).filter(Boolean).slice(0, 4);
    const nameMatch: Prisma.UserWhereInput[] = words.map((w) => ({
      OR: [
        { firstName: { contains: w, mode: 'insensitive' } },
        { lastName: { contains: w, mode: 'insensitive' } },
        { login: { contains: w, mode: 'insensitive' } },
        { team: { name: { contains: w, mode: 'insensitive' } } },
      ],
    }));
    const [people, teams] = await Promise.all([
      this.prisma.user.findMany({
        where: {
          isActive: true,
          ...(teamIds === null ? {} : { teamId: { in: teamIds } }),
          AND: nameMatch,
        },
        select: card,
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        take: SEARCH_LIMIT,
      }),
      this.prisma.team.findMany({
        where: {
          ...(teamIds === null ? {} : { id: { in: teamIds } }),
          name: { contains: query.q, mode: 'insensitive' },
        },
        select: { id: true, name: true, captain: { select: person } },
        orderBy: { name: 'asc' },
        take: SEARCH_LIMIT,
      }),
    ]);
    return { people: people as PersonCardDto[], teams };
  }

  @Get(':id')
  async card(
    @CurrentUser() viewer: AuthUser,
    @Param('id', IdPipe) id: string,
  ): Promise<PersonCardDto> {
    await this.access.visibleUser(viewer, id);
    return (await this.prisma.user.findUniqueOrThrow({
      where: { id },
      select: card,
    })) as PersonCardDto;
  }

  @Get(':id/range')
  async range(
    @CurrentUser() viewer: AuthUser,
    @Param('id', IdPipe) id: string,
    @Query(new ZodPipe(dailyRangeQuerySchema)) query: { from: IsoDate; to: IsoDate },
  ): Promise<DailyRangeResponse> {
    await this.access.visibleUser(viewer, id);
    return this.daily.range(id, query.from, query.to);
  }

  /** Read only: here nobody edits, the captain and the administrator have their own screens. */
  @Get(':id/week/:weekStart')
  async week(
    @CurrentUser() viewer: AuthUser,
    @Param('id', IdPipe) id: string,
    @Param('weekStart', IsoDatePipe) weekStart: IsoDate,
  ): Promise<WeekDto> {
    const owner = await this.access.visibleUser(viewer, id);
    const week = await this.daily.getWeek(viewer, owner, weekStart, 'team');
    return { ...week, days: week.days.map((d) => ({ ...d, editable: false })) };
  }
}
