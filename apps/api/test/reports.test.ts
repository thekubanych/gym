import { type DemoSeedResult } from '@club/db';
import { isoDateToUtcDate } from '@club/shared';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, createTestApp, seedClub, signIn, type TestApp } from './helpers';

type Agent = Awaited<ReturnType<typeof signIn>>;

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

async function download(agent: Agent, query: string) {
  const res = await agent.get(`/api/v1/reports/export?${query}`).responseType('blob');
  if (res.status !== 200) return { res, workbook: null };
  const workbook = new ExcelJS.Workbook();
  const body = res.body as Buffer;
  await workbook.xlsx.load(
    body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer,
  );
  return { res, workbook };
}

/** Rows of a sheet as plain values, 0-based cells. */
function rows(sheet: ExcelJS.Worksheet): unknown[][] {
  const out: unknown[][] = [];
  sheet.eachRow({ includeEmpty: true }, (row) => {
    const values: unknown[] = [];
    for (let c = 1; c <= sheet.columnCount; c++) values.push(row.getCell(c).value);
    out.push(values);
  });
  return out;
}

/** The table that starts at the row whose first cell is `firstHeader`, keyed by header text. */
function table(sheet: ExcelJS.Worksheet, firstHeader: string): Array<Record<string, unknown>> {
  const all = rows(sheet);
  const start = all.findIndex((r) => r[0] === firstHeader);
  if (start < 0) throw new Error(`No header "${firstHeader}" in "${sheet.name}"`);
  const header = all[start]!.map((h) => String(h ?? ''));
  const body: Array<Record<string, unknown>> = [];
  for (const r of all.slice(start + 1)) {
    if (r.every((v) => v === null || v === '')) break;
    body.push(Object.fromEntries(header.map((h, i) => [h, r[i]])));
  }
  return body;
}

