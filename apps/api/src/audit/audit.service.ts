import { Injectable } from '@nestjs/common';
import { type Prisma } from '@club/db';
import { PrismaService } from '../prisma/prisma.service';

export type AuditAction =
  | 'DAY_SAVED_FOR_OTHER'
  | 'DAY_SAVED_PAST'
  | 'USER_CREATED'
  | 'USER_UPDATED'
  | 'USER_DEACTIVATED'
  | 'USER_DELETED'
  | 'PASSWORD_RESET'
  | 'TEAM_CREATED'
  | 'TEAM_UPDATED'
  | 'TEAM_DELETED'
  | 'EXERCISE_CREATED'
  | 'EXERCISE_UPDATED'
  | 'PLAN_ITEM_CREATED'
  | 'PLAN_ITEM_UPDATED'
  | 'SETTINGS_UPDATED'
  | 'NOTICE_SENT'
  | 'CLEANLINESS_CATEGORY_CREATED'
  | 'CLEANLINESS_CATEGORY_UPDATED'
  | 'CLEANLINESS_SAVED';

type Db = Pick<Prisma.TransactionClient, 'auditLog'>;

/** Audit trail. Issued passwords are never written here. */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(
    entry: {
      actorId: string | null;
      action: AuditAction;
      entity: string;
      entityId?: string | null;
      payload?: Prisma.InputJsonValue;
    },
    db: Db = this.prisma,
  ): Promise<void> {
    await db.auditLog.create({
      data: {
        actorId: entry.actorId,
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId ?? null,
        payload: entry.payload,
      },
    });
  }
}
