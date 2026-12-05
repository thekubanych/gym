import { type DemoSeedResult } from '@club/db';
import { type OverviewResponse, type StatusCounts } from '@club/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, createTestApp, seedClub, signIn, type TestApp } from './helpers';

const TODAY = '2026-10-10';

function sum(...counts: StatusCounts[]): StatusCounts {
  const out: StatusCounts = { NOT_FILLED: 0, BELOW_MIN: 0, MIN_MET: 0, FULL_NORM: 0 };
  for (const c of counts)
    for (const k of Object.keys(out) as Array<keyof StatusCounts>) out[k] += c[k];
  return out;
}

describe('overview', () => {
  let t: TestApp;
  let demo: DemoSeedResult;

  beforeAll(async () => {
    t = await createTestApp();
    demo = await seedClub(t.prisma);
  });
  afterAll(() => t.close());

  it('administrator: the columns match the seeded day of the whole club', async () => {
    const admin = await signIn(t, ADMIN.login, ADMIN.password);
    const res = await admin.get('/api/v1/overview');
    expect(res.status).toBe(200);
    const body = res.body as OverviewResponse;
    expect(body.date).toBe(TODAY);
    expect(body.counts).toEqual(demo.expectedToday);
    // 16 people keep a diary: 3 captains and 13 members.
    expect(Object.values(body.counts).reduce((a, b) => a + b, 0)).toBe(16);
    // The minimum is weekly: by Saturday every demo diary has reached it over the week.
    expect(body.counts).toEqual({ NOT_FILLED: 0, BELOW_MIN: 0, MIN_MET: 16, FULL_NORM: 0 });
    expect(body.teams).toHaveLength(3);
    expect(sum(...body.teams.map((x) => x.counts))).toEqual(body.counts);
    expect(body.coaches).toHaveLength(2);
    expect(body.fullNormEnabled).toBe(false);
  });

  it('filters by coach and by team', async () => {
    const admin = await signIn(t, ADMIN.login, ADMIN.password);
    const byCoach = await admin.get(`/api/v1/overview?coachId=${demo.coaches[1]!.id}`);
    expect(byCoach.body.teams.map((x: { id: string }) => x.id)).toEqual([demo.teams[2]!.id]);
    expect(byCoach.body.counts).toEqual({ NOT_FILLED: 0, BELOW_MIN: 0, MIN_MET: 4, FULL_NORM: 0 });

    const byTeam = await admin.get(`/api/v1/overview?teamId=${demo.teams[0]!.id}`);
    expect(byTeam.body.teams).toHaveLength(1);
    expect(byTeam.body.teams[0].members).toHaveLength(6);
    expect(byTeam.body.teams[0].members[0].id).toBe(demo.teams[0]!.captain.id);
    expect(byTeam.body.unassigned).toHaveLength(0);
  });

  it('coach sees the teams of own captains only', async () => {
    const coach = await signIn(t, demo.coaches[0]!.login); // teams 1 and 2
    const res = await coach.get('/api/v1/overview');
    expect(res.status).toBe(200);
    expect(res.body.teams.map((x: { id: string }) => x.id).sort()).toEqual(
      [demo.teams[0]!.id, demo.teams[1]!.id].sort(),
    );
    expect(res.body.counts).toEqual({ NOT_FILLED: 0, BELOW_MIN: 0, MIN_MET: 12, FULL_NORM: 0 });
    expect(res.body.coaches).toBeNull();
    expect(res.body.unassigned).toHaveLength(0);

    expect((await coach.get(`/api/v1/overview?teamId=${demo.teams[2]!.id}`)).status).toBe(404);
    expect((await coach.get(`/api/v1/overview?coachId=${demo.coaches[1]!.id}`)).status).toBe(404);
  });

  it('head coach sees the whole club with the coach level', async () => {
    const head = await signIn(t, demo.headCoach.login);
    const res = await head.get('/api/v1/overview');
    expect(res.body.counts).toEqual(demo.expectedToday);
    const coachA = res.body.coaches.find((c: { id: string }) => c.id === demo.coaches[0]!.id);
    expect(coachA.counts).toEqual({ NOT_FILLED: 0, BELOW_MIN: 0, MIN_MET: 12, FULL_NORM: 0 });
    expect(coachA.teamIds).toHaveLength(2);
  });

  it('shows any chosen day', async () => {
    const head = await signIn(t, demo.headCoach.login);
    const res = await head.get('/api/v1/overview?date=2026-10-09');
    expect(res.body.date).toBe('2026-10-09');
    expect(Object.values(res.body.counts as StatusCounts).reduce((a, b) => a + b, 0)).toBe(16);
    expect(res.body.counts.NOT_FILLED).toBe(0);
  });

  it('counts the week so far: from Wednesday, the start of the week, up to the date', async () => {
    const head = await signIn(t, demo.headCoach.login);
    // Wednesday 2026-10-07 is the first day of the week: only that day counts.
    const wednesday = (await head.get('/api/v1/overview?date=2026-10-07')).body.counts;
    const saturday = (await head.get('/api/v1/overview?date=2026-10-10')).body.counts;
    expect(wednesday.MIN_MET).toBeLessThan(saturday.MIN_MET);
    expect(wednesday.NOT_FILLED + wednesday.BELOW_MIN).toBeGreaterThan(0);
  });

  it('adds the full norm column once a norm is set', async () => {
    const first = await t.prisma.exercise.findFirstOrThrow({ orderBy: { sortOrder: 'asc' } });
    await t.prisma.exercise.update({ where: { id: first.id }, data: { fullValue: 40 } });
    const admin = await signIn(t, ADMIN.login, ADMIN.password);
    expect((await admin.get('/api/v1/overview')).body.fullNormEnabled).toBe(true);
    await t.prisma.exercise.update({ where: { id: first.id }, data: { fullValue: null } });
  });

  it('is closed to members and captains', async () => {
    for (const login of [demo.teams[0]!.members[0]!.login, demo.teams[0]!.captain.login]) {
      const agent = await signIn(t, login);
      expect((await agent.get('/api/v1/overview')).status).toBe(403);
    }
  });
});
