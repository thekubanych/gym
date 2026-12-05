import { seedAdmin, seedDictionaries, seedSettings } from '@club/db';
import { PASSWORD_ALPHABET } from '@club/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, createTestApp, resetDb, signIn, type TestApp } from './helpers';

type Agent = Awaited<ReturnType<typeof signIn>>;

describe('administration', () => {
  let t: TestApp;
  let admin: Agent;

  const createUser = (body: Record<string, unknown>) =>
    admin.post('/api/v1/admin/users').send(body);

  beforeAll(async () => {
    t = await createTestApp();
    await resetDb(t.prisma);
    await seedSettings(t.prisma);
    await seedDictionaries(t.prisma);
    await seedAdmin(t.prisma, { ...ADMIN, firstName: 'Админ', lastName: 'Клуба' });
    admin = await signIn(t, ADMIN.login, ADMIN.password);
  });
  afterAll(() => t.close());

  it('builds a team of a captain and 5 members; a created member signs in', async () => {
    const coach = await createUser({ firstName: 'Нурлан', lastName: 'Бакиров', role: 'COACH' });
    expect(coach.status).toBe(201);
    expect(coach.body.user).toMatchObject({ role: 'COACH', tracksDaily: true, team: null });

    const team = await admin
      .post('/api/v1/admin/teams')
      .send({ name: 'Команда А', coachId: coach.body.user.id });
    expect(team.status).toBe(201);

    const captain = await createUser({
      firstName: 'Бакыт',
      lastName: 'Үсөнов',
      role: 'CAPTAIN',
      teamId: team.body.id,
    });
    expect(captain.status).toBe(201);
    expect(captain.body.user).toMatchObject({ role: 'CAPTAIN', tracksDaily: true });
    expect(captain.body.credentials.login).toMatch(/^usonov\d{3}$/);

    const members = [];
    for (let i = 0; i < 5; i++) {
      const res = await createUser({
        firstName: `Аты${i}`,
        lastName: 'Мамытов',
        role: 'MEMBER',
        teamId: team.body.id,
      });
      expect(res.status).toBe(201);
      const { login, password } = res.body.credentials;
      expect(login).toMatch(/^mamytov\d{3}$/);
      expect(password).toHaveLength(10);
      for (const ch of password) expect(PASSWORD_ALPHABET).toContain(ch);
      members.push(res.body);
    }
    expect(new Set(members.map((m) => m.credentials.login)).size).toBe(5);

    const sixth = await createUser({
      firstName: 'Лишний',
      lastName: 'Мамытов',
      role: 'MEMBER',
      teamId: team.body.id,
    });
    expect(sixth.status).toBe(409);
    expect(sixth.body.code).toBe('TEAM_FULL');

    const secondCaptain = await createUser({
      firstName: 'Второй',
      lastName: 'Капитан',
      role: 'CAPTAIN',
      teamId: team.body.id,
    });
    expect(secondCaptain.body.code).toBe('TEAM_HAS_CAPTAIN');

    // The member signs in with the issued login and password.
    const issued = members[2].credentials;
    const agent = request.agent(t.app.getHttpServer());
    const login = await agent.post('/api/v1/auth/login').send(issued);
    expect(login.status).toBe(200);
    expect(login.body.user).toMatchObject({ role: 'MEMBER', teamName: 'Команда А' });

    const teams = await admin.get('/api/v1/admin/teams');
    expect(teams.body[0]).toMatchObject({ memberCount: 5, captain: { id: captain.body.user.id } });

    const captainAgent = await signIn(
      t,
      captain.body.credentials.login,
      captain.body.credentials.password,
    );
    const own = await captainAgent.get('/api/v1/team');
    expect(own.body.members).toHaveLength(6);
  });

  it('never writes an issued password into the audit', async () => {
    const res = await createUser({ firstName: 'Аудит', lastName: 'Текшерүү', role: 'MEMBER' });
    const reset = await admin.post(`/api/v1/admin/users/${res.body.user.id}/reset-password`);
    const rows = await t.prisma.auditLog.findMany();
    const dump = JSON.stringify(rows);
    expect(dump).not.toContain(res.body.credentials.password);
    expect(dump).not.toContain(reset.body.password);
    expect(rows.some((r) => r.action === 'PASSWORD_RESET')).toBe(true);
  });

  it('resets a password: the old one stops working and sessions close', async () => {
    const created = await createUser({ firstName: 'Сброс', lastName: 'Асанов', role: 'MEMBER' });
    const old = created.body.credentials;
    const session = await signIn(t, old.login, old.password);

    const reset = await admin.post(`/api/v1/admin/users/${created.body.user.id}/reset-password`);
    expect(reset.status).toBe(200);
    expect(reset.body.login).toBe(old.login);
    expect(reset.body.password).not.toBe(old.password);

    expect((await session.get('/api/v1/me')).status).toBe(401);
    expect((await t.http().post('/api/v1/auth/login').send(old)).status).toBe(401);
    expect((await t.http().post('/api/v1/auth/login').send(reset.body)).status).toBe(200);
  });

  it('deactivates softly: history stays, sign-in closes, the captaincy is freed', async () => {
    const team = await admin.post('/api/v1/admin/teams').send({ name: 'Команда Б' });
    const captain = await createUser({
      firstName: 'Эрлан',
      lastName: 'Жумабаев',
      role: 'CAPTAIN',
      teamId: team.body.id,
    });
    const id = captain.body.user.id;
    const res = await admin.delete(`/api/v1/admin/users/${id}`);
    expect(res.status).toBe(200);
    expect(res.body.isActive).toBe(false);
    expect((await t.http().post('/api/v1/auth/login').send(captain.body.credentials)).status).toBe(
      401,
    );
    expect(await t.prisma.user.count({ where: { id } })).toBe(1);

    const hidden = await admin.get('/api/v1/admin/users?q=Жумабаев');
    expect(hidden.body).toHaveLength(0);
    const shown = await admin.get('/api/v1/admin/users?q=Жумабаев&includeInactive=true');
    expect(shown.body).toHaveLength(1);

    // A new captain can take the team.
    const next = await createUser({
      firstName: 'Азамат',
      lastName: 'Токтосунов',
      role: 'CAPTAIN',
      teamId: team.body.id,
    });
    expect(next.status).toBe(201);
  });

  it('keeps one head coach per club', async () => {
    expect(
      (await createUser({ firstName: 'Айбек', lastName: 'Осмонов', role: 'HEAD_COACH' })).status,
    ).toBe(201);
    const second = await createUser({ firstName: 'Экинчи', lastName: 'Башкы', role: 'HEAD_COACH' });
    expect(second.status).toBe(409);
    expect(second.body.code).toBe('HEAD_COACH_EXISTS');
  });

  it('moves members between teams and teams between coaches', async () => {
    const coach2 = await createUser({ firstName: 'Динара', lastName: 'Садыкова', role: 'COACH' });
    const teamC = await admin.post('/api/v1/admin/teams').send({ name: 'Команда В' });
    const member = await createUser({ firstName: 'Тилек', lastName: 'Кадыров', role: 'MEMBER' });

    const moved = await admin
      .patch(`/api/v1/admin/users/${member.body.user.id}`)
      .send({ teamId: teamC.body.id });
    expect(moved.body.team).toMatchObject({ id: teamC.body.id });

    await admin
      .patch(`/api/v1/admin/teams/${teamC.body.id}`)
      .send({ coachId: coach2.body.user.id });
    const tree = await admin.get('/api/v1/admin/structure');
    expect(tree.status).toBe(200);
    expect(tree.body.headCoach).toMatchObject({ lastName: 'Осмонов' });
    const branch = tree.body.coaches.find((c: { id: string }) => c.id === coach2.body.user.id);
    expect(branch.teams[0].members[0].id).toBe(member.body.user.id);

    // A team can only be led by a coach.
    const wrong = await admin
      .patch(`/api/v1/admin/teams/${teamC.body.id}`)
      .send({ coachId: member.body.user.id });
    expect(wrong.body.code).toBe('INVALID_ASSIGNMENT');
  });

  it('edits dictionaries and settings', async () => {
    const list = await admin.get('/api/v1/admin/exercises');
    expect(list.body).toHaveLength(13);
    const first = list.body[0];

    const renamed = await admin
      .patch(`/api/v1/admin/exercises/${first.id}`)
      .send({ label: 'Жаңы аталыш', fullValue: 40 });
    expect(renamed.body).toMatchObject({ label: 'Жаңы аталыш', fullValue: 40 });

    const dup = await admin
      .post('/api/v1/admin/exercises')
      .send({ code: first.code, label: 'x', minValue: 1, pointsPerUnit: 1 });
    expect(dup.body.code).toBe('DUPLICATE_CODE');

    const item = await admin
      .post('/api/v1/admin/plan-items')
      .send({ code: 'ЖҢ', label: 'ЖҢ', block: 'WEEKLY_COUNT' });
    expect(item.status).toBe(201);

    const settings = await admin.get('/api/v1/admin/settings');
    const saved = await admin
      .put('/api/v1/admin/settings')
      .send({ ...settings.body, clubName: 'Жаңы клуб', editDepthWeeks: 2 });
    expect(saved.body).toMatchObject({ clubName: 'Жаңы клуб', editDepthWeeks: 2 });
    const me = await admin.get('/api/v1/me');
    expect(me.body.club).toMatchObject({ name: 'Жаңы клуб', editDepthWeeks: 2 });

    const invalid = await admin
      .put('/api/v1/admin/settings')
      .send({ ...settings.body, reminderFirstTime: '25:00' });
    expect(invalid.status).toBe(400);
  });

  it('administrator may change any past day', async () => {
    const member = await createUser({ firstName: 'Эски', lastName: 'Күн', role: 'MEMBER' });
    const exercises = (await admin.get('/api/v1/exercises')).body;
    const res = await admin
      .put(`/api/v1/admin/users/${member.body.user.id}/daily/2026-01-17`)
      .send({ values: [{ exerciseId: exercises[0].id, value: 5 }] });
    expect(res.status).toBe(200);
    expect(res.body.editable).toBe(true);
  });

  it('removes a team whose plan sheet was only opened, but keeps one with marks', async () => {
    const week = '2026-10-07';
    const today = '2026-10-10';
    const items = (await admin.get('/api/v1/plan-items')).body as Array<{
      id: string;
      block: string;
    }>;
    const daily = items.find((i) => i.block === 'DAILY_CHECK')!;

    const opened = await admin.post('/api/v1/admin/teams').send({ name: 'Только открыли' });
    expect(opened.status).toBe(201);
    const openedId = opened.body.id as string;
    expect((await admin.get(`/api/v1/plans/${week}?teamId=${openedId}`)).status).toBe(200);
    expect(await t.prisma.weeklyPlan.count({ where: { teamId: openedId } })).toBe(1);
    expect((await admin.delete(`/api/v1/admin/teams/${openedId}`)).status).toBeLessThan(300);
    expect(await t.prisma.team.count({ where: { id: openedId } })).toBe(0);

    const marked = await admin.post('/api/v1/admin/teams').send({ name: 'С отметками' });
    const markedId = marked.body.id as string;
    const put = await admin
      .put(`/api/v1/plans/${week}?teamId=${markedId}`)
      .send({ checks: [{ planItemId: daily.id, date: today, done: false }] });
    expect(put.status).toBe(200);
    const blocked = await admin.delete(`/api/v1/admin/teams/${markedId}`);
    expect(blocked.status).toBe(409);
    expect(blocked.body.code).toBe('TEAM_HAS_PLANS');
    expect(await t.prisma.team.count({ where: { id: markedId } })).toBe(1);

    // After an explicit confirmation the team goes together with its plans.
    const confirmed = await admin.delete(`/api/v1/admin/teams/${markedId}?deletePlans=true`);
    expect(confirmed.status).toBeLessThan(300);
    expect(await t.prisma.team.count({ where: { id: markedId } })).toBe(0);
    expect(await t.prisma.weeklyPlan.count({ where: { teamId: markedId } })).toBe(0);
  });

  it('is closed to everyone but the administrator', async () => {
    const member = await createUser({
      firstName: 'Жөнөкөй',
      lastName: 'Катышуучу',
      role: 'MEMBER',
    });
    const agent = await signIn(t, member.body.credentials.login, member.body.credentials.password);
    for (const path of [
      '/api/v1/admin/users',
      '/api/v1/admin/structure',
      '/api/v1/admin/settings',
    ]) {
      expect((await agent.get(path)).status).toBe(403);
    }
  });
});
