import { Injectable } from '@nestjs/common';
import { type Prisma } from '@club/db';
import {
  type NoticeAudienceKind,
  type NoticeAudienceResponse,
  type NoticesResponse,
  type PersonCardDto,
  type SendNoticeRequest,
  type SendNoticeResponse,
  type SentNoticeDto,
} from '@club/shared';
import { AccessService } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { type AuthUser } from '../auth/auth.types';
import { badRequest, notFound } from '../common/api-error';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from '../push/push.service';

const person = { id: true, firstName: true, lastName: true } as const;
const card = {
  ...person,
  role: true,
  tracksDaily: true,
  team: { select: { id: true, name: true } },
} as const;

const INBOX_LIMIT = 100;
const SENT_LIMIT = 50;

/**
 * Notices: the head coach and the administrator write to anyone in the club,
 * a coach — to the people of own teams, a captain — to the members of the own team. Each one lands in the portal inbox
 * and, where a device is subscribed, as a push notification.
 */
@Injectable()
export class NoticesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly push: PushService,
    private readonly audit: AuditService,
  ) {}

  private wholeClub(viewer: AuthUser): boolean {
    return viewer.role === 'ADMIN' || viewer.role === 'HEAD_COACH';
  }

  /** People the sender may write to; null team scope means the whole club. */
  private async scope(viewer: AuthUser): Promise<Prisma.UserWhereInput> {
    const base: Prisma.UserWhereInput = { isActive: true, id: { not: viewer.id } };
    if (this.wholeClub(viewer)) return base;
    const teamIds = (await this.access.visibleTeamIds(viewer)) ?? [];
    return { ...base, teamId: { in: teamIds } };
  }

  async audience(viewer: AuthUser): Promise<NoticeAudienceResponse> {
    const scope = await this.scope(viewer);
    const teamIds = await this.access.visibleTeamIds(viewer);
    const [teams, people] = await Promise.all([
      this.prisma.team.findMany({
        where: teamIds === null ? {} : { id: { in: teamIds } },
        select: { id: true, name: true, captain: { select: person } },
        orderBy: { name: 'asc' },
      }),
      this.prisma.user.findMany({
        where: scope,
        select: card,
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      }),
    ]);
    return { kinds: this.kinds(viewer), teams, people: people as PersonCardDto[] };
  }

  /** What the sender may choose; a captain writes to the whole own team or to some of it. */
  private kinds(viewer: AuthUser): NoticeAudienceKind[] {
    if (this.wholeClub(viewer)) return ['all', 'coaches', 'captains', 'members', 'teams', 'people'];
    if (viewer.role === 'CAPTAIN') return ['all', 'people'];
    return ['all', 'captains', 'members', 'teams', 'people'];
  }

  private async recipientIds(viewer: AuthUser, input: SendNoticeRequest): Promise<string[]> {
    if (!this.kinds(viewer).includes(input.audience)) throw notFound();
    const scope = await this.scope(viewer);
    const visibleTeams = await this.access.visibleTeamIds(viewer);
    let where: Prisma.UserWhereInput;
    switch (input.audience) {
      case 'all':
        where = scope;
        break;
      case 'coaches':
        if (!this.wholeClub(viewer)) throw notFound();
        where = { ...scope, role: { in: ['COACH', 'HEAD_COACH'] } };
        break;
      case 'captains':
        where = { ...scope, role: 'CAPTAIN' };
        break;
      case 'members':
        where = { ...scope, role: 'MEMBER' };
        break;
      case 'teams': {
        const ids = [...new Set(input.teamIds ?? [])];
        if (visibleTeams !== null && ids.some((id) => !visibleTeams.includes(id))) {
          throw notFound();
        }
        if ((await this.prisma.team.count({ where: { id: { in: ids } } })) !== ids.length) {
          throw notFound();
        }
        where = { AND: [scope, { teamId: { in: ids } }] };
        break;
      }
      case 'people': {
        const ids = [...new Set(input.userIds ?? [])];
        const found = await this.prisma.user.findMany({
          where: { AND: [scope, { id: { in: ids } }] },
          select: { id: true },
        });
        if (found.length !== ids.length) throw notFound();
        return found.map((u) => u.id);
      }
    }
    const users = await this.prisma.user.findMany({ where, select: { id: true } });
    return users.map((u) => u.id);
  }

  async send(viewer: AuthUser, input: SendNoticeRequest): Promise<SendNoticeResponse> {
    const ids = await this.recipientIds(viewer, input);
    if (ids.length === 0) throw badRequest('NO_RECIPIENTS', 'Nobody to send to');

    const notice = await this.prisma.notice.create({
      data: {
        senderId: viewer.id,
        body: input.body,
        audience: {
          kind: input.audience,
          ...(input.teamIds ? { teamIds: input.teamIds } : {}),
        },
        recipients: { createMany: { data: ids.map((userId) => ({ userId })) } },
      },
      select: { id: true },
    });
    await this.audit.log({
      actorId: viewer.id,
      action: 'NOTICE_SENT',
      entity: 'Notice',
      entityId: notice.id,
      payload: { audience: input.audience, recipients: ids.length },
    });

    const subs = await this.prisma.pushSubscription.findMany({ where: { userId: { in: ids } } });
    const title = `${viewer.firstName} ${viewer.lastName}`;
    const delivered = await this.push.sendEach(subs, () => ({
      title,
      body: input.body,
      url: '/notices',
      tag: `notice-${notice.id}`,
    }));
    return { id: notice.id, recipients: ids.length, delivered };
  }

  async inbox(viewer: AuthUser): Promise<NoticesResponse> {
    const [rows, unread] = await Promise.all([
      this.prisma.noticeRecipient.findMany({
        where: { userId: viewer.id },
        select: {
          readAt: true,
          notice: {
            select: {
              id: true,
              body: true,
              createdAt: true,
              sender: { select: { ...person, role: true } },
            },
          },
        },
        orderBy: { notice: { createdAt: 'desc' } },
        take: INBOX_LIMIT,
      }),
      this.prisma.noticeRecipient.count({ where: { userId: viewer.id, readAt: null } }),
    ]);
    return {
      unread,
      notices: rows.map((r) => ({
        id: r.notice.id,
        sender: r.notice.sender,
        body: r.notice.body,
        createdAt: r.notice.createdAt.toISOString(),
        readAt: r.readAt?.toISOString() ?? null,
      })),
    };
  }

  /** Marks the given notices (or all of them) as read. */
  async markRead(viewer: AuthUser, ids?: string[]): Promise<number> {
    const res = await this.prisma.noticeRecipient.updateMany({
      where: { userId: viewer.id, readAt: null, ...(ids ? { noticeId: { in: ids } } : {}) },
      data: { readAt: new Date() },
    });
    return res.count;
  }

  async sent(viewer: AuthUser): Promise<SentNoticeDto[]> {
    const rows = await this.prisma.notice.findMany({
      where: { senderId: viewer.id },
      select: {
        id: true,
        body: true,
        createdAt: true,
        audience: true,
        _count: { select: { recipients: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: SENT_LIMIT,
    });
    const read = await this.prisma.noticeRecipient.groupBy({
      by: ['noticeId'],
      where: { noticeId: { in: rows.map((r) => r.id) }, readAt: { not: null } },
      _count: { _all: true },
    });
    const readOf = new Map(read.map((r) => [r.noticeId, r._count._all]));
    return rows.map((r) => ({
      id: r.id,
      body: r.body,
      createdAt: r.createdAt.toISOString(),
      audience: ((r.audience as { kind?: NoticeAudienceKind }).kind ??
        'people') as NoticeAudienceKind,
      recipients: r._count.recipients,
      read: readOf.get(r.id) ?? 0,
    }));
  }
}
