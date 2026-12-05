import { type DemoSeedResult } from '@club/db';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ADMIN,
  cookieNames,
  createTestApp,
  DEFAULT_NOW,
  DEMO_PASSWORD,
  seedClub,
  signIn,
  type TestApp,
} from './helpers';

describe('auth', () => {
  let t: TestApp;
  let demo: DemoSeedResult;

  beforeAll(async () => {
    t = await createTestApp();
    demo = await seedClub(t.prisma);
  });
  afterAll(() => t.close());
  beforeEach(async () => {
    t.clock.set(DEFAULT_NOW);
    await t.prisma.loginThrottle.deleteMany();
  });

  it('signs in with login and password and sets httpOnly cookies', async () => {
    const member = demo.teams[0]!.members[0]!;
    const res = await t
      .http()
      .post('/api/v1/auth/login')
      .send({ login: member.login, password: DEMO_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: member.id, role: 'MEMBER', tracksDaily: true });
    expect(res.body.club).toMatchObject({
      name: 'Клуб',
      timeZone: 'Asia/Bishkek',
      today: '2026-10-10',
    });
    expect(res.body.user).not.toHaveProperty('passwordHash');
    expect(cookieNames(res).sort()).toEqual(['cp_access', 'cp_auth', 'cp_refresh']);
    for (const c of res.headers['set-cookie'] as unknown as string[]) {
      expect(c).toMatch(/HttpOnly/);
      expect(c).toMatch(/SameSite=Lax/);
    }
  });

  it('does not reveal whether a login exists', async () => {
    const wrongPassword = await t
      .http()
      .post('/api/v1/auth/login')
      .send({ login: ADMIN.login, password: 'wrong-password' });
    const unknownLogin = await t
      .http()
      .post('/api/v1/auth/login')
      .send({ login: 'nobody999', password: 'wrong-password' });
    expect(wrongPassword.status).toBe(401);
    expect(unknownLogin.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownLogin.body);
    expect(wrongPassword.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('pauses sign-in for 15 minutes after 5 failures for a login + IP pair', async () => {
    const login = demo.coaches[0]!.login;
    const attempt = (password: string, ip = '10.0.0.1') =>
      t.http().post('/api/v1/auth/login').set('X-Forwarded-For', ip).send({ login, password });

    for (let i = 1; i <= 4; i++) expect((await attempt('wrong')).status).toBe(401);
    const fifth = await attempt('wrong');
    expect(fifth.status).toBe(429);
    expect(fifth.body.code).toBe('LOGIN_LOCKED');
    expect(fifth.headers['retry-after']).toBe('900');

    // Even the right password waits while the pair is paused.
    expect((await attempt(DEMO_PASSWORD)).status).toBe(429);
    // Another IP is not affected.
    expect((await attempt(DEMO_PASSWORD, '10.0.0.2')).status).toBe(200);

    t.clock.advanceMinutes(16);
    expect((await attempt(DEMO_PASSWORD)).status).toBe(200);
  });

  it('returns the current user on /me and closes the session on logout', async () => {
    const agent = await signIn(t, demo.headCoach.login);
    const me = await agent.get('/api/v1/me');
    expect(me.status).toBe(200);
    expect(me.body.user).toMatchObject({ role: 'HEAD_COACH', tracksDaily: false });

    const accessCookie = (me.request as unknown as { cookies: string }).cookies;
    await agent.post('/api/v1/auth/logout').expect(200);
    expect((await agent.get('/api/v1/me')).status).toBe(401);

    // A copy of the old access token no longer works either: the session is revoked.
    const replay = await request(t.app.getHttpServer())
      .get('/api/v1/me')
      .set('Cookie', accessCookie);
    expect(replay.status).toBe(401);
  });

  it('expires the access token after 15 minutes and renews it with the refresh token', async () => {
    const agent = await signIn(t, demo.teams[1]!.captain.login);
    t.clock.advanceMinutes(16);
    expect((await agent.get('/api/v1/me')).status).toBe(401);
    expect((await agent.post('/api/v1/auth/refresh')).status).toBe(200);
    expect((await agent.get('/api/v1/me')).status).toBe(200);
  });

  it('rotates the refresh token: an old one stops working', async () => {
    const agent = await signIn(t, demo.teams[1]!.members[0]!.login);
    const login = await agent.post('/api/v1/auth/refresh');
    expect(login.status).toBe(200);
    const oldRefresh = (login.request as unknown as { cookies: string }).cookies;
    expect((await agent.post('/api/v1/auth/refresh')).status).toBe(200);

    const replay = await request(t.app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', oldRefresh);
    expect(replay.status).toBe(401);
    expect(cookieNames(replay)).toContain('cp_auth');
  });

  it('refuses sign-in for a deactivated user and ends their sessions', async () => {
    const member = demo.teams[2]!.members[2]!;
    const agent = await signIn(t, member.login);
    await t.prisma.user.update({ where: { id: member.id }, data: { isActive: false } });
    expect((await agent.get('/api/v1/me')).status).toBe(401);
    const res = await t
      .http()
      .post('/api/v1/auth/login')
      .send({ login: member.login, password: DEMO_PASSWORD });
    expect(res.status).toBe(401);
    await t.prisma.user.update({ where: { id: member.id }, data: { isActive: true } });
  });

  it('serves the club name publicly for the sign-in page', async () => {
    const res = await t.http().get('/api/v1/auth/club');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ name: 'Клуб' });
  });
});
