import { type DemoSeedResult } from '@club/db';
import {
  type MonitoringOverview,
  type MonitoringPersonResponse,
  type MonitoringTeamResponse,
} from '@club/shared';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { analyze, type ExerciseInfo, type LogInfo } from '../src/monitoring/analysis';
import request from 'supertest';
import { ADMIN, createTestApp, DEFAULT_TODAY, seedClub, signIn, type TestApp } from './helpers';

const exercise = (id: string, min: number): ExerciseInfo => ({
  id,
  code: id,
  label: `Task ${id}`,
  minValue: min,
  pointsPerUnit: 5,
  isActive: true,
  createdOn: '2026-01-01',
});
const log = (date: string, values: Record<string, number>): LogInfo => ({
  date,
  status: 'BELOW_MIN',
  totalPoints: Object.values(values).reduce((a, b) => a + b, 0),
  updatedAt: new Date(`${date}T08:00:00Z`),
  entries: Object.entries(values).map(([exerciseId, value]) => ({
    exerciseId,
    value,
    points: value,
    minValueSnapshot: exercise(exerciseId, { A: 10, B: 5, C: 20 }[exerciseId]!).minValue,
    pointsPerUnitSnapshot: 5,
    enteredAt: new Date(`${date}T08:00:00Z`),
    enteredBy: null,
  })),
});

describe('monitoring: calculations', () => {
  const exercises = [exercise('A', 10), exercise('B', 5), exercise('C', 20)];
  const logs = [
    log('2026-10-08', { A: 12, B: 5 }),
    log('2026-10-09', { A: 10, B: 3 }),
    log('2026-10-10', { A: 4 }),
  ];
  const dates = ['2026-10-08', '2026-10-09', '2026-10-10'];

  it('counts tasks per week: the days of the week add up to the weekly minimum', () => {
    const r = analyze({ createdOn: '2026-01-01' }, exercises, logs, dates, '2026-10-10');
    // One task per exercise and week (Wednesday 2026-10-07 … Tuesday 2026-10-13).
    expect(r.summary).toMatchObject({
      assigned: 3,
      completed: 2, // A: 12 + 10 + 4 of 10, B: 5 + 3 of 5
      incomplete: 0,
      pending: 1, // C: nothing yet, but the week is not over
      missed: 0,
      minAchieved: 2,
      minNotAchieved: 0,
      percent: 67,
      minPercent: 100,
      totalPoints: 34,
      // Weekly minimum × points per unit: (10 + 5 + 20) × 5.
      minPoints: 175,
      status: 'AT_RISK',
    });
    const state = (date: string, id: string) =>
      r.cells.find((c) => c.date === date && c.exerciseId === id)!.state;
    expect(state('2026-10-08', 'B')).toBe('DONE');
    expect(state('2026-10-09', 'B')).toBe('DONE'); // the week so far already holds 5
    expect(state('2026-10-08', 'C')).toBe('PENDING');
    expect(state('2026-10-10', 'A')).toBe('DONE');
  });

  it('a past week below the weekly minimum is missed or incomplete', () => {
    const past = ['2026-09-30', '2026-10-01', '2026-10-02'];
    const r = analyze(
      { createdOn: '2026-01-01' },
      [exercise('A', 10), exercise('C', 20)],
      [log('2026-10-01', { A: 4 }), log('2026-10-02', { A: 3 })],
      past,
      '2026-10-10',
    );
    expect(r.summary).toMatchObject({ assigned: 2, completed: 0, incomplete: 1, missed: 1 });
    expect(r.requirements.find((x) => x.exerciseId === 'A')).toMatchObject({
      required: 10,
      actual: 7,
      missing: 3,
      state: 'NOT_ACHIEVED',
    });
  });

  it('shows the weekly minimum, the actual value and what is missing for each requirement', () => {
    const r = analyze({ createdOn: '2026-01-01' }, exercises, logs, dates, '2026-10-10');
    const by = (id: string) => r.requirements.find((x) => x.exerciseId === id)!;
    expect(by('A')).toMatchObject({
      minPerDay: 10,
      days: 1,
      daysAchieved: 1,
      required: 10,
      actual: 26,
      missing: 0,
      pointsPerUnit: 5,
      requiredPoints: 50,
      actualPoints: 26,
      state: 'ACHIEVED',
    });
    expect(by('B')).toMatchObject({ required: 5, actual: 8, missing: 0, state: 'ACHIEVED' });
    expect(by('C')).toMatchObject({ required: 20, actual: 0, missing: 20, state: 'NOT_STARTED' });
    expect(r.summary).toMatchObject({
      requirementsTotal: 3,
      requirementsAchieved: 2,
      requirementsRemaining: 1,
    });
  });

  it('an achieved requirement and the days before the person existed', () => {
    const only = analyze(
      { createdOn: '2026-10-09' },
      [exercise('A', 10)],
      [log('2026-10-09', { A: 10 }), log('2026-10-10', { A: 15 })],
      dates,
      '2026-10-10',
    );
    expect(only.cells.map((c) => c.date)).toEqual(['2026-10-09', '2026-10-10']);
    expect(only.requirements[0]).toMatchObject({ state: 'ACHIEVED', actual: 25, missing: 0 });
    expect(only.summary).toMatchObject({ percent: 100, status: 'ON_TRACK' });
  });
});