describe('reports', () => {
  let t: TestApp;
  let demo: DemoSeedResult;

  beforeAll(async () => {
    t = await createTestApp();
    demo = await seedClub(t.prisma);
  });
  afterAll(() => t.close());

  it('needs a session and is closed to members', async () => {
    expect((await t.http().get('/api/v1/reports/export?period=week')).status).toBe(401);
    const member = await signIn(t, demo.teams[0]!.members[0]!.login);
    expect((await member.get('/api/v1/reports/export?period=week')).status).toBe(403);
  });

  it('rejects an unknown period and a period that has not started', async () => {
    const admin = await signIn(t, ADMIN.login, ADMIN.password);
    expect((await admin.get('/api/v1/reports/export?period=year')).status).toBe(400);
    expect((await admin.get('/api/v1/reports/export')).status).toBe(400);
    expect((await admin.get('/api/v1/reports/export?period=month&date=2026-11-17')).status).toBe(
      400,
    );
    expect((await admin.get('/api/v1/reports/export?period=week&date=2026-10-14')).status).toBe(
      400,
    );
  });

  it('captain: the week of the own team, the captain first, totals from the diary', async () => {
    const team = demo.teams[0]!;
    const captain = await signIn(t, team.captain.login);
    const { res, workbook } = await download(captain, 'period=week&locale=ru');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain(XLSX);
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="club-report-2026-10-07_2026-10-13.xlsx"',
    );
    expect(workbook!.worksheets.map((w) => w.name)).toEqual([
      'Сводка',
      'По дням',
      'Упражнения',
      'Упражнения по дням',
      'План недели',
    ]);

    const people = table(workbook!.getWorksheet('По дням')!, 'Команда').filter(
      (r) => r['Команда'] !== 'Итого',
    );
    expect(people).toHaveLength(6);
    expect(people.every((r) => r['Команда'] === team.name)).toBe(true);
    expect(people[0]!['Фамилия и имя']).toBe(`${team.captain.lastName} ${team.captain.firstName}`);
    expect(people[0]!['Роль']).toBe('Капитан');

    // Wednesday to Saturday are counted; Sunday to Tuesday have not come yet.
    const ids = [team.captain.id, ...team.members.map((m) => m.id)];
    const logs = await t.prisma.dailyLog.findMany({
      where: {
        userId: { in: ids },
        date: { gte: isoDateToUtcDate('2026-10-07'), lte: isoDateToUtcDate('2026-10-10') },
      },
    });
    const captainPoints = logs
      .filter((l) => l.userId === team.captain.id)
      .reduce((sum, l) => sum + l.totalPoints, 0);
    expect(people[0]!['Баллы всего']).toBe(captainPoints);
    expect(people[0]!['вс\n11.10']).toBeNull();

    const summary = table(workbook!.getWorksheet('Сводка')!, 'Команда');
    expect(summary.map((r) => r['Команда'])).toEqual([team.name, 'Итого']);
    const total = summary[1]!;
    // The minimum is weekly: each person's week counts by the latest filled day of it.
    const weekOf = (id: string) =>
      logs
        .filter((l) => l.userId === id && l.status !== 'NOT_FILLED')
        .sort((a, b) => a.date.getTime() - b.date.getTime())
        .at(-1)?.status ?? 'NOT_FILLED';
    const met = ids.filter((id) => weekOf(id) === 'MIN_MET').length;
    const below = ids.filter((id) => weekOf(id) === 'BELOW_MIN').length;
    expect(total['Человек']).toBe(6);
    expect(total['Минимум выполнен, недель']).toBe(met);
    expect(total['Ниже минимума, недель']).toBe(below);
    expect(total['Не заполнен, недель']).toBe(6 - met - below);
    expect(total['Минимум недели выполнен, %']).toBeCloseTo(met / 6, 5);
    expect(total['Баллы всего']).toBe(logs.reduce((sum, l) => sum + l.totalPoints, 0));
    expect(JSON.stringify(rows(workbook!.getWorksheet('Сводка')!))).toContain(
      'Дни учтены по: 10.10.2026',
    );
  });

  it('exercise sheets: totals per person and the days entered by the captain', async () => {
    const team = demo.teams[0]!;
    const captain = await signIn(t, team.captain.login);
    const { workbook } = await download(captain, 'period=week&locale=ru');

    const totals = table(workbook!.getWorksheet('Упражнения')!, 'Команда');
    const first = await t.prisma.exercise.findFirstOrThrow({ orderBy: { sortOrder: 'asc' } });
    const entries = await t.prisma.dailyEntry.findMany({
      where: {
        exerciseId: first.id,
        dailyLog: {
          userId: team.captain.id,
          date: { gte: isoDateToUtcDate('2026-10-07'), lte: isoDateToUtcDate('2026-10-10') },
        },
      },
    });
    expect(totals[0]![first.code]).toBe(entries.reduce((sum, e) => sum + e.value, 0));
    expect(totals.at(-1)!['Команда']).toBe('Итого');

    // The third member's Tuesday was entered by the captain (see the demo seed).
    const byDay = table(workbook!.getWorksheet('Упражнения по дням')!, 'Команда');
    const member = team.members[2]!;
    const tuesday = byDay.find(
      (r) =>
        r['Фамилия и имя'] === `${member.lastName} ${member.firstName}` &&
        (r['Дата'] as Date).toISOString().startsWith('2026-10-08'),
    );
    expect(tuesday).toBeDefined();
    expect(tuesday!['Внёс']).toBe(`${team.captain.lastName} ${team.captain.firstName}`);
    const stored = await t.prisma.dailyLog.findFirstOrThrow({
      where: { userId: member.id, date: isoDateToUtcDate('2026-10-08') },
    });
    const word = { BELOW_MIN: 'Ниже минимума', MIN_MET: 'Минимум выполнен' } as const;
    expect(tuesday!['Неделя на этот день']).toBe(word[stored.status as keyof typeof word]);
    expect(byDay.every((r) => r['Неделя на этот день'] !== 'Не заполнен')).toBe(true);
  });

  it('plan sheet: marks, counters and one block per team and week', async () => {
    const captain = await signIn(t, demo.teams[0]!.captain.login);
    const { workbook } = await download(captain, 'period=week&locale=ru');
    const all = rows(workbook!.getWorksheet('План недели')!);
    expect(all[0]![0]).toBe('Команда 1 · Неделя 07.10–13.10.2026');
    const flat = all.flat();
    expect(flat).toContain('✓');
    expect(flat).toContain('✗');
    const counters = all.findIndex((r) => r[0] === 'Счётчики недели');
    expect(all.slice(counters + 1, counters + 4).map((r) => r[1])).toEqual([1, 2, 3]);
  });

  it('coach: only the teams of own captains', async () => {
    const coach = await signIn(t, demo.coaches[0]!.login);
    const { workbook } = await download(coach, 'period=week&locale=ru');
    const people = table(workbook!.getWorksheet('По дням')!, 'Команда').filter(
      (r) => r['Команда'] !== 'Итого',
    );
    expect(people).toHaveLength(12);
    expect([...new Set(people.map((r) => r['Команда']))]).toEqual(['Команда 1', 'Команда 2']);
  });

  it('head coach and administrator: the whole club for a month, in Kyrgyz', async () => {
    for (const agent of [
      await signIn(t, demo.headCoach.login),
      await signIn(t, ADMIN.login, ADMIN.password),
    ]) {
      const { res, workbook } = await download(agent, 'period=month&date=2026-10-22&locale=ky');
      expect(res.headers['content-disposition']).toContain('club-report-2026-10.xlsx');
      expect(workbook!.worksheets.map((w) => w.name)).toEqual([
        'Жыйынтык',
        'Күндөр боюнча',
        'Көнүгүүлөр',
        'Көнүгүүлөр күн боюнча',
        'Жумалык план',
      ]);
      const days = workbook!.getWorksheet('Күндөр боюнча')!;
      const header = rows(days)[0]!.map((h) => String(h ?? ''));
      expect(header.filter((h) => /\n\d\d\.10$/.test(h))).toHaveLength(31);
      expect(table(days, 'Команда').filter((r) => r['Команда'] !== 'Жалпы')).toHaveLength(16);

      // 16 people, 1–10 October are counted: two weeks (from 30.09 and from 07.10) each.
      const total = table(workbook!.getWorksheet('Жыйынтык')!, 'Команда').at(-1)!;
      expect(total['Команда']).toBe('Жалпы');
      expect(
        Number(total['Минимум аткарылды, жума']) +
          Number(total['Минимумдан төмөн, жума']) +
          Number(total['Толтурулган жок, жума']),
      ).toBe(16 * 2);
      // Five weeks overlap October up to today: plans of three teams for two started weeks.
      const plans = rows(workbook!.getWorksheet('Жумалык план')!).filter((r) =>
        String(r[0] ?? '').includes(' · Жума '),
      );
      expect(plans).toHaveLength(3 * 2);
    }
  });

  it('speaks English when asked: sheet names and statuses', async () => {
    const admin = await signIn(t, ADMIN.login, ADMIN.password);
    const { workbook } = await download(admin, 'period=week&locale=en');
    expect(workbook!.worksheets.map((w) => w.name)).toEqual([
      'Summary',
      'By day',
      'Exercises',
      'Exercises by day',
      'Weekly plan',
    ]);
    expect(JSON.stringify(rows(workbook!.getWorksheet('By day')!))).toContain('Captain');
  });

  it('a past week is counted in full', async () => {
    const admin = await signIn(t, ADMIN.login, ADMIN.password);
    const { res, workbook } = await download(admin, 'period=week&date=2026-10-03&locale=ru');
    expect(res.headers['content-disposition']).toContain('club-report-2026-09-30_2026-10-06.xlsx');
    const total = table(workbook!.getWorksheet('Сводка')!, 'Команда').at(-1)!;
    expect(
      Number(total['Минимум выполнен, недель']) +
        Number(total['Ниже минимума, недель']) +
        Number(total['Не заполнен, недель']),
    ).toBe(16);
    expect(JSON.stringify(rows(workbook!.getWorksheet('Сводка')!))).not.toContain('Дни учтены по');
  });
});
