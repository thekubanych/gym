import { type DemoSeedResult } from '@club/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ADMIN, createTestApp, seedClub, signIn, type TestApp } from './helpers';

const keys = { p256dh: 'BPublicKeyOfTheDevice', auth: 'authSecret' };

describe('notices', () => {
  let t: TestApp;
  let demo: DemoSeedResult;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());
  beforeEach(async () => {
    demo = await seedClub(t.prisma);
    t.push.sent = [];
  });

  it('head coach writes to every captain: inbox, push and the sent list', async () => {
    const captain = demo.teams[0]!.captain;
    const captainAgent = await signIn(t, captain.login);
    await captainAgent
      .post('/api/v1/push/subscriptions')
      .send({ endpoint: 'https://push.example.test/captain', keys, locale: 'ru' });

    const head = await signIn(t, demo.headCoach.login);
    const res = await head
      .post('/api/v1/notices')
      .send({ audience: 'captains', body: 'Завтра сбор в 9:00' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ recipients: 3, delivered: 1 });
    expect(t.push.sent).toHaveLength(1);
    expect(t.push.sent[0]!.payload).toMatchObject({
      title: 'Айбек Осмонов',
      body: 'Завтра сбор в 9:00',
      url: '/notices',
    });

    const inbox = await captainAgent.get('/api/v1/notices');
    expect(inbox.body.unread).toBe(1);
    expect(inbox.body.notices[0]).toMatchObject({
      body: 'Завтра сбор в 9:00',
      sender: { role: 'HEAD_COACH' },
      readAt: null,
    });
    expect((await captainAgent.get('/api/v1/me')).body.unreadNotices).toBe(1);

    await captainAgent.post('/api/v1/notices/read').send({});
    expect((await captainAgent.get('/api/v1/notices')).body.unread).toBe(0);

    const sent = await head.get('/api/v1/notices/sent');
    expect(sent.body[0]).toMatchObject({ audience: 'captains', recipients: 3, read: 1 });

    // A member never received it.
    const member = await signIn(t, demo.teams[0]!.members[0]!.login);
    expect((await member.get('/api/v1/notices')).body.notices).toHaveLength(0);
  });

  it('head coach reaches the coaches, everyone and chosen people', async () => {
    const head = await signIn(t, demo.headCoach.login);
    const coaches = await head.post('/api/v1/notices').send({ audience: 'coaches', body: 'a' });
    expect(coaches.body.recipients).toBe(2);
    // Everyone except the sender: admin, inspector, 2 coaches, 16 people of the teams.
    const all = await head.post('/api/v1/notices').send({ audience: 'all', body: 'b' });
    expect(all.body.recipients).toBe(20);
    const people = await head.post('/api/v1/notices').send({
      audience: 'people',
      userIds: [demo.teams[2]!.members[0]!.id, demo.coaches[1]!.id],
      body: 'c',
    });
    expect(people.body.recipients).toBe(2);
  });

  it('coach writes only within own teams', async () => {
    const coach = await signIn(t, demo.coaches[1]!.login); // leads team 3 only
    const all = await coach.post('/api/v1/notices').send({ audience: 'all', body: 'x' });
    expect(all.body.recipients).toBe(4);
    const members = await coach.post('/api/v1/notices').send({ audience: 'members', body: 'x' });
    expect(members.body.recipients).toBe(3);

    expect(
      (await coach.post('/api/v1/notices').send({ audience: 'coaches', body: 'x' })).status,
    ).toBe(404);
    expect(
      (
        await coach
          .post('/api/v1/notices')
          .send({ audience: 'teams', teamIds: [demo.teams[0]!.id], body: 'x' })
      ).status,
    ).toBe(404);
    expect(
      (
        await coach
          .post('/api/v1/notices')
          .send({ audience: 'people', userIds: [demo.teams[0]!.members[0]!.id], body: 'x' })
      ).status,
    ).toBe(404);

    const audience = await coach.get('/api/v1/notices/audience');
    expect(audience.body.kinds).not.toContain('coaches');
    expect(audience.body.teams.map((x: { id: string }) => x.id)).toEqual([demo.teams[2]!.id]);
    expect(audience.body.people).toHaveLength(4);
  });

  it('a captain writes to the own team only: everyone or chosen members', async () => {
    const team = demo.teams[0]!;
    const captain = await signIn(t, team.captain.login);
    const audience = await captain.get('/api/v1/notices/audience');
    expect(audience.status).toBe(200);
    expect(audience.body.kinds).toEqual(['all', 'people']);
    expect(audience.body.people.map((p: { id: string }) => p.id).sort()).toEqual(
      team.members.map((m) => m.id).sort(),
    );

    const all = await captain
      .post('/api/v1/notices')
      .send({ audience: 'all', body: 'Сбор в 7:00' });
    expect(all.status).toBe(201);
    expect(all.body.recipients).toBe(team.members.length);
    const member = await signIn(t, team.members[0]!.login);
    expect((await member.get('/api/v1/notices')).body.notices[0].body).toBe('Сбор в 7:00');
    const stranger = await signIn(t, demo.teams[1]!.members[0]!.login);
    expect((await stranger.get('/api/v1/notices')).body.notices).toHaveLength(0);

    const one = await captain
      .post('/api/v1/notices')
      .send({ audience: 'people', userIds: [team.members[1]!.id], body: 'Тебе' });
    expect(one.body.recipients).toBe(1);
    // Nobody outside the own team, and no club-wide kinds.
    expect(
      (
        await captain
          .post('/api/v1/notices')
          .send({ audience: 'people', userIds: [demo.teams[1]!.members[0]!.id], body: 'x' })
      ).status,
    ).toBe(404);
    for (const audience of ['captains', 'members', 'coaches']) {
      expect((await captain.post('/api/v1/notices').send({ audience, body: 'x' })).status).toBe(
        404,
      );
    }
    expect((await captain.get('/api/v1/notices/sent')).body).toHaveLength(2);
  });

  it('members and the inspector do not send', async () => {
    for (const login of [demo.teams[0]!.members[0]!.login, demo.inspector.login]) {
      const agent = await signIn(t, login);
      expect(
        (await agent.post('/api/v1/notices').send({ audience: 'all', body: 'x' })).status,
      ).toBe(403);
    }
    const admin = await signIn(t, ADMIN.login, ADMIN.password);
    expect(
      (await admin.post('/api/v1/notices').send({ audience: 'teams', body: 'x' })).status,
    ).toBe(400);
  });
});
