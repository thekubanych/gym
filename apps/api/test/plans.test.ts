import { type DemoSeedResult } from '@club/db';
import { type PlanDto, type PlanItemDto } from '@club/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, createTestApp, seedClub, signIn, type TestApp } from './helpers';

const WEEK = '2026-10-07'; // the week of 2026-10-10 (Thursday)
const TODAY = '2026-10-10';

describe('weekly plan', () => {
  let t: TestApp;
  let demo: DemoSeedResult;
  let items: PlanItemDto[];

  const daily = () => items.filter((i) => i.block === 'DAILY_CHECK');
  const counters = () => items.filter((i) => i.block === 'WEEKLY_COUNT');
  const results = () => items.filter((i) => i.block === 'WEEKLY_RESULT');

  beforeAll(async () => {
    t = await createTestApp();
    demo = await seedClub(t.prisma);
    const agent = await signIn(t, demo.teams[0]!.members[0]!.login);
    items = (await agent.get('/api/v1/plan-items')).body;
  });
  afterAll(() => t.close());

  it('member reads the plan of the own team only', async () => {
    const team = demo.teams[1]!;
    const agent = await signIn(t, team.members[0]!.login);
    const res = await agent.get(`/api/v1/plans/${WEEK}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ team: { id: team.id }, weekStart: WEEK, editable: false });
    expect(res.body.dates).toHaveLength(7);
    expect(res.body.items).toHaveLength(15);
    // The sheet of the current week was created when first opened.
    expect(await t.prisma.weeklyPlan.count({ where: { teamId: team.id } })).toBe(1);

    const write = await agent
      .put(`/api/v1/plans/${WEEK}`)
      .send({ checks: [{ planItemId: daily()[0]!.id, date: TODAY, done: true }] });
    expect(write.status).toBe(403);

    const other = await agent.get(`/api/v1/plans/${WEEK}?teamId=${demo.teams[0]!.id}`);
    expect(other.status).toBe(404);
  });

  it('captain marks today: done, not done and not marked are different', async () => {
    const team = demo.teams[1]!;
    const captain = await signIn(t, team.captain.login);
    const [a, b] = daily();

    const res = await captain.put(`/api/v1/plans/${WEEK}`).send({
      checks: [
        { planItemId: a!.id, date: TODAY, done: true },
        { planItemId: b!.id, date: TODAY, done: false },
      ],
    });
    expect(res.status).toBe(200);
    const plan = res.body as PlanDto;
    expect(plan.editable).toBe(true);
    expect(plan.checks).toEqual(
      expect.arrayContaining([
        { planItemId: a!.id, date: TODAY, done: true },
        { planItemId: b!.id, date: TODAY, done: false },
      ]),
    );

    const cleared = await captain
      .put(`/api/v1/plans/${WEEK}`)
      .send({ checks: [{ planItemId: a!.id, date: TODAY, done: null }] });
    expect(cleared.body.checks).toEqual([{ planItemId: b!.id, date: TODAY, done: false }]);
  });

  it('captain fills counters and results of the week', async () => {
    const captain = await signIn(t, demo.teams[1]!.captain.login);
    const res = await captain.put(`/api/v1/plans/${WEEK}`).send({
      values: [
        { planItemId: counters()[0]!.id, count: 4 },
        { planItemId: results()[0]!.id, text: 'Жакшы өттү' },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body.values).toEqual(
      expect.arrayContaining([
        { planItemId: counters()[0]!.id, count: 4, text: null },
        { planItemId: results()[0]!.id, count: null, text: 'Жакшы өттү' },
      ]),
    );

    const tooLong = await captain
      .put(`/api/v1/plans/${WEEK}`)
      .send({ values: [{ planItemId: results()[1]!.id, text: 'x'.repeat(61) }] });
    expect(tooLong.status).toBe(400);

    const wrongBlock = await captain
      .put(`/api/v1/plans/${WEEK}`)
      .send({ checks: [{ planItemId: counters()[0]!.id, date: TODAY, done: true }] });
    expect(wrongBlock.body.code).toBe('UNKNOWN_PLAN_ITEM');
  });

  it('captain edits the current and the previous week; later days and older weeks are closed', async () => {
    const captain = await signIn(t, demo.teams[1]!.captain.login);
    const item = daily()[2]!.id;

    const future = await captain
      .put(`/api/v1/plans/${WEEK}`)
      .send({ checks: [{ planItemId: item, date: '2026-10-11', done: true }] });
    expect(future.body.code).toBe('DATE_IN_FUTURE');

    const outside = await captain
      .put(`/api/v1/plans/${WEEK}`)
      .send({ checks: [{ planItemId: item, date: '2026-10-14', done: true }] });
    expect(outside.status).toBe(400);

    const previous = await captain
      .put('/api/v1/plans/2026-09-30')
      .send({ checks: [{ planItemId: item, date: '2026-10-02', done: true }] });
    expect(previous.status).toBe(200);

    const old = await captain
      .put('/api/v1/plans/2026-09-23')
      .send({ checks: [{ planItemId: item, date: '2026-09-25', done: true }] });
    expect(old.status).toBe(403);
    expect(old.body.code).toBe('WEEK_CLOSED');
    const readOld = await captain.get('/api/v1/plans/2026-09-23');
    expect(readOld.body.editable).toBe(false);

    expect((await captain.get('/api/v1/plans/2026-10-08')).status).toBe(400);
  });

  it('coach reads plans of own teams; others answer 404', async () => {
    const coach = await signIn(t, demo.coaches[1]!.login); // leads team 3 only
    const own = demo.teams[2]!;
    expect((await coach.get(`/api/v1/plans/${WEEK}?teamId=${own.id}`)).status).toBe(200);
    expect((await coach.get(`/api/v1/plans/${WEEK}?teamId=${demo.teams[0]!.id}`)).status).toBe(404);
    expect((await coach.get(`/api/v1/plans/${WEEK}`)).status).toBe(400);
    const teams = await coach.get('/api/v1/plans/teams');
    expect(teams.body.map((x: { id: string }) => x.id)).toEqual([own.id]);
    const write = await coach
      .put(`/api/v1/plans/${WEEK}?teamId=${own.id}`)
      .send({ checks: [{ planItemId: daily()[0]!.id, date: TODAY, done: true }] });
    expect(write.status).toBe(403);
  });

  it('head coach and administrator see every team; the administrator may edit', async () => {
    const head = await signIn(t, demo.headCoach.login);
    expect((await head.get('/api/v1/plans/teams')).body).toHaveLength(3);
    const admin = await signIn(t, ADMIN.login, ADMIN.password);
    const res = await admin
      .put(`/api/v1/plans/${WEEK}?teamId=${demo.teams[2]!.id}`)
      .send({ checks: [{ planItemId: daily()[0]!.id, date: TODAY, done: true }] });
    expect(res.status).toBe(200);
  });

  it('the administrator fills the plan of any past day, long after the captain cannot', async () => {
    const long = '2026-09-09'; // a Wednesday, weeks before the captain's edit window
    const captain = await signIn(t, demo.teams[0]!.captain.login);
    const closed = await captain
      .put(`/api/v1/plans/${long}`)
      .send({ checks: [{ planItemId: daily()[0]!.id, date: '2026-09-10', done: true }] });
    expect(closed.status).toBe(403);
    const admin = await signIn(t, ADMIN.login, ADMIN.password);
    const res = await admin
      .put(`/api/v1/plans/${long}?teamId=${demo.teams[0]!.id}`)
      .send({ checks: [{ planItemId: daily()[0]!.id, date: '2026-09-10', done: true }] });
    expect(res.status).toBe(200);
    expect(res.body.editable).toBe(true);
  });
});