describe('monitoring: access and numbers from the records', () => {
  let t: TestApp;
  let demo: DemoSeedResult;
  // The week of the test clock: Wednesday 2026-10-07 … today (Saturday 2026-10-10).
  const Q = `from=2026-10-07&to=${DEFAULT_TODAY}`;

  beforeAll(async () => {
    t = await createTestApp();
    demo = await seedClub(t.prisma);
    // The demo people were created "now"; let them exist since the start of the demo period.
    const early = new Date('2026-01-01T00:00:00Z');
    await t.prisma.user.updateMany({ data: { createdAt: early } });
    await t.prisma.exercise.updateMany({ data: { createdAt: early } });
    // Trainers who keep their own diary appear in the head coach's list.
    await t.prisma.user.updateMany({ where: { role: 'COACH' }, data: { tracksDaily: true } });
  });
  afterAll(() => t.close());

  it('the head coach sees every team; team numbers add up to the club total', async () => {
    for (const [login, password] of [
      [demo.headCoach.login, undefined],
      [ADMIN.login, ADMIN.password],
    ] as const) {
      const agent = await signIn(t, login, password);
      const res = await agent.get(`/api/v1/monitoring?${Q}`);
      expect(res.status).toBe(200);
      const body = res.body as MonitoringOverview;
      expect(body.teams).toHaveLength(3);
      expect(body.trainers).toHaveLength(2);
      const sum = (f: (s: MonitoringOverview['total']) => number) =>
        body.teams.reduce((n, x) => n + f(x), 0);
      expect(body.total.assigned).toBe(sum((s) => s.assigned));
      expect(body.total.completed).toBe(sum((s) => s.completed));
      expect(body.total.missed).toBe(sum((s) => s.missed));
      expect(body.total.assigned).toBe(
        body.total.completed + body.total.incomplete + body.total.pending + body.total.missed,
      );
    }
  });

  it("a participant's numbers equal a recount from the database records", async () => {
    const team = demo.teams[0]!;
    const member = team.members[0]!;
    const head = await signIn(t, demo.headCoach.login);
    const res = await head.get(`/api/v1/monitoring/person/${member.id}?${Q}`);
    expect(res.status).toBe(200);
    const body = res.body as MonitoringPersonResponse;

    const exercises = await t.prisma.exercise.findMany({ where: { isActive: true } });
    const logs = await t.prisma.dailyLog.findMany({
      where: {
        userId: member.id,
        date: { gte: new Date('2026-10-07T00:00:00Z'), lte: new Date('2026-10-10T00:00:00Z') },
      },
      include: { entries: true },
    });
    // One task per exercise in this one week, done once the week's sum reaches the minimum.
    let points = 0;
    const sums = new Map<string, number>();
    for (const l of logs) {
      points += l.totalPoints;
      for (const e of l.entries) sums.set(e.exerciseId, (sums.get(e.exerciseId) ?? 0) + e.value);
    }
    const completed = exercises.filter((e) => (sums.get(e.id) ?? 0) >= e.minValue).length;
    expect(body.summary.assigned).toBe(exercises.length);
    expect(body.summary.completed).toBe(completed);
    expect(body.summary.totalPoints).toBe(points);
    expect(body.cells).toHaveLength(4 * exercises.length);
    expect(body.days).toHaveLength(4);
    expect(body.requirements).toHaveLength(exercises.length);
    // Every requirement: the actual value is the sum of the real entries.
    for (const r of body.requirements) {
      const actual = logs
        .flatMap((l) => l.entries)
        .filter((e) => e.exerciseId === r.exerciseId)
        .reduce((n, e) => n + e.value, 0);
      expect(r.actual).toBe(actual);
      expect(r.missing).toBeGreaterThanOrEqual(0);
    }
    // The person card carries the hierarchy.
    expect(body.person.captain?.id).toBe(team.captain.id);
    expect(body.person.coach?.id).toBe(demo.coaches[0]!.id);
  });

  it('progress follows a new submission straight away', async () => {
    const member = demo.teams[1]!.members[1]!;
    const head = await signIn(t, demo.headCoach.login);
    const before = (await head.get(`/api/v1/monitoring/person/${member.id}?${Q}`))
      .body as MonitoringPersonResponse;
    const memberAgent = await signIn(t, member.login);
    const exercise = await t.prisma.exercise.findFirstOrThrow({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });
    const put = await memberAgent
      .put(`/api/v1/daily/${DEFAULT_TODAY}`)
      .send({ values: [{ exerciseId: exercise.id, value: exercise.minValue * 3 }] });
    expect(put.status).toBe(200);
    const after = (await head.get(`/api/v1/monitoring/person/${member.id}?${Q}`))
      .body as MonitoringPersonResponse;
    const cell = (r: MonitoringPersonResponse) =>
      r.cells.find((c) => c.date === DEFAULT_TODAY && c.exerciseId === exercise.id)!;
    expect(cell(after)).toMatchObject({ value: exercise.minValue * 3, state: 'DONE' });
    expect(cell(after).enteredAt).not.toBeNull();
    expect(after.summary.completed).toBeGreaterThanOrEqual(before.summary.completed);
    expect(after.requirements.find((r) => r.exerciseId === exercise.id)!.actual).toBe(
      before.requirements.find((r) => r.exerciseId === exercise.id)!.actual -
        cell(before).value +
        exercise.minValue * 3,
    );
  });

  it('a captain sees only the own team and its participants', async () => {
    const own = demo.teams[0]!;
    const other = demo.teams[1]!;
    const captain = await signIn(t, own.captain.login);

    const overview = (await captain.get(`/api/v1/monitoring?${Q}`)).body as MonitoringOverview;
    expect(overview.teams.map((x) => x.id)).toEqual([own.id]);
    expect(overview.trainers).toBeNull();

    const team = await captain.get(`/api/v1/monitoring/team/${own.id}?${Q}`);
    expect(team.status).toBe(200);
    const body = team.body as MonitoringTeamResponse;
    expect(body.rows[0]!.role).toBe('CAPTAIN');
    expect(body.rows.map((r) => r.id).sort()).toEqual(
      [own.captain.id, ...own.members.map((m) => m.id)].sort(),
    );

    expect((await captain.get(`/api/v1/monitoring/person/${own.members[0]!.id}?${Q}`)).status).toBe(
      200,
    );
    expect((await captain.get(`/api/v1/monitoring/team/${other.id}?${Q}`)).status).toBe(404);
    expect(
      (await captain.get(`/api/v1/monitoring/person/${other.members[0]!.id}?${Q}`)).status,
    ).toBe(404);
  });

  it("a trainer sees only the own captains' teams, never another trainer's", async () => {
    const coach = await signIn(t, demo.coaches[0]!.login);
    const overview = (await coach.get(`/api/v1/monitoring?${Q}`)).body as MonitoringOverview;
    expect(overview.teams.map((x) => x.id).sort()).toEqual(
      [demo.teams[0]!.id, demo.teams[1]!.id].sort(),
    );
    expect(overview.trainers).toBeNull();
    expect((await coach.get(`/api/v1/monitoring/team/${demo.teams[0]!.id}?${Q}`)).status).toBe(200);
    expect(
      (await coach.get(`/api/v1/monitoring/person/${demo.teams[1]!.members[0]!.id}?${Q}`)).status,
    ).toBe(200);
    const foreign = demo.teams[2]!;
    expect((await coach.get(`/api/v1/monitoring/team/${foreign.id}?${Q}`)).status).toBe(404);
    expect((await coach.get(`/api/v1/monitoring/person/${foreign.captain.id}?${Q}`)).status).toBe(
      404,
    );
  });

  it('participants and the inspector have no access; no session is refused', async () => {
    const member = await signIn(t, demo.teams[0]!.members[0]!.login);
    expect((await member.get(`/api/v1/monitoring?${Q}`)).status).toBe(403);
    const inspector = await signIn(t, demo.inspector.login);
    expect((await inspector.get(`/api/v1/monitoring?${Q}`)).status).toBe(403);
    const anonymous = await signIn(t, demo.headCoach.login);
    await anonymous.post('/api/v1/auth/logout');
    expect((await request(t.app.getHttpServer()).get(`/api/v1/monitoring?${Q}`)).status).toBe(401);
  });

  it('exports respect the same scope and carry all four sheets', async () => {
    const head = await signIn(t, demo.headCoach.login);
    const all = await head
      .get(`/api/v1/monitoring/export?scope=all&locale=en&${Q}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(all.status).toBe(200);
    expect(String(all.headers['content-type'])).toContain('spreadsheetml');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(all.body as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      'Progress',
      'Minimums',
      'Not completed',
      'Completed',
    ]);
    // 3 captains + 13 participants + 2 trainers, plus the header.
    expect(wb.getWorksheet('Progress')!.rowCount).toBe(1 + 18);

    const coach = await signIn(t, demo.coaches[0]!.login);
    const mine = await coach
      .get(`/api/v1/monitoring/export?scope=all&locale=en&${Q}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    const wb2 = new ExcelJS.Workbook();
    await wb2.xlsx.load(mine.body as ArrayBuffer);
    const rows = wb2.getWorksheet('Progress')!.rowCount - 1;
    expect(rows).toBeLessThan(16);
    expect(rows).toBeGreaterThan(0);

    // Another trainer's team, a foreign participant and a foreign trainer: 404.
    const foreignTeam = demo.teams[2]!;
    for (const q of [
      `scope=team&id=${foreignTeam.id}`,
      `scope=person&id=${foreignTeam.members[0]!.id}`,
      `scope=coach&id=${demo.coaches[1]!.id}`,
    ]) {
      expect((await coach.get(`/api/v1/monitoring/export?${q}&${Q}`)).status).toBe(404);
    }
    expect(
      (await coach.get(`/api/v1/monitoring/export?scope=coach&id=${demo.coaches[0]!.id}&${Q}`))
        .status,
    ).toBe(200);
    expect(
      (await head.get(`/api/v1/monitoring/export?scope=coach&id=${demo.coaches[1]!.id}&${Q}`))
        .status,
    ).toBe(200);
  });

  it('a period that is too long is refused', async () => {
    const head = await signIn(t, demo.headCoach.login);
    const res = await head.get('/api/v1/monitoring?from=2026-01-01&to=2026-10-10');
    expect(res.status).toBe(400);
  });
});
