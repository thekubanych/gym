import { type INestApplication } from '@nestjs/common';
import { type NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { type DemoSeedResult, seedAdmin, seedDemo, seedDictionaries, seedSettings } from '@club/db';
import { type IsoDate, type PushPayload } from '@club/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { ClockService } from '../src/common/clock.service';
import { readEnv } from '../src/config/env';
import { configureApp } from '../src/configure-app';
import { PrismaService } from '../src/prisma/prisma.service';
import { PushSender, type PushTarget } from '../src/push/push-sender';

export const ADMIN = { login: 'admin', password: 'Admin-pass-42' };
export const DEMO_PASSWORD = 'Demo-pass-42';

/** A clock the tests move by hand. */
export class FakeClock extends ClockService {
  private current: Date;
  constructor(iso: string) {
    super();
    this.current = new Date(iso);
  }
  override now(): Date {
    return new Date(this.current);
  }
  set(iso: string): void {
    this.current = new Date(iso);
  }
  advanceMinutes(minutes: number): void {
    this.current = new Date(this.current.getTime() + minutes * 60_000);
  }
}

/** Records notifications instead of sending them; statuses per endpoint can be set. */
export class FakePushSender extends PushSender {
  configured = true;
  sent: Array<{ endpoint: string; payload: PushPayload }> = [];
  statuses = new Map<string, number>();
  send(target: PushTarget, payload: PushPayload): Promise<number> {
    this.sent.push({ endpoint: target.endpoint, payload });
    return Promise.resolve(this.statuses.get(target.endpoint) ?? 201);
  }
}

export interface TestApp {
  app: INestApplication;
  prisma: PrismaService;
  clock: FakeClock;
  push: FakePushSender;
  http: () => ReturnType<typeof request>;
  close: () => Promise<void>;
}

/** 2026-10-10 16:00 in Bishkek. */
export const DEFAULT_NOW = '2026-10-10T10:00:00Z';
export const DEFAULT_TODAY: IsoDate = '2026-10-10';

export async function createTestApp(now: string = DEFAULT_NOW): Promise<TestApp> {
  const clock = new FakeClock(now);
  const push = new FakePushSender();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ClockService)
    .useValue(clock)
    .overrideProvider(PushSender)
    .useValue(push)
    .compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ logger: ['error'] });
  configureApp(app, readEnv());
  await app.init();
  const prisma = app.get(PrismaService);
  return {
    app,
    prisma,
    clock,
    push,
    http: () => request(app.getHttpServer()),
    close: () => app.close(),
  };
}

const TABLES = [
  'AuditLog',
  'NoticeRecipient',
  'Notice',
  'CleanlinessScore',
  'CleanlinessCheck',
  'CleanlinessCategory',
  'JobRun',
  'LoginThrottle',
  'PushSubscription',
  'Session',
  'PlanCheck',
  'PlanValue',
  'WeeklyPlan',
  'DailyEntry',
  'DailyLog',
  'PlanItem',
  'Exercise',
  'Setting',
  'Team',
  'User',
];

export async function resetDb(prisma: PrismaService): Promise<void> {
  await prisma.$executeRawUnsafe(
    `TRUNCATE ${TABLES.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`,
  );
}

/** Empty database + dictionaries, settings, the administrator and the demo club. */
export async function seedClub(
  prisma: PrismaService,
  today: IsoDate = DEFAULT_TODAY,
): Promise<DemoSeedResult> {
  await resetDb(prisma);
  await seedSettings(prisma);
  await seedDictionaries(prisma);
  await seedAdmin(prisma, { ...ADMIN, firstName: 'Админ', lastName: 'Клуба' });
  return seedDemo(prisma, { today, password: DEMO_PASSWORD });
}

/** A cookie-keeping client signed in as `login`. */
export async function signIn(
  t: TestApp,
  login: string,
  password: string = DEMO_PASSWORD,
): Promise<ReturnType<typeof request.agent>> {
  const agent = request.agent(t.app.getHttpServer());
  const res = await agent.post('/api/v1/auth/login').send({ login, password });
  if (res.status !== 200) {
    throw new Error(`Sign-in of ${login} failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return agent;
}

export function cookieNames(res: { headers: Record<string, unknown> }): string[] {
  const raw = res.headers['set-cookie'];
  const list = Array.isArray(raw) ? (raw as string[]) : [];
  return list.map((c) => c.split('=')[0]!);
}
