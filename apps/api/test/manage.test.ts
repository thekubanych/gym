import { type DemoSeedResult } from '@club/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, createTestApp, seedClub, signIn, type TestApp } from './helpers';

describe('delegated user management', () => {
  let t: TestApp;
  let demo: DemoSeedResult;

  beforeAll(async () => {
    t = await createTestApp();
    demo = await seedClub(t.prisma);
  });
  afterAll(() => t.close());

  const teamOfCoach0 = () => demo.teams[0]!; // coach 0, 5 members
  const teamOfCoach1 = () => demo.teams[2]!; // coach 1

  it('a captain adds a member with an own login and password, who can sign in', async () => {
    const captain = await signIn(t, demo.teams[2]!.captain.login);
    // team 3 has room: seeded with fewer than five members
    const res = await captain
      .post('/api/v1/team/members')
      .send({ firstName: 'Жаңы', lastName: 'Катышуучу', login: 'Kuba', password: 'my-own-pass-1' });
    expect(res.status).toBe(201);
    expect(res.body.user.login).toBe('kuba');
    expect(res.body.credentials).toEqual({ login: 'kuba', password: 'my-own-pass-1' });
    expect(res.body.user.team.id).toBe(teamOfCoach1().id);
    await signIn(t, 'kuba', 'my-own-pass-1');
  });

  it('a captain cannot exceed five members', async () => {
    const captain = await signIn(t, teamOfCoach0().captain.login);
    const res = await captain.post('/api/v1/team/members').send({ firstName: 'А', lastName: 'Б' });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('TEAM_FULL');
  });

  it('a captain deletes own member for good and the login becomes free', async () => {
    const captain = await signIn(t, demo.teams[2]!.captain.login);
    const created = await captain
      .post('/api/v1/team/members')
      .send({ firstName: 'Убакыт', lastName: 'Убактылуу', login: 'temp.login' });
    expect(created.status).toBe(201);
    const id = created.body.user.id as string;

    expect((await captain.delete(`/api/v1/team/members/${id}`)).status).toBe(200);
    expect(await t.prisma.user.count({ where: { id } })).toBe(0);
    expect(await t.prisma.user.count({ where: { login: 'temp.login' } })).toBe(0);

    const again = await captain
      .post('/api/v1/team/members')
      .send({ firstName: 'Жаңы', lastName: 'Ээси', login: 'temp.login' });
    expect(again.status).toBe(201);
    expect(again.body.user.login).toBe('temp.login');
  });

  it('a captain cannot touch members of another team or the captain of another team', async () => {
    const captain = await signIn(t, demo.teams[2]!.captain.login);
    const stranger = teamOfCoach0().members[0]!;
    expect((await captain.delete(`/api/v1/team/members/${stranger.id}`)).status).toBe(404);
    expect(
      (await captain.post(`/api/v1/team/members/${stranger.id}/reset-password`).send({})).status,
    ).toBe(404);
    expect((await captain.delete(`/api/v1/team/members/${teamOfCoach0().captain.id}`)).status).toBe(
      404,
    );
    expect(await t.prisma.user.count({ where: { id: stranger.id } })).toBe(1);
  });

  it('a captain cannot delete themselves or use the coach endpoints', async () => {
    const captain = await signIn(t, demo.teams[2]!.captain.login);
    expect((await captain.delete(`/api/v1/team/members/${demo.teams[2]!.captain.id}`)).status).toBe(
      404,
    );
    expect((await captain.get('/api/v1/manage/users')).status).toBe(403);
  });

  it('a member cannot manage anyone', async () => {
    const member = await signIn(t, teamOfCoach0().members[0]!.login);
    expect((await member.get('/api/v1/manage/users')).status).toBe(403);
    expect(
      (await member.post('/api/v1/team/members').send({ firstName: 'А', lastName: 'Б' })).status,
    ).toBe(403);
  });

  it('a coach sees only own captains and members, never another coach', async () => {
    const coach = await signIn(t, demo.coaches[0]!.login);
    const res = await coach.get('/api/v1/manage/users');
    expect(res.status).toBe(200);
    const ids = (res.body as Array<{ id: string; role: string }>).map((u) => u.id);
    expect(ids).toContain(teamOfCoach0().captain.id);
    expect(ids).not.toContain(teamOfCoach1().captain.id);
    expect(ids).not.toContain(demo.coaches[1]!.id);
    expect(ids).not.toContain(demo.coaches[0]!.id);
    expect((res.body as Array<{ role: string }>).every((u) => u.role !== 'COACH')).toBe(true);
  });

  it('a coach creates a captain: a new team under that coach appears', async () => {
    const coach = await signIn(t, demo.coaches[0]!.login);
    const res = await coach.post('/api/v1/manage/users').send({
      firstName: 'Жаңы',
      lastName: 'Капитан',
      role: 'CAPTAIN',
      teamName: 'Жаңы команда',
    });
    expect(res.status).toBe(201);
    const team = await t.prisma.team.findUnique({ where: { id: res.body.user.team.id } });
    expect(team?.name).toBe('Жаңы команда');
    expect(team?.coachId).toBe(demo.coaches[0]!.id);
    expect(team?.captainId).toBe(res.body.user.id);
  });

  it('a coach adds a member only to a team of their own', async () => {
    const coach = await signIn(t, demo.coaches[0]!.login);
    const own = await coach
      .post('/api/v1/manage/users')
      .send({ firstName: 'А', lastName: 'Б', role: 'MEMBER', teamId: demo.teams[1]!.id });
    // team 2 belongs to coach 0; it may be full, but never forbidden
    expect([201, 409]).toContain(own.status);
    const foreign = await coach
      .post('/api/v1/manage/users')
      .send({ firstName: 'А', lastName: 'Б', role: 'MEMBER', teamId: teamOfCoach1().id });
    expect(foreign.status).toBe(404);
  });

  it('a coach cannot create coaches and cannot reach another coach branch', async () => {
    const coach = await signIn(t, demo.coaches[0]!.login);
    const newCoach = await coach
      .post('/api/v1/manage/users')
      .send({ firstName: 'А', lastName: 'Б', role: 'COACH' });
    expect(newCoach.status).toBe(403);

    const foreignCaptain = teamOfCoach1().captain;
    const foreignMember = teamOfCoach1().members[0]!;
    for (const target of [foreignCaptain, foreignMember, demo.coaches[1]!, demo.headCoach]) {
      expect((await coach.delete(`/api/v1/manage/users/${target.id}`)).status).toBe(404);
      expect(
        (await coach.post(`/api/v1/manage/users/${target.id}/reset-password`).send({})).status,
      ).toBe(404);
    }
    expect(await t.prisma.user.count({ where: { id: foreignMember.id } })).toBe(1);
  });

  it('a coach resets a password in own branch and deletes own captain', async () => {
    const coach = await signIn(t, demo.coaches[0]!.login);
    const member = teamOfCoach0().members[1]!;
    const reset = await coach
      .post(`/api/v1/manage/users/${member.id}/reset-password`)
      .send({ password: 'fresh-pass-77' });
    expect(reset.status).toBe(200);
    await signIn(t, member.login, 'fresh-pass-77');

    const created = await coach
      .post('/api/v1/manage/users')
      .send({ firstName: 'А', lastName: 'Өчүрүлөт', role: 'CAPTAIN', login: 'gone.captain' });
    expect(created.status).toBe(201);
    expect((await coach.delete(`/api/v1/manage/users/${created.body.user.id}`)).status).toBe(200);
    expect(await t.prisma.user.count({ where: { login: 'gone.captain' } })).toBe(0);
  });

  it('the head coach creates a coach and a captain for that coach', async () => {
    const head = await signIn(t, demo.headCoach.login);
    const coach = await head
      .post('/api/v1/manage/users')
      .send({ firstName: 'Жаңы', lastName: 'Тренер', role: 'COACH', login: 'new.coach' });
    expect(coach.status).toBe(201);
    const captain = await head.post('/api/v1/manage/users').send({
      firstName: 'Жаңы',
      lastName: 'Баш',
      role: 'CAPTAIN',
      coachId: coach.body.user.id,
    });
    expect(captain.status).toBe(201);
    const team = await t.prisma.team.findUnique({ where: { id: captain.body.user.team.id } });
    expect(team?.coachId).toBe(coach.body.user.id);

    // a coach who still leads a team cannot be deleted
    const blocked = await head.delete(`/api/v1/manage/users/${coach.body.user.id}`);
    expect(blocked.status).toBe(409);
    expect(blocked.body.code).toBe('COACH_HAS_TEAMS');
  });

  it('the head coach cannot manage administrators, inspectors or themselves', async () => {
    const head = await signIn(t, demo.headCoach.login);
    const admin = await t.prisma.user.findUnique({ where: { login: ADMIN.login } });
    for (const id of [admin!.id, demo.inspector.id, demo.headCoach.id]) {
      expect((await head.delete(`/api/v1/manage/users/${id}`)).status).toBe(404);
    }
    const asAdmin = await head
      .post('/api/v1/manage/users')
      .send({ firstName: 'А', lastName: 'Б', role: 'ADMIN' });
    expect(asAdmin.status).toBe(400);
  });

  it('the head coach links a member to another captain and a captain to another coach', async () => {
    const head = await signIn(t, demo.headCoach.login);
    const create = async (body: object) => {
      const res = await head.post('/api/v1/manage/users').send(body);
      expect(res.status).toBe(201);
      return res.body.user as { id: string; team: { id: string } | null };
    };
    const newCoach = await create({ firstName: 'Т', lastName: 'Жаңы', role: 'COACH' });
    const capA = await create({
      firstName: 'А',
      lastName: 'Биринчи',
      role: 'CAPTAIN',
      coachId: demo.coaches[0]!.id,
    });
    const capB = await create({
      firstName: 'Б',
      lastName: 'Экинчи',
      role: 'CAPTAIN',
      coachId: demo.coaches[0]!.id,
    });
    const member = await create({
      firstName: 'У',
      lastName: 'Катышуучу',
      role: 'MEMBER',
      teamId: capA.team!.id,
    });

    const moved = await head
      .post(`/api/v1/manage/users/${member.id}/assign`)
      .send({ captainId: capB.id });
    expect(moved.status).toBe(200);
    expect(moved.body.team.id).toBe(capB.team!.id);

    const reassigned = await head
      .post(`/api/v1/manage/users/${capA.id}/assign`)
      .send({ coachId: newCoach.id });
    expect(reassigned.status).toBe(200);
    const team = await t.prisma.team.findUnique({ where: { id: capA.team!.id } });
    expect(team?.coachId).toBe(newCoach.id);

    // linking needs the right kind of target
    const wrong = await head
      .post(`/api/v1/manage/users/${member.id}/assign`)
      .send({ captainId: demo.coaches[1]!.id });
    expect(wrong.status).toBe(404);
  });

  it('a coach moves members only between own captains and cannot move captains', async () => {
    const coach = await signIn(t, demo.coaches[0]!.login);
    const create = async (body: object) => {
      const res = await coach.post('/api/v1/manage/users').send(body);
      expect(res.status).toBe(201);
      return res.body.user as { id: string; team: { id: string } | null };
    };
    const capA = await create({ firstName: 'А', lastName: 'Бир', role: 'CAPTAIN' });
    const capB = await create({ firstName: 'Б', lastName: 'Эки', role: 'CAPTAIN' });
    const member = await create({
      firstName: 'У',
      lastName: 'Мүчө',
      role: 'MEMBER',
      teamId: capA.team!.id,
    });

    const own = await coach
      .post(`/api/v1/manage/users/${member.id}/assign`)
      .send({ captainId: capB.id });
    expect(own.status).toBe(200);
    expect(own.body.team.id).toBe(capB.team!.id);

    const foreign = await coach
      .post(`/api/v1/manage/users/${member.id}/assign`)
      .send({ captainId: teamOfCoach1().captain.id });
    expect(foreign.status).toBe(404);
    const moveCaptain = await coach
      .post(`/api/v1/manage/users/${capA.id}/assign`)
      .send({ coachId: demo.coaches[1]!.id });
    expect(moveCaptain.status).toBe(403);
    // a member of another coach cannot be moved at all
    const stranger = teamOfCoach1().members[0]!;
    expect(
      (await coach.post(`/api/v1/manage/users/${stranger.id}/assign`).send({ captainId: capB.id }))
        .status,
    ).toBe(404);
  });

  it('a captain created without a team gets a team at once', async () => {
    const admin = await signIn(t, ADMIN.login, ADMIN.password);
    const res = await admin
      .post('/api/v1/admin/users')
      .send({ firstName: 'Жаңы', lastName: 'Командасыз', role: 'CAPTAIN' });
    expect(res.status).toBe(201);
    expect(res.body.user.team).not.toBeNull();
    const team = await t.prisma.team.findUnique({ where: { id: res.body.user.team.id } });
    expect(team?.captainId).toBe(res.body.user.id);
  });

  it('a captain who has no team yet can still add members: they land in the captain team', async () => {
    const bcrypt = await t.prisma.user.findUnique({ where: { id: demo.teams[0]!.captain.id } });
    const orphan = await t.prisma.user.create({
      data: {
        firstName: 'Эски',
        lastName: 'Капитан',
        login: 'orphan.captain',
        passwordHash: bcrypt!.passwordHash,
        role: 'CAPTAIN',
        teamId: null,
      },
    });
    const captain = await signIn(t, 'orphan.captain');
    expect((await captain.get('/api/v1/team')).status).toBe(200);
    const res = await captain
      .post('/api/v1/team/members')
      .send({ firstName: 'Жаңы', lastName: 'Мүчө' });
    expect(res.status).toBe(201);
    const team = await t.prisma.team.findUnique({ where: { captainId: orphan.id } });
    expect(team).not.toBeNull();
    expect(res.body.user.team.id).toBe(team!.id);
  });

  it('the head coach links a member to a captain who has no team: a team is opened', async () => {
    const head = await signIn(t, demo.headCoach.login);
    const bcrypt = await t.prisma.user.findUnique({ where: { id: demo.teams[0]!.captain.id } });
    const orphan = await t.prisma.user.create({
      data: {
        firstName: 'Командасыз',
        lastName: 'Башчы',
        login: 'orphan.two',
        passwordHash: bcrypt!.passwordHash,
        role: 'CAPTAIN',
      },
    });
    const loose = await t.prisma.user.create({
      data: {
        firstName: 'Эркин',
        lastName: 'Мүчө',
        login: 'loose.member',
        passwordHash: bcrypt!.passwordHash,
        role: 'MEMBER',
      },
    });
    const res = await head
      .post(`/api/v1/manage/users/${loose.id}/assign`)
      .send({ captainId: orphan.id });
    expect(res.status).toBe(200);
    const team = await t.prisma.team.findUnique({ where: { captainId: orphan.id } });
    expect(res.body.team.id).toBe(team!.id);
  });

  it('the head coach can lead a team too, and sees the weekly table of its people', async () => {
    const head = await signIn(t, demo.headCoach.login);
    const cap = await head
      .post('/api/v1/manage/users')
      .send({ firstName: 'Б', lastName: 'Өзүнө', role: 'CAPTAIN', coachId: demo.headCoach.id });
    expect(cap.status).toBe(201);
    const team = await t.prisma.team.findUnique({ where: { id: cap.body.user.team.id } });
    expect(team?.coachId).toBe(demo.headCoach.id);

    const member = await head
      .post('/api/v1/manage/users')
      .send({ firstName: 'У', lastName: 'Мүчө', role: 'MEMBER', teamId: cap.body.user.team.id });
    expect(member.status).toBe(201);
    // the full table of the week of that member opens read-only for the head coach
    const week = await head.get(`/api/v1/people/${member.body.user.id}/week/2026-10-07`);
    expect(week.status).toBe(200);
    expect(week.body.days.every((d: { editable: boolean }) => d.editable === false)).toBe(true);
  });

  it('members, captains and coaches always keep a diary, even if the flag is switched off', async () => {
    const admin = await signIn(t, ADMIN.login, ADMIN.password);
    const created = await admin.post('/api/v1/admin/users').send({
      firstName: 'А',
      lastName: 'Дневниксиз',
      role: 'CAPTAIN',
      tracksDaily: false,
    });
    expect(created.status).toBe(201);
    expect(created.body.user.tracksDaily).toBe(true);
    const off = await admin
      .patch(`/api/v1/admin/users/${created.body.user.id}`)
      .send({ tracksDaily: false });
    expect(off.status).toBe(200);
    expect(off.body.tracksDaily).toBe(true);
    // the administrator may still decide for themselves-like roles
    const inspector = await admin.post('/api/v1/admin/users').send({
      firstName: 'Т',
      lastName: 'Текшерүүчү',
      role: 'INSPECTOR',
      tracksDaily: true,
    });
    expect(inspector.body.user.tracksDaily).toBe(true);
  });

  it('a login of a disabled account is given away on creation', async () => {
    const admin = await signIn(t, ADMIN.login, ADMIN.password);
    const first = await admin
      .post('/api/v1/admin/users')
      .send({ firstName: 'А', lastName: 'Б', role: 'MEMBER', login: 'reuse.me' });
    expect(first.status).toBe(201);
    await admin.delete(`/api/v1/admin/users/${first.body.user.id}`); // disables
    const second = await admin
      .post('/api/v1/admin/users')
      .send({ firstName: 'В', lastName: 'Г', role: 'MEMBER', login: 'reuse.me' });
    expect(second.status).toBe(201);
    expect(second.body.user.login).toBe('reuse.me');
    // an active holder still blocks the login
    const third = await admin
      .post('/api/v1/admin/users')
      .send({ firstName: 'Д', lastName: 'Е', role: 'MEMBER', login: 'reuse.me' });
    expect(third.status).toBe(409);
    expect(third.body.code).toBe('LOGIN_TAKEN');
  });

  it('the administrator deletes a disabled user for good, an active one first needs disabling', async () => {
    const admin = await signIn(t, ADMIN.login, ADMIN.password);
    const created = await admin
      .post('/api/v1/admin/users')
      .send({ firstName: 'А', lastName: 'Б', role: 'MEMBER', login: 'purge.me' });
    const id = created.body.user.id as string;
    const active = await admin.delete(`/api/v1/admin/users/${id}?permanent=true`);
    expect(active.status).toBe(409);
    expect(active.body.code).toBe('USER_NOT_DISABLED');
    await admin.delete(`/api/v1/admin/users/${id}`);
    expect((await admin.delete(`/api/v1/admin/users/${id}?permanent=true`)).status).toBe(200);
    expect(await t.prisma.user.count({ where: { id } })).toBe(0);
  });
});
