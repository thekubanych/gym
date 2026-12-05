import { type DemoSeedResult } from '@club/db';
import { type ExerciseDto } from '@club/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ADMIN, createTestApp, DEFAULT_NOW, seedClub, signIn, type TestApp } from './helpers';

const TODAY = '2026-10-10'; // Saturday; the week started on Wednesday 2026-10-07
const YESTERDAY = '2026-10-09';

describe('daily diary', () => {
  let t: TestApp;
  let demo: DemoSeedResult;
  let exercises: ExerciseDto[];

  const minimums = () => exercises.map((e) => ({ exerciseId: e.id, value: e.minValue }));
  /** The demo already filled this week; start it empty (the minimum is weekly). */
  const clearWeek = async (userId: string) => {
    const where = {
      userId,
      date: { gte: new Date('2026-10-07T00:00:00Z'), lte: new Date('2026-10-13T00:00:00Z') },
    };
    await t.prisma.dailyEntry.deleteMany({ where: { dailyLog: where } });
    await t.prisma.dailyLog.deleteMany({ where });
  };

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());
  beforeEach(async () => {
    t.clock.set(DEFAULT_NOW);
    demo = await seedClub(t.prisma);
    const agent = await signIn(t, demo.teams[0]!.members[0]!.login);
    exercises = (await agent.get('/api/v1/exercises')).body;
  });

  it('member fills today: points and status come back from the server', async () => {
    const member = demo.teams[2]!.members[1]!;
    const agent = await signIn(t, member.login);
    await clearWeek(member.id);

    const first = await agent
      .put(`/api/v1/daily/${TODAY}`)
      .send({ values: [{ exerciseId: exercises[0]!.id, value: 10 }] });
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ status: 'BELOW_MIN', totalPoints: 50, minReachedCount: 0 });

    const full = await agent.put(`/api/v1/daily/${TODAY}`).send({ values: minimums() });
    expect(full.body).toMatchObject({ status: 'MIN_MET', totalPoints: 979, minReachedCount: 13 });
    expect(full.body.rows).toHaveLength(13);
    expect(full.body.enteredByOther).toBe(false);
  });

  it('the minimum is weekly: days of the week add up, and a past day changes the days after it', async () => {
    const member = demo.teams[2]!.members[1]!;
    const agent = await signIn(t, member.login);
    await clearWeek(member.id);
    const half = minimums().map((v) => ({ ...v, value: Math.ceil(v.value / 2) }));
    const rest = minimums().map((v) => ({ ...v, value: v.value - Math.ceil(v.value / 2) }));

    const today = await agent.put(`/api/v1/daily/${TODAY}`).send({ values: rest });
    expect(today.body.status).toBe('BELOW_MIN');
    const past = await agent.put(`/api/v1/daily/${YESTERDAY}`).send({ values: half });
    expect(past.body.status).toBe('BELOW_MIN');
    // Yesterday plus today reach every weekly minimum: today now carries "minimum met".
    const again = await agent.get(`/api/v1/daily/${TODAY}`);
    expect(again.body.status).toBe('MIN_MET');

    // A day with nothing entered stays "not filled", even in a week that is met.
    const empty = await agent.put(`/api/v1/daily/2026-10-08`).send({ values: [] });
    expect(empty.body.status).toBe('NOT_FILLED');
  });

  it('PUT is idempotent: sending the same set again changes nothing', async () => {
    const agent = await signIn(t, demo.teams[2]!.members[1]!.login);
    const a = await agent.put(`/api/v1/daily/${TODAY}`).send({ values: minimums() });
    const b = await agent.put(`/api/v1/daily/${TODAY}`).send({ values: minimums() });
    expect(b.body.totalPoints).toBe(a.body.totalPoints);
    expect(b.body.rows.map((r: { enteredAt: string }) => r.enteredAt)).toEqual(
      a.body.rows.map((r: { enteredAt: string }) => r.enteredAt),
    );
    const userId = demo.teams[2]!.members[1]!.id;
    expect(
      await t.prisma.dailyEntry.count({
        where: { dailyLog: { userId, date: new Date(`${TODAY}T00:00:00Z`) } },
      }),
    ).toBe(13);
  });

  it('rejects values out of range', async () => {
    const agent = await signIn(t, demo.teams[2]!.members[1]!.login);
    for (const value of [-1, 10000, 1.5]) {
      const res = await agent
        .put(`/api/v1/daily/${TODAY}`)
        .send({ values: [{ exerciseId: exercises[0]!.id, value }] });
      expect(res.status).toBe(400);
    }
  });

  it('member fills any day of the current week, but not earlier weeks or future days', async () => {
    const agent = await signIn(t, demo.teams[2]!.members[1]!.login);

    // Monday to today (Thursday) of this week are open to the member.
    const earlier = await agent.put(`/api/v1/daily/${YESTERDAY}`).send({ values: minimums() });
    expect(earlier.status).toBe(200);
    expect(earlier.body).toMatchObject({ editable: true, status: 'MIN_MET' });
    const monday = await agent.put('/api/v1/daily/2026-10-07').send({ values: minimums() });
    expect(monday.status).toBe(200);

    // Sunday of the previous week is closed.
    const lastWeek = await agent.put('/api/v1/daily/2026-10-06').send({ values: minimums() });
    expect(lastWeek.status).toBe(403);
    expect(lastWeek.body.code).toBe('DAY_CLOSED');
    const view = await agent.get('/api/v1/daily/2026-10-06');
    expect(view.status).toBe(200);
    expect(view.body.editable).toBe(false);

    const future = await agent.put('/api/v1/daily/2026-10-11').send({ values: minimums() });
    expect(future.body.code).toBe('DATE_IN_FUTURE');
  });

  it('returns the weekly table: seven days with what may be changed', async () => {
    const member = demo.teams[2]!.members[1]!;
    const agent = await signIn(t, member.login);
    const res = await agent.get('/api/v1/daily/week/2026-10-07');
    expect(res.status).toBe(200);
    expect(res.body.dates).toEqual([
      '2026-10-07',
      '2026-10-08',
      '2026-10-09',
      '2026-10-10',
      '2026-10-11',
      '2026-10-12',
      '2026-10-13',
    ]);
    expect(res.body.today).toBe(TODAY);
    expect(res.body.days.map((d: { editable: boolean }) => d.editable)).toEqual([
      true,
      true,
      true,
      true,
      false,
      false,
      false,
    ]);
    expect(res.body.days[0].rows).toHaveLength(13);

    const previous = await agent.get('/api/v1/daily/week/2026-09-30');
    expect(previous.body.days.every((d: { editable: boolean }) => !d.editable)).toBe(true);
    expect((await agent.get('/api/v1/daily/week/2026-10-08')).status).toBe(400);
  });

  it('captain sees the weekly table of a member within the edit depth only', async () => {
    const team = demo.teams[0]!;
    const captain = await signIn(t, team.captain.login);
    const member = team.members[1]!;

    const lastWeek = await captain.get(`/api/v1/team/members/${member.id}/week/2026-09-30`);
    expect(lastWeek.body.days.every((d: { editable: boolean }) => d.editable)).toBe(true);
    const older = await captain.get(`/api/v1/team/members/${member.id}/week/2026-09-23`);
    expect(older.body.days.every((d: { editable: boolean }) => !d.editable)).toBe(true);

    const stranger = demo.teams[1]!.members[0]!;
    expect((await captain.get(`/api/v1/team/members/${stranger.id}/week/2026-10-07`)).status).toBe(
      404,
    );
  });

  it('accepts an offline edit made before midnight on Tuesday for 3 hours into Wednesday', async () => {
    const lastDay = '2026-10-13';
    const changedAt = '2026-10-13T17:50:00Z'; // 23:50 on Tuesday in Bishkek
    t.clock.set('2026-10-13T19:30:00Z'); // 01:30 on Wednesday: Tuesday is in the previous week now
    const agent = await signIn(t, demo.teams[2]!.members[1]!.login);
    const late = await agent
      .put(`/api/v1/daily/${lastDay}`)
      .send({ values: minimums(), clientChangedAt: changedAt });
    expect(late.status).toBe(200);
    expect(late.body.status).toBe('MIN_MET');

    // Without the device time the day is closed.
    const noTime = await agent.put(`/api/v1/daily/${lastDay}`).send({ values: minimums() });
    expect(noTime.body.code).toBe('DAY_CLOSED');

    // Changes made after midnight do not belong to the previous day.
    const afterMidnight = await agent
      .put(`/api/v1/daily/${lastDay}`)
      .send({ values: minimums(), clientChangedAt: '2026-10-13T18:10:00Z' });
    expect(afterMidnight.body.code).toBe('DAY_CLOSED');

    t.clock.set('2026-10-13T21:30:00Z'); // 03:30, past the grace period
    await agent.post('/api/v1/auth/refresh').expect(200);
    const tooLate = await agent
      .put(`/api/v1/daily/${lastDay}`)
      .send({ values: minimums(), clientChangedAt: changedAt });
    expect(tooLate.body.code).toBe('DAY_CLOSED');
  });

  it('captain fills a missed day of a member; it is marked and audited', async () => {
    const team = demo.teams[0]!;
    const member = team.members[1]!;
    const date = '2026-10-02'; // last week
    const captain = await signIn(t, team.captain.login);

    const res = await captain
      .put(`/api/v1/team/members/${member.id}/daily/${date}`)
      .send({ values: minimums() });
    expect(res.status).toBe(200);
    expect(res.body.enteredByOther).toBe(true);
    expect(res.body.rows[0].enteredBy.id).toBe(team.captain.id);

    const audit = await t.prisma.auditLog.findFirst({ where: { action: 'DAY_SAVED_FOR_OTHER' } });
    expect(audit).toMatchObject({ actorId: team.captain.id, entity: 'DailyLog' });

    const own = await signIn(t, member.login);
    const history = await own.get(`/api/v1/daily?from=2026-09-30&to=${TODAY}`);
    const day = history.body.days.find((d: { date: string }) => d.date === date);
    expect(day).toMatchObject({ status: 'MIN_MET', enteredByOther: true });
  });

  it('captain may edit the current and the previous week only; older days are for the admin', async () => {
    const team = demo.teams[0]!;
    const member = team.members[1]!;
    const captain = await signIn(t, team.captain.login);

    const old = await captain
      .put(`/api/v1/team/members/${member.id}/daily/2026-09-29`)
      .send({ values: minimums() });
    expect(old.status).toBe(403);
    expect(old.body.code).toBe('DAY_CLOSED');

    const boundary = await captain
      .put(`/api/v1/team/members/${member.id}/daily/2026-09-30`)
      .send({ values: minimums() });
    expect(boundary.status).toBe(200);
  });

  it('captain fills own missed day through the team endpoint', async () => {
    const team = demo.teams[1]!;
    const captain = await signIn(t, team.captain.login);
    const values = minimums().map((v, i) => (i === 0 ? { ...v, value: v.value + 1 } : v));
    const own = await captain
      .put(`/api/v1/team/members/${team.captain.id}/daily/2026-10-08`)
      .send({ values });
    expect(own.status).toBe(200);
    expect(own.body.enteredByOther).toBe(false);
    const audit = await t.prisma.auditLog.findFirst({ where: { action: 'DAY_SAVED_PAST' } });
    expect(audit?.actorId).toBe(team.captain.id);
  });

  it('keeps past days as they were when the dictionary changes', async () => {
    const member = demo.teams[2]!.members[1]!;
    const agent = await signIn(t, member.login);
    await agent.put(`/api/v1/daily/${TODAY}`).send({ values: minimums() });

    const first = exercises[0]!;
    await t.prisma.exercise.update({
      where: { id: first.id },
      data: { pointsPerUnit: 10, minValue: 30 },
    });
    const after = await agent.get(`/api/v1/daily/${TODAY}`);
    expect(after.body.totalPoints).toBe(979);
    expect(after.body.rows[0]).toMatchObject({ minValue: 20, pointsPerUnit: 5, points: 100 });

    // A changed value takes the new dictionary.
    const changed = await agent.put(`/api/v1/daily/${TODAY}`).send({
      values: minimums().map((v) => (v.exerciseId === first.id ? { ...v, value: 30 } : v)),
    });
    expect(changed.body.rows[0]).toMatchObject({ minValue: 30, pointsPerUnit: 10, points: 300 });
    expect(changed.body.totalPoints).toBe(979 - 100 + 300);
  });

  it('administrator account is not a diary keeper', async () => {
    const admin = await signIn(t, ADMIN.login, ADMIN.password);
    expect((await admin.put(`/api/v1/daily/${TODAY}`).send({ values: [] })).status).toBe(403);
  });
});
