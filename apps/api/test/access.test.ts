import { type DemoSeedResult } from '@club/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, createTestApp, seedClub, signIn, type TestApp } from './helpers';

const TODAY = '2026-10-10';

describe('roles and scope', () => {
  let t: TestApp;
  let demo: DemoSeedResult;

  beforeAll(async () => {
    t = await createTestApp();
    demo = await seedClub(t.prisma);
  });
  afterAll(() => t.close());

  it('member: own diary only, no captain screens', async () => {
    const member = demo.teams[0]!.members[1]!;
    const agent = await signIn(t, member.login);

    const own = await agent.get(`/api/v1/daily/${TODAY}`);
    expect(own.status).toBe(200);
    expect(own.body.user.id).toBe(member.id);
    expect(own.body.editable).toBe(true);

    expect((await agent.get('/api/v1/team')).status).toBe(403);
    const other = demo.teams[0]!.members[0]!;
    expect((await agent.get(`/api/v1/team/members/${other.id}/daily/${TODAY}`)).status).toBe(403);
  });

  it('captain: own team only; another team answers 404', async () => {
    const [teamA, teamB] = demo.teams;
    const agent = await signIn(t, teamA!.captain.login);

    const team = await agent.get('/api/v1/team');
    expect(team.status).toBe(200);
    expect(team.body.team.id).toBe(teamA!.id);
    expect(team.body.members).toHaveLength(6);
    expect(team.body.members[0].isCaptain).toBe(true);
    expect(team.body.members[0].last7).toHaveLength(7);

    const mine = teamA!.members[2]!;
    expect((await agent.get(`/api/v1/team/members/${mine.id}/daily/${TODAY}`)).status).toBe(200);

    for (const stranger of [teamB!.members[0]!, teamB!.captain, demo.coaches[0]!]) {
      const res = await agent.get(`/api/v1/team/members/${stranger.id}/daily/${TODAY}`);
      expect(res.status).toBe(404);
      expect(res.body.code).toBe('NOT_FOUND');
    }
    expect((await agent.get(`/api/v1/team/members/not-an-id/daily/${TODAY}`)).status).toBe(404);
  });

  it('coach and head coach keep no diary by default', async () => {
    for (const login of [demo.coaches[0]!.login, demo.headCoach.login]) {
      const agent = await signIn(t, login);
      expect((await agent.get(`/api/v1/daily/${TODAY}`)).status).toBe(403);
      expect((await agent.get('/api/v1/team')).status).toBe(403);
    }
  });

  it('administrator keeps no diary and is not a captain', async () => {
    const agent = await signIn(t, ADMIN.login, ADMIN.password);
    const me = await agent.get('/api/v1/me');
    expect(me.body.user.role).toBe('ADMIN');
    expect((await agent.get(`/api/v1/daily/${TODAY}`)).status).toBe(403);
    expect((await agent.get('/api/v1/team')).status).toBe(403);
  });

  it('dictionaries are open to everyone signed in', async () => {
    const agent = await signIn(t, demo.teams[2]!.members[0]!.login);
    const exercises = await agent.get('/api/v1/exercises');
    expect(exercises.status).toBe(200);
    expect(exercises.body).toHaveLength(13);
    expect(exercises.body[0]).toMatchObject({ code: 'К-К', minValue: 20, pointsPerUnit: 5 });
    const items = await agent.get('/api/v1/plan-items');
    expect(items.body).toHaveLength(15);
  });
});
