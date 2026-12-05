import { Injectable } from '@nestjs/common';
import { isoDateToUtcDate, type PerformanceReportQuery, utcDateToIsoDate } from '@club/shared';
import { AccessService } from '../access/access.service';
import { type AuthUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { RatingService } from '../rating/rating.service';
import { type EvaluationRow, type PerformanceData } from './performance-workbook';

/** Data of the performance workbook, always within the scope of the viewer. */
@Injectable()
export class PerformanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly rating: RatingService,
  ) {}

  async collect(viewer: AuthUser, query: PerformanceReportQuery): Promise<PerformanceData> {
    // The rating applies every visibility rule (and answers 404 for a team out of scope).
    const rating = await this.rating.get(viewer, {
      period: 'range',
      from: query.from,
      to: query.to,
      teamId: query.teamId,
    });
    const scope = query.teamId ? [query.teamId] : await this.access.visibleTeamIds(viewer);

    const checks = await this.prisma.cleanlinessCheck.findMany({
      where: {
        date: { gte: isoDateToUtcDate(query.from), lte: isoDateToUtcDate(query.to) },
        ...(scope === null ? {} : { teamId: { in: scope } }),
      },
      include: {
        team: { select: { name: true } },
        captain: { select: { firstName: true, lastName: true } },
        inspector: { select: { firstName: true, lastName: true } },
        scores: { include: { category: { select: { label: true } } } },
      },
      orderBy: [{ date: 'asc' }, { team: { name: 'asc' } }],
    });
    const evaluations: EvaluationRow[] = checks.map((c) => ({
      date: utcDateToIsoDate(c.date),
      team: c.team.name,
      captain: c.captain ? `${c.captain.lastName} ${c.captain.firstName}` : '',
      inspector: `${c.inspector.lastName} ${c.inspector.firstName}`,
      details: c.scores
        .map((s) => `${s.category.label}: ${s.score}/${s.maxScoreSnapshot}`)
        .join('; '),
      total: c.scores.reduce((s, x) => s + x.score, 0),
      max: c.scores.reduce((s, x) => s + x.maxScoreSnapshot, 0),
    }));

    const team = query.teamId
      ? await this.prisma.team.findUnique({ where: { id: query.teamId }, select: { name: true } })
      : null;
    return {
      from: rating.from,
      to: rating.to,
      generatedAt: new Date(),
      teamName: team?.name ?? null,
      rating,
      evaluations,
    };
  }
}
