import { type DemoSeedResult } from '@club/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, seedClub, signIn, type TestApp } from './helpers';

describe('people: search and diary history', () => {
  let t: TestApp;
  let demo: DemoSeedResult;

  beforeAll(async () => {
    t = await createTestApp();
    demo = await seedClub(t.prisma);
  });
  afterAll(() => t.close());

  it('head coach finds anyone by name, login or team', async () => {
    const head = await signIn(t, demo.headCoach.login);
    const byName = await head.get('/api/v1/people?q=Бакиров');
    expect(byName.body.people.map((p: { id: string }) => p.id)).toEqual([demo.coaches[0]!.id]);

    const byTeam = await head.get(`/api/v1/people?q=${encodeURIComponent('Команда 3')}`);
    const ids = byTeam.body.people.map((p: { id: string }) => p.id);
    const team3 = demo.teams[2]!;
    for (const id of [team3.captain.id, ...team3.members.map((m) => m.id)]) {
      expect(ids).toContain(id);
    }
    expect(byTeam.body.teams.map((x: { name: string }) => x.name)).toEqual(['Команда 3']);

    const member = demo.teams[0]!.members[0]!;
    const byLogin = await head.get(`/api/v1/people?q=${member.login}`);
    expect(byLogin.body.people[0]).toMatchObject({ id: member.id, role: 'MEMBER' });
  });

  it('coach finds and opens only own captains and their members', async () => {
    const coach = await signIn(t, demo.coaches[1]!.login);
    const res = await coach.get(`/api/v1/people?q=${encodeURIComponent('Команда')}`);
    expect(res.body.teams.map((x: { name: string }) => x.name)).toEqual(['Команда 3']);
    expect(
      res.body.people.every((p: { team: { id: string } }) => p.team.id === demo.teams[2]!.id),
    ).toBe(true);

    const own = demo.teams[2]!.captain;
    expect((await coach.get(`/api/v1/people/${own.id}`)).body).toMatchObject({ role: 'CAPTAIN' });
    const range = await coach.get(`/api/v1/people/${own.id}/range?from=2026-10-03&to=2026-10-10`);
    expect(range.status).toBe(200);
    expect(range.body.days.length).toBeGreaterThan(0);
    const week = await coach.get(`/api/v1/people/${own.id}/week/2026-10-07`);
    expect(week.body.days).toHaveLength(7);
    expect(week.body.days.every((d: { editable: boolean }) => !d.editable)).toBe(true);

    const other = demo.teams[0]!.members[0]!;
    expect((await coach.get(`/api/v1/people/${other.id}`)).status).toBe(404);
    expect((await coach.get(`/api/v1/people/${demo.headCoach.id}/week/2026-10-07`)).status).toBe(
      404,
    );
  });

  it('is closed to members, captains and the inspector', async () => {
    for (const login of [
      demo.teams[0]!.members[0]!.login,
      demo.teams[0]!.captain.login,
      demo.inspector.login,
    ]) {
      const agent = await signIn(t, login);
      expect((await agent.get('/api/v1/people?q=a')).status).toBe(403);
    }
  });
});
