import { type DemoSeedResult } from '@club/db';
import { type CleanlinessCategoryDto } from '@club/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ADMIN, createTestApp, seedClub, signIn, type TestApp } from './helpers';

const WEEK = '2026-10-07';
const TODAY = '2026-10-08';
const keys = { p256dh: 'BPublicKeyOfTheDevice', auth: 'authSecret' };

describe('cleanliness', () => {
  let t: TestApp;
  let demo: DemoSeedResult;
  let categories: CleanlinessCategoryDto[];

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());
  beforeEach(async () => {
    demo = await seedClub(t.prisma);
    t.push.sent = [];
    const admin = await signIn(t, ADMIN.login, ADMIN.password);
    categories = (await admin.get('/api/v1/admin/cleanliness-categories')).body;
  });

  const full = () => categories.map((c) => ({ categoryId: c.id, score: c.maxScore }));

  it('inspector scores a team; the grade goes to the captain and everyone above sees it', async () => {
    const team = demo.teams[1]!;
    const captain = await signIn(t, team.captain.login);
    await captain
      .post('/api/v1/push/subscriptions')
      .send({ endpoint: 'https://push.example.test/c', keys, locale: 'ru' });

    const inspector = await signIn(t, demo.inspector.login);
    const board = await inspector.get(`/api/v1/cleanliness?weekStart=${WEEK}`);
    expect(board.body.dates).toHaveLength(7);
    // Any day up to today may be scored; the future is closed.
    expect(board.body.editableDates).toEqual([
      '2026-10-07',
      '2026-10-08',
      '2026-10-09',
      '2026-10-10',
    ]);
    expect(board.body.teams).toHaveLength(3);

    const scores = [
      { categoryId: categories[0]!.id, score: 4 },
      { categoryId: categories[1]!.id, score: 5 },
      { categoryId: categories[2]!.id, score: 7 },
    ];
    const res = await inspector
      .put(`/api/v1/cleanliness/${team.id}/${TODAY}`)
      .send({ scores, comment: '  Коридор не подметен  ' });
    expect(res.status).toBe(200);
    expect(res.body.check).toMatchObject({
      total: 16,
      max: 20,
      captain: { id: team.captain.id },
      inspector: { id: demo.inspector.id },
      comment: 'Коридор не подметен',
    });
    expect(t.push.sent).toHaveLength(1);
    expect(t.push.sent[0]!.payload.body).toBe('Тазалык: Команда 2 — 16/20');

    // The own captain, the coach of that team and the head coach see the result; nobody edits.
    // Another captain and a coach of another branch do not see it at all.
    for (const login of [team.captain.login, demo.coaches[0]!.login, demo.headCoach.login]) {
      const agent = await signIn(t, login);
      const week = await agent.get(`/api/v1/cleanliness?weekStart=${WEEK}`);
      expect(week.status).toBe(200);
      expect(week.body.checks).toHaveLength(1);
      expect(week.body.checks[0]).toMatchObject({ teamId: team.id, total: 16 });
      expect(week.body.editableDates).toEqual([]);
      expect(
        (await agent.put(`/api/v1/cleanliness/${team.id}/${TODAY}`).send({ scores })).status,
      ).toBe(403);
    }

    for (const login of [demo.teams[0]!.captain.login, demo.coaches[1]!.login]) {
      const agent = await signIn(t, login);
      const week = await agent.get(`/api/v1/cleanliness?weekStart=${WEEK}`);
      expect(week.status).toBe(200);
      expect(week.body.checks).toEqual([]);
      expect(JSON.stringify(week.body.teams)).not.toContain(team.id);
    }

    // Members do not see the results.
    const member = await signIn(t, team.members[0]!.login);
    expect((await member.get('/api/v1/cleanliness')).status).toBe(403);
  });

  it('checks only on check days, never in the future, within the scale', async () => {
    const team = demo.teams[0]!;
    const inspector = await signIn(t, demo.inspector.login);
    const put = (date: string, scores: unknown) =>
      inspector.put(`/api/v1/cleanliness/${team.id}/${date}`).send({ scores });

    expect((await put('2026-10-12', full())).body.code).toBe('DATE_IN_FUTURE');
    expect((await put(TODAY, [{ categoryId: categories[0]!.id, score: 6 }])).body.code).toBe(
      'SCORE_OUT_OF_RANGE',
    );
    // Beyond the edit depth (current week + 1) the day is closed for the inspector.
    expect((await put('2026-09-24', full())).status).toBe(403);

    expect((await put('2026-10-05', full())).status).toBe(200);
    // An empty list removes the check.
    expect((await put('2026-10-05', [])).body).toEqual({ check: null });
    expect(await t.prisma.cleanlinessCheck.count()).toBe(0);
  });

  it('the inspector comment can be set, changed, and cleared on the same visit', async () => {
    const team = demo.teams[0]!;
    const inspector = await signIn(t, demo.inspector.login);
    const scores = [{ categoryId: categories[0]!.id, score: 3 }];
    const put = (comment: string | null | undefined) =>
      inspector.put(`/api/v1/cleanliness/${team.id}/${TODAY}`).send({ scores, comment });

    expect((await put('Обувь в коробке')).body.check.comment).toBe('Обувь в коробке');
    expect((await put('Исправили')).body.check.comment).toBe('Исправили');
    expect((await put(null)).body.check.comment).toBeNull();
    // Omitting the field clears it too: the client always resends the full visit.
    expect((await put(undefined)).body.check.comment).toBeNull();
  });

  it('administrator sets categories and the check days', async () => {
    const admin = await signIn(t, ADMIN.login, ADMIN.password);
    const created = await admin
      .post('/api/v1/admin/cleanliness-categories')
      .send({ label: 'К4', maxScore: 3 });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ label: 'К4', maxScore: 3, isActive: true });
    const off = await admin
      .patch(`/api/v1/admin/cleanliness-categories/${categories[0]!.id}`)
      .send({ isActive: false });
    expect(off.body.isActive).toBe(false);

    const settings = (await admin.get('/api/v1/admin/settings')).body;
    const saved = await admin
      .put('/api/v1/admin/settings')
      .send({ ...settings, cleanlinessDays: [3, 3, 1] });
    expect(saved.body.cleanlinessDays).toEqual([1, 3]);

    const inspector = await signIn(t, demo.inspector.login);
    const week = await inspector.get(`/api/v1/cleanliness?weekStart=${WEEK}`);
    expect(week.body.dates).toHaveLength(7);
    expect(week.body.categories.map((c: { label: string }) => c.label)).toEqual(['К2', 'К3', 'К4']);

    const inspectorOnAdmin = await inspector.get('/api/v1/admin/cleanliness-categories');
    expect(inspectorOnAdmin.status).toBe(403);
  });

  it('one visit per team per week: a second day in the same week is refused', async () => {
    const team = demo.teams[0]!;
    const inspector = await signIn(t, demo.inspector.login);
    const scores = [{ categoryId: categories[0]!.id, score: 3 }];
    const put = (date: string) =>
      inspector.put(`/api/v1/cleanliness/${team.id}/${date}`).send({ scores });
    expect((await put('2026-10-07')).status).toBe(200);
    expect((await put('2026-10-08')).body.code).toBe('WEEK_ALREADY_CHECKED');
    // The same visit can be changed, and the next week is a new visit.
    expect((await put('2026-10-07')).status).toBe(200);
    expect((await put('2026-10-05')).status).toBe(200);
  });

  it('the table of a house: captain, coach and head coach open it, others get 404', async () => {
    const team = demo.teams[1]!;
    const inspector = await signIn(t, demo.inspector.login);
    const scores = categories
      .filter((c) => c.isActive)
      .map((c) => ({ categoryId: c.id, score: 1 }));
    const put = await inspector.put(`/api/v1/cleanliness/${team.id}/${TODAY}`).send({ scores });
    expect(put.body).toMatchObject({ check: { teamId: team.id } });

    for (const login of [
      team.captain.login,
      demo.coaches[0]!.login,
      demo.headCoach.login,
      demo.inspector.login,
    ]) {
      const agent = await signIn(t, login);
      const res = await agent.get(`/api/v1/cleanliness/team/${team.id}?date=${TODAY}`);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ from: '2026-10-01', to: '2026-10-31' });
      expect(res.body.team.id).toBe(team.id);
      expect(res.body.checks).toHaveLength(1);
      expect(res.body.checks[0].scores).toHaveLength(scores.length);
    }
    // Another captain, a coach of another branch and a member do not see it.
    for (const login of [demo.teams[0]!.captain.login, demo.coaches[1]!.login]) {
      const agent = await signIn(t, login);
      expect((await agent.get(`/api/v1/cleanliness/team/${team.id}`)).status).toBe(404);
    }
    const member = await signIn(t, team.members[0]!.login);
    expect((await member.get(`/api/v1/cleanliness/team/${team.id}`)).status).toBe(403);
  });

  it('rooms: items carry a section and the standard list loads once', async () => {
    const admin = await signIn(t, ADMIN.login, ADMIN.password);
    const created = await admin
      .post('/api/v1/admin/cleanliness-categories')
      .send({ label: 'Эшик', section: 'Ашкана', maxScore: 5 });
    expect(created.body.section).toBe('Ашкана');
    const cleared = await admin
      .patch(`/api/v1/admin/cleanliness-categories/${created.body.id}`)
      .send({ section: null });
    expect(cleared.body.section).toBeNull();

    const first = await admin.post('/api/v1/admin/cleanliness-categories/preset');
    expect(first.status).toBe(201);
    expect(first.body.added).toBe(50); // all 50 items of the form: the item above lost its room
    const second = await admin.post('/api/v1/admin/cleanliness-categories/preset');
    expect(second.body).toEqual({ added: 0 });
    const list = (await admin.get('/api/v1/admin/cleanliness-categories')).body;
    expect(list.filter((c: { section: string | null }) => c.section === 'Ашкана')).not.toHaveLength(
      0,
    );

    const coach = await signIn(t, demo.coaches[0]!.login);
    expect((await coach.post('/api/v1/admin/cleanliness-categories/preset')).status).toBe(403);
  });

  it('scores go in halves: 0, 0.5, 1; other fractions are refused', async () => {
    const admin = await signIn(t, ADMIN.login, ADMIN.password);
    const cat = (
      await admin
        .post('/api/v1/admin/cleanliness-categories')
        .send({ label: 'Эшик', section: 'Ашкана', maxScore: 1 })
    ).body;
    const team = demo.teams[0]!;
    const inspector = await signIn(t, demo.inspector.login);
    const put = (score: number) =>
      inspector
        .put(`/api/v1/cleanliness/${team.id}/${TODAY}`)
        .send({ scores: [{ categoryId: cat.id, score }] });
    expect((await put(0.3)).status).toBe(400);
    const ok = await put(0.5);
    expect(ok.status).toBe(200);
    expect(ok.body.check).toMatchObject({ total: 0.5, max: 1 });
    expect((await put(2)).body.code).toBe('SCORE_OUT_OF_RANGE');

    const rating = (await admin.get('/api/v1/rating?period=week')).body;
    const row = rating.teams.find((x: { id: string }) => x.id === team.id);
    expect(row.inspectorScore).toEqual({ total: 0.5, max: 1 });
    expect(row.inspectorPercent).toBe(50);
  });
});
