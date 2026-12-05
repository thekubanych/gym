import { type DemoSeedResult } from '@club/db';
import { type RatingResponse } from '@club/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, createTestApp, seedClub, signIn, type TestApp } from './helpers';

const TODAY = '2026-10-10';

describe('rating', () => {
  let t: TestApp;
  let demo: DemoSeedResult;

  beforeAll(async () => {
    t = await createTestApp();
    demo = await seedClub(t.prisma);
  });
  afterAll(() => t.close());

  it('administrator and head coach see the whole club with the coach level', async () => {
    for (const login of [ADMIN.login, demo.headCoach.login]) {
      const agent = await signIn(t, login, login === ADMIN.login ? ADMIN.password : undefined);
      const res = await agent.get('/api/v1/rating?period=week');
      expect(res.status).toBe(200);
      const body = res.body as RatingResponse;
      expect(body.to).toBe(TODAY);
      expect(body.participants).toHaveLength(13);
      expect(body.participants.every((p) => p.role === 'MEMBER')).toBe(true);
      expect(body.everyone).toHaveLength(16);
      expect(body.captains).toHaveLength(3);
      expect(body.teams).toHaveLength(3);
      expect(body.coaches).toHaveLength(2);
      expect(body.participants[0]!.rank).toBe(1);
    }
  });

  it('a coach sees only own teams and gets no coach level', async () => {
    const coach = await signIn(t, demo.coaches[0]!.login);
    const body = (await coach.get('/api/v1/rating?period=month')).body as RatingResponse;
    const ownTeams = [demo.teams[0]!.id, demo.teams[1]!.id];
    expect(body.teams.map((x) => x.id).sort()).toEqual([...ownTeams].sort());
    expect(body.participants.every((p) => p.teamId && ownTeams.includes(p.teamId))).toBe(true);
    expect(body.captains).toHaveLength(2);
    expect(body.coaches).toBeNull();
  });

  it('a captain sees only the own team', async () => {
    const captain = await signIn(t, demo.teams[2]!.captain.login);
    const body = (await captain.get('/api/v1/rating?period=week')).body as RatingResponse;
    expect(body.teams.map((x) => x.id)).toEqual([demo.teams[2]!.id]);
    expect(body.participants.every((p) => p.teamId === demo.teams[2]!.id)).toBe(true);
    expect(body.coaches).toBeNull();
  });

  it('a member sees only their own result', async () => {
    const me = demo.teams[0]!.members[0]!;
    const member = await signIn(t, me.login);
    const body = (await member.get('/api/v1/rating?period=week')).body as RatingResponse;
    expect(body.participants.map((p) => p.id)).toEqual([me.id]);
    expect(body.captains).toEqual([]);
    expect(body.teams).toEqual([]);
    expect(body.coaches).toBeNull();
  });

  it('an inspector has no access', async () => {
    const inspector = await signIn(t, demo.inspector.login);
    expect((await inspector.get('/api/v1/rating')).status).toBe(403);
  });

  it('the day period counts one day and numbers add up', async () => {
    const admin = await signIn(t, ADMIN.login, ADMIN.password);
    const body = (await admin.get(`/api/v1/rating?period=day&date=${TODAY}`))
      .body as RatingResponse;
    expect(body.from).toBe(TODAY);
    expect(body.everyone.every((p) => p.days === 1)).toBe(true);
    const sum = body.everyone.reduce((s, p) => s + p.totalPoints, 0);
    expect(body.summary.totalPoints).toBe(sum);
    expect(body.trend).toHaveLength(1);
    expect(body.trend[0]!.totalPoints).toBe(sum);
  });

  it('the captain final score follows the club formula and its weight', async () => {
    const admin = await signIn(t, ADMIN.login, ADMIN.password);
    const team = demo.teams[0]!;
    const category = await t.prisma.cleanlinessCategory.findFirst({ where: { isActive: true } });
    const inspector = await t.prisma.user.findUnique({ where: { id: demo.inspector.id } });
    const check = await t.prisma.cleanlinessCheck.create({
      data: {
        teamId: team.id,
        date: new Date(`${TODAY}T00:00:00Z`),
        captainId: team.captain.id,
        inspectorId: inspector!.id,
      },
    });
    await t.prisma.cleanlinessScore.create({
      data: {
        checkId: check.id,
        categoryId: category!.id,
        score: 1,
        maxScoreSnapshot: 2,
      },
    });

    const settings = (await admin.get('/api/v1/admin/settings')).body;
    for (const weight of [100, 70, 0]) {
      const put = await admin
        .put('/api/v1/admin/settings')
        .send({ ...settings, ratingTeamWeight: weight });
      expect(put.status).toBe(200);
      const body = (await admin.get('/api/v1/rating?period=day')).body as RatingResponse;
      const captain = body.captains.find((c) => c.id === team.captain.id)!;
      expect(captain.inspectorPercent).toBe(50);
      expect(captain.finalScore).toBe(
        Math.round((weight * captain.teamPercent + (100 - weight) * 50) / 100),
      );
      // a team without grades keeps its team result
      const other = body.captains.find((c) => c.id === demo.teams[1]!.captain.id)!;
      expect(other.inspectorPercent).toBeNull();
      expect(other.finalScore).toBe(other.teamPercent);
    }
  });
});
