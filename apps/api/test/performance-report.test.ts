import { type DemoSeedResult } from '@club/db';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, createTestApp, seedClub, signIn, type TestApp } from './helpers';

const FROM = '2026-10-03';
const TO = '2026-10-10';

describe('performance workbook', () => {
  let t: TestApp;
  let demo: DemoSeedResult;

  beforeAll(async () => {
    t = await createTestApp();
    demo = await seedClub(t.prisma);
  });
  afterAll(() => t.close());

  async function download(agent: Awaited<ReturnType<typeof signIn>>, query: string) {
    const res = await agent.get(`/api/v1/reports/performance?${query}`).responseType('blob');
    if (res.status !== 200) return { res, workbook: null };
    const workbook = new ExcelJS.Workbook();
    const body = res.body as Buffer;
    await workbook.xlsx.load(
      body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer,
    );
    return { res, workbook };
  }
  const text = (wb: ExcelJS.Workbook) => {
    const out: string[] = [];
    wb.eachSheet((ws) => ws.eachRow((row) => row.eachCell((c) => out.push(String(c.value ?? '')))));
    return out.join('|');
  };

  it('the head coach gets all eight sheets for a chosen period', async () => {
    const head = await signIn(t, demo.headCoach.login);
    const { res, workbook } = await download(head, `from=${FROM}&to=${TO}&locale=ru`);
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toContain(`club-performance-${FROM}_${TO}.xlsx`);
    expect(workbook!.worksheets.map((w) => w.name)).toEqual([
      'Общая статистика',
      'Тренеры',
      'Капитаны',
      'Участники',
      'Дневной отчёт',
      'Недельный отчёт',
      'Месячный отчёт',
      'Оценки проверяющих',
    ]);
    const participants = workbook!.getWorksheet('Участники')!;
    expect(participants.rowCount - 1).toBe(13);
    expect(workbook!.getWorksheet('Тренеры')!.rowCount - 1).toBe(2);
    expect(workbook!.getWorksheet('Капитаны')!.rowCount - 1).toBe(3);
    // the header row is formatted, filtered and frozen
    expect(participants.autoFilter).toBeTruthy();
    expect(participants.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
    // usernames are in the file
    expect(text(workbook!)).toContain(demo.teams[0]!.captain.login);
    // daily series has one row per day of the period
    expect(workbook!.getWorksheet('Дневной отчёт')!.rowCount - 1).toBe(8);
  });

  it('a single team can be exported by the head coach', async () => {
    const head = await signIn(t, demo.headCoach.login);
    const { workbook } = await download(
      head,
      `from=${FROM}&to=${TO}&teamId=${demo.teams[2]!.id}&locale=ru`,
    );
    const rows = workbook!.getWorksheet('Участники')!.rowCount - 1;
    expect(rows).toBe(demo.teams[2]!.members.length);
    expect(text(workbook!)).not.toContain(demo.teams[0]!.captain.login);
  });

  it('a coach gets only own branch and cannot ask for another team', async () => {
    const coach = await signIn(t, demo.coaches[0]!.login);
    const { res, workbook } = await download(coach, `from=${FROM}&to=${TO}&locale=ru`);
    expect(res.status).toBe(200);
    const body = text(workbook!);
    for (const foreign of [demo.teams[2]!.captain, ...demo.teams[2]!.members, demo.coaches[1]!]) {
      expect(body).not.toContain(foreign.login);
    }
    expect(body).toContain(demo.teams[0]!.captain.login);
    expect(
      (await download(coach, `from=${FROM}&to=${TO}&teamId=${demo.teams[2]!.id}`)).res.status,
    ).toBe(404);
  });

  it('a captain gets only the own team', async () => {
    const captain = await signIn(t, demo.teams[0]!.captain.login);
    const { workbook } = await download(captain, `from=${FROM}&to=${TO}&locale=ky`);
    const body = text(workbook!);
    expect(body).toContain(demo.teams[0]!.members[0]!.login);
    for (const foreign of [
      demo.teams[1]!.captain,
      demo.teams[1]!.members[0]!,
      demo.teams[2]!.captain,
    ]) {
      expect(body).not.toContain(foreign.login);
    }
    expect(
      (await download(captain, `from=${FROM}&to=${TO}&teamId=${demo.teams[1]!.id}`)).res.status,
    ).toBe(404);
  });

  it('members and inspectors cannot export, anonymous users neither', async () => {
    for (const login of [demo.teams[0]!.members[0]!.login, demo.inspector.login]) {
      const agent = await signIn(t, login);
      expect((await download(agent, `from=${FROM}&to=${TO}`)).res.status).toBe(403);
    }
    expect((await t.http().get(`/api/v1/reports/performance?from=${FROM}&to=${TO}`)).status).toBe(
      401,
    );
  });

  it('rejects a wrong or too long period', async () => {
    const admin = await signIn(t, ADMIN.login, ADMIN.password);
    expect((await download(admin, `from=${TO}&to=${FROM}`)).res.status).toBe(400);
    expect((await download(admin, 'from=2024-01-01&to=2026-10-10')).res.status).toBe(400);
    expect((await download(admin, 'from=bad&to=2026-10-10')).res.status).toBe(400);
  });

  it('the rating accepts a range and a team of the viewer only', async () => {
    const coach = await signIn(t, demo.coaches[0]!.login);
    const ok = await coach.get(
      `/api/v1/rating?period=range&from=${FROM}&to=${TO}&teamId=${demo.teams[1]!.id}`,
    );
    expect(ok.status).toBe(200);
    expect(ok.body.teams.map((x: { id: string }) => x.id)).toEqual([demo.teams[1]!.id]);
    const foreign = await coach.get(
      `/api/v1/rating?period=range&from=${FROM}&to=${TO}&teamId=${demo.teams[2]!.id}`,
    );
    expect(foreign.status).toBe(404);
    expect((await coach.get('/api/v1/rating?period=range')).status).toBe(400);
  });
});
