import { type DemoSeedResult } from '@club/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, createTestApp, seedClub, signIn, type TestApp } from './helpers';

/**
 * Strict isolation of the branches of the club, checked on the API itself with manipulated ids:
 * trainer vs trainer, captain vs captain of the same trainer, member vs member, inspector.
 * "Denied" means 401/403/404 and never a 2xx with the data of somebody else.
 */
describe('isolation of branches (RBAC on the API)', () => {
  let t: TestApp;
  let demo: DemoSeedResult;
  const WEEK = '2026-10-07';
  const DAY = '2026-10-10';

  beforeAll(async () => {
    t = await createTestApp();
    demo = await seedClub(t.prisma);
  });
  afterAll(() => t.close());

  const denied = (status: number) => [401, 403, 404].includes(status);
  const idsOf = (team: DemoSeedResult['teams'][number]) => [
    team.id,
    team.captain.id,
    team.captain.login,
    ...team.members.flatMap((m) => [m.id, m.login]),
  ];
  const expectNoLeak = (body: unknown, forbidden: string[]) => {
    const text = JSON.stringify(body);
    for (const x of forbidden) expect(text, `leaked ${x}`).not.toContain(x);
  };

  // team 0 and 1 belong to trainer 0; team 2 belongs to trainer 1
  const t0 = () => demo.teams[0]!;
  const t1 = () => demo.teams[1]!;
  const t2 = () => demo.teams[2]!;

  describe('trainer 0 against the branch of trainer 1', () => {
    it('cannot open any person, day or week of the other branch', async () => {
      const coach = await signIn(t, demo.coaches[0]!.login);
      for (const person of [t2().captain, ...t2().members]) {
        for (const url of [
          `/api/v1/people/${person.id}`,
          `/api/v1/people/${person.id}/range?from=${WEEK}&to=${DAY}`,
          `/api/v1/people/${person.id}/week/${WEEK}`,
        ]) {
          const res = await coach.get(url);
          expect(denied(res.status), `${url} -> ${res.status}`).toBe(true);
        }
      }
      expect(denied((await coach.get(`/api/v1/people/${demo.coaches[1]!.id}`)).status)).toBe(true);
    });

    it('does not see the other branch in any list', async () => {
      const coach = await signIn(t, demo.coaches[0]!.login);
      const foreign = [...idsOf(t2()), demo.coaches[1]!.id, demo.coaches[1]!.login];
      for (const url of [
        '/api/v1/overview',
        '/api/v1/rating?period=month',
        '/api/v1/rating?period=day&date=2026-10-10',
        '/api/v1/manage/users',
        '/api/v1/plans/teams',
        '/api/v1/notices/audience',
        `/api/v1/cleanliness?weekStart=${WEEK}`,
        `/api/v1/people?q=${t2().captain.login}`,
        `/api/v1/people?q=${t2().members[0]!.login}`,
        `/api/v1/people?q=${demo.coaches[1]!.login}`,
      ]) {
        const res = await coach.get(url);
        expect(res.status, url).toBe(200);
        expectNoLeak(res.body, foreign);
      }
    });

    it('cannot ask for the other branch by team, coach or plan', async () => {
      const coach = await signIn(t, demo.coaches[0]!.login);
      for (const url of [
        `/api/v1/overview?teamId=${t2().id}`,
        `/api/v1/overview?coachId=${demo.coaches[1]!.id}`,
        `/api/v1/plans/${WEEK}?teamId=${t2().id}`,
      ]) {
        const res = await coach.get(url);
        expect(denied(res.status), `${url} -> ${res.status}`).toBe(true);
      }
      const item = await t.prisma.planItem.findFirstOrThrow();
      const put = await coach
        .put(`/api/v1/plans/${WEEK}?teamId=${t2().id}`)
        .send({ checks: [{ planItemId: item.id, date: DAY, done: true }] });
      expect(denied(put.status)).toBe(true);
    });

    it('cannot write, delete, reset or move anybody of the other branch', async () => {
      const coach = await signIn(t, demo.coaches[0]!.login);
      for (const target of [t2().captain, ...t2().members, demo.coaches[1]!, demo.headCoach]) {
        expect(denied((await coach.delete(`/api/v1/manage/users/${target.id}`)).status)).toBe(true);
        expect(
          denied(
            (await coach.post(`/api/v1/manage/users/${target.id}/reset-password`).send({})).status,
          ),
        ).toBe(true);
        expect(
          denied(
            (
              await coach
                .post(`/api/v1/manage/users/${target.id}/assign`)
                .send({ captainId: t0().captain.id })
            ).status,
          ),
        ).toBe(true);
      }
      expect(
        await t.prisma.user.count({ where: { id: { in: t2().members.map((m) => m.id) } } }),
      ).toBe(t2().members.length);
      // a member of the other branch cannot be created into, nor taken over via a team id
      const into = await coach
        .post('/api/v1/manage/users')
        .send({ firstName: 'А', lastName: 'Б', role: 'MEMBER', teamId: t2().id });
      expect(denied(into.status)).toBe(true);
    });

    it('cannot message the other branch', async () => {
      const coach = await signIn(t, demo.coaches[0]!.login);
      const people = await coach
        .post('/api/v1/notices')
        .send({ audience: 'people', userIds: [t2().members[0]!.id], body: 'x' });
      expect(people.status).toBeGreaterThanOrEqual(400);
      const teams = await coach
        .post('/api/v1/notices')
        .send({ audience: 'teams', teamIds: [t2().id], body: 'x' });
      expect(teams.status).toBeGreaterThanOrEqual(400);
    });

    it(
      'has no access to the administration and does not see the other coaches' + ' as a list',
      async () => {
        const coach = await signIn(t, demo.coaches[0]!.login);
        for (const url of [
          '/api/v1/admin/users',
          '/api/v1/admin/structure',
          '/api/v1/admin/teams',
        ]) {
          expect(denied((await coach.get(url)).status), url).toBe(true);
        }
        const rating = await coach.get('/api/v1/rating?period=month');
        expect(rating.body.coaches).toBeNull();
      },
    );
  });

  describe('trainer 1 against the branch of trainer 0 (the other direction)', () => {
    it('sees nothing of teams 0 and 1', async () => {
      const coach = await signIn(t, demo.coaches[1]!.login);
      const foreign = [...idsOf(t0()), ...idsOf(t1()), demo.coaches[0]!.id, demo.coaches[0]!.login];
      for (const url of [
        '/api/v1/overview',
        '/api/v1/rating?period=month',
        '/api/v1/manage/users',
        '/api/v1/notices/audience',
        `/api/v1/people?q=${t0().captain.login}`,
        `/api/v1/people?q=${t1().members[0]!.login}`,
      ]) {
        const res = await coach.get(url);
        expect(res.status, url).toBe(200);
        expectNoLeak(res.body, foreign);
      }
      for (const person of [t0().captain, t1().captain, ...t0().members, ...t1().members]) {
        expect(denied((await coach.get(`/api/v1/people/${person.id}`)).status)).toBe(true);
        expect(denied((await coach.delete(`/api/v1/manage/users/${person.id}`)).status)).toBe(true);
      }
    });
  });

  describe('captain against another captain of the same trainer', () => {
    it('cannot reach the members or the table of the other team', async () => {
      const captain = await signIn(t, t0().captain.login);
      for (const person of [t1().captain, ...t1().members]) {
        for (const url of [
          `/api/v1/team/members/${person.id}/week/${WEEK}`,
          `/api/v1/team/members/${person.id}/daily/${DAY}`,
        ]) {
          const res = await captain.get(url);
          expect(denied(res.status), `${url} -> ${res.status}`).toBe(true);
        }
        const put = await captain
          .put(`/api/v1/team/members/${person.id}/daily/${DAY}`)
          .send({ values: [] });
        expect(denied(put.status)).toBe(true);
        expect(denied((await captain.delete(`/api/v1/team/members/${person.id}`)).status)).toBe(
          true,
        );
        expect(
          denied(
            (await captain.post(`/api/v1/team/members/${person.id}/reset-password`).send({}))
              .status,
          ),
        ).toBe(true);
      }
      expect(
        await t.prisma.user.count({ where: { id: { in: t1().members.map((m) => m.id) } } }),
      ).toBe(t1().members.length);
    });

    it('sees only the own team in the team screen, the rating and the cleanliness list', async () => {
      const captain = await signIn(t, t0().captain.login);
      const foreign = [...idsOf(t1()), ...idsOf(t2())].filter((x) => !idsOf(t0()).includes(x));
      for (const url of [
        '/api/v1/team',
        '/api/v1/rating?period=month',
        `/api/v1/cleanliness?weekStart=${WEEK}`,
        '/api/v1/plans/teams',
      ]) {
        const res = await captain.get(url);
        expect(res.status, url).toBe(200);
        expectNoLeak(res.body, foreign);
      }
      const plan = await captain.get(`/api/v1/plans/${WEEK}?teamId=${t1().id}`);
      expect(denied(plan.status)).toBe(true);
    });

    it('has no trainer or administrator functions', async () => {
      const captain = await signIn(t, t0().captain.login);
      for (const url of [
        '/api/v1/manage/users',
        '/api/v1/overview',
        `/api/v1/people/${t0().members[0]!.id}`,
        '/api/v1/admin/users',
        '/api/v1/notices/audience',
      ]) {
        expect(denied((await captain.get(url)).status), url).toBe(true);
      }
      const post = await captain
        .post('/api/v1/manage/users')
        .send({ firstName: 'А', lastName: 'Б', role: 'COACH' });
      expect(denied(post.status)).toBe(true);
      const assign = await captain
        .post(`/api/v1/manage/users/${t0().members[0]!.id}/assign`)
        .send({ captainId: t1().captain.id });
      expect(denied(assign.status)).toBe(true);
    });
  });

  describe('participant', () => {
    it('sees only own data and nobody else', async () => {
      const me = t0().members[0]!;
      const mate = t0().members[1]!;
      const other = t2().members[0]!;
      const member = await signIn(t, me.login);
      for (const person of [mate, other, t0().captain]) {
        for (const url of [
          `/api/v1/people/${person.id}`,
          `/api/v1/people/${person.id}/week/${WEEK}`,
          `/api/v1/team/members/${person.id}/week/${WEEK}`,
          `/api/v1/team/members/${person.id}/daily/${DAY}`,
        ]) {
          expect(denied((await member.get(url)).status), url).toBe(true);
        }
        expect(denied((await member.delete(`/api/v1/team/members/${person.id}`)).status)).toBe(
          true,
        );
        expect(denied((await member.delete(`/api/v1/manage/users/${person.id}`)).status)).toBe(
          true,
        );
      }
      const rating = await member.get('/api/v1/rating?period=month');
      expectNoLeak(rating.body, [mate.id, mate.login, other.id, t0().captain.id]);
      expect(rating.body.participants.map((p: { id: string }) => p.id)).toEqual([me.id]);
      for (const url of [
        '/api/v1/team',
        '/api/v1/overview',
        '/api/v1/manage/users',
        '/api/v1/admin/users',
        '/api/v1/reports/export?period=week',
        `/api/v1/cleanliness?weekStart=${WEEK}`,
        '/api/v1/notices/audience',
      ]) {
        expect(denied((await member.get(url)).status), url).toBe(true);
      }
    });

    it('cannot change own captain or trainer, or create users', async () => {
      const member = await signIn(t, t0().members[0]!.login);
      const id = t0().members[0]!.id;
      expect(
        denied(
          (
            await member
              .post(`/api/v1/manage/users/${id}/assign`)
              .send({ captainId: t1().captain.id })
          ).status,
        ),
      ).toBe(true);
      expect(
        denied((await member.patch(`/api/v1/admin/users/${id}`).send({ teamId: t1().id })).status),
      ).toBe(true);
      expect(
        denied(
          (await member.post('/api/v1/team/members').send({ firstName: 'А', lastName: 'Б' }))
            .status,
        ),
      ).toBe(true);
      const row = await t.prisma.user.findUnique({ where: { id } });
      expect(row?.teamId).toBe(t0().id);
    });
  });

  describe('inspector', () => {
    it('manages nobody and sees no people', async () => {
      const inspector = await signIn(t, demo.inspector.login);
      for (const url of [
        '/api/v1/manage/users',
        '/api/v1/rating',
        '/api/v1/overview',
        '/api/v1/people?q=a',
        '/api/v1/team',
        '/api/v1/admin/users',
        '/api/v1/reports/export?period=week',
        '/api/v1/notices/audience',
      ]) {
        expect(denied((await inspector.get(url)).status), url).toBe(true);
      }
      const post = await inspector
        .post('/api/v1/manage/users')
        .send({ firstName: 'А', lastName: 'Б', role: 'MEMBER', teamId: t0().id });
      expect(denied(post.status)).toBe(true);
    });
  });

  describe('head coach', () => {
    it('sees every branch but not the administration', async () => {
      const head = await signIn(t, demo.headCoach.login);
      for (const person of [t0().captain, t1().members[0]!, t2().members[0]!, t2().captain]) {
        expect((await head.get(`/api/v1/people/${person.id}`)).status).toBe(200);
      }
      const rating = await head.get('/api/v1/rating?period=month');
      expect(rating.body.coaches).toHaveLength(2);
      expect(rating.body.teams).toHaveLength(3);
      expect(denied((await head.get('/api/v1/admin/users')).status)).toBe(true);
    });
  });

  describe('without signing in', () => {
    it('everything is closed', async () => {
      const urls = [
        '/api/v1/me',
        '/api/v1/team',
        '/api/v1/overview',
        '/api/v1/rating',
        '/api/v1/manage/users',
        '/api/v1/people?q=a',
        '/api/v1/admin/users',
        `/api/v1/people/${t0().members[0]!.id}`,
        '/api/v1/reports/export?period=week',
      ];
      for (const url of urls) {
        expect((await t.http().get(url)).status, url).toBe(401);
      }
      expect((await t.http().post('/api/v1/manage/users').send({})).status).toBe(401);
      expect((await t.http().delete(`/api/v1/manage/users/${t2().captain.id}`)).status).toBe(401);
    });
  });

  it('the administrator keeps full access (control)', async () => {
    const admin = await signIn(t, ADMIN.login, ADMIN.password);
    expect((await admin.get('/api/v1/admin/users')).status).toBe(200);
    expect((await admin.get('/api/v1/rating?period=month')).body.participants).toHaveLength(13);
  });
});
