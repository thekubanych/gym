import { type DemoSeedResult } from '@club/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ReminderService } from '../src/push/reminder.service';
import { SettingsService } from '../src/settings/settings.service';
import { createTestApp, DEFAULT_NOW, seedClub, signIn, type TestApp } from './helpers';

const keys = { p256dh: 'BPublicKeyOfTheDevice', auth: 'authSecret' };
const endpoint = (name: string) => `https://push.example.test/${name}`;

describe('push notifications', () => {
  let t: TestApp;
  let demo: DemoSeedResult;
  let reminders: ReminderService;

  beforeAll(async () => {
    t = await createTestApp();
    reminders = t.app.get(ReminderService);
  });
  afterAll(() => t.close());
  beforeEach(async () => {
    t.clock.set(DEFAULT_NOW);
    demo = await seedClub(t.prisma);
    t.push.sent = [];
    t.push.statuses.clear();
    t.push.configured = true;
  });

  const subscribe = async (login: string, name: string, locale = 'ky') => {
    const agent = await signIn(t, login);
    const res = await agent
      .post('/api/v1/push/subscriptions')
      .send({ endpoint: endpoint(name), keys, locale });
    expect(res.status).toBe(200);
    return agent;
  };

  it('stores one subscription per device and sends a neutral test notification', async () => {
    const member = demo.teams[0]!.members[0]!;
    const agent = await subscribe(member.login, 'phone', 'ru');
    await subscribe(member.login, 'phone', 'ru'); // the same device again
    expect(await t.prisma.pushSubscription.count()).toBe(1);

    const res = await agent.post('/api/v1/push/test');
    expect(res.body).toEqual({ sent: 1 });
    const [msg] = t.push.sent;
    expect(msg!.payload).toEqual({
      title: 'Клуб',
      body: 'Напоминания работают',
      url: '/today',
      tag: 'test',
    });
    // Nothing personal on a locked screen.
    expect(JSON.stringify(msg!.payload)).not.toContain(member.lastName);

    await agent.delete('/api/v1/push/subscriptions').send({ endpoint: endpoint('phone') });
    expect(await t.prisma.pushSubscription.count()).toBe(0);
  });

  it('moves a device to the user who signed in on it', async () => {
    await subscribe(demo.teams[0]!.members[0]!.login, 'shared');
    await subscribe(demo.teams[0]!.members[1]!.login, 'shared');
    const sub = await t.prisma.pushSubscription.findFirstOrThrow();
    expect(sub.userId).toBe(demo.teams[0]!.members[1]!.id);
  });

  it('removes subscriptions the push service no longer knows (404/410)', async () => {
    const agent = await subscribe(demo.teams[0]!.members[0]!.login, 'old');
    t.push.statuses.set(endpoint('old'), 410);
    expect((await agent.post('/api/v1/push/test')).body).toEqual({ sent: 0 });
    expect(await t.prisma.pushSubscription.count()).toBe(0);
  });

  it('answers when the server has no VAPID keys', async () => {
    const agent = await subscribe(demo.teams[0]!.members[0]!.login, 'p');
    t.push.configured = false;
    const res = await agent.post('/api/v1/push/test');
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('PUSH_NOT_CONFIGURED');
  });

  it('reminds everyone at 20:00 and only those who have not filled in at 22:00', async () => {
    const team = demo.teams[0]!;
    // On the seeded day: the captain met the minimum, member 1 is below, member 2 has nothing.
    await subscribe(team.captain.login, 'captain');
    await subscribe(team.members[0]!.login, 'below', 'ru');
    await subscribe(team.members[1]!.login, 'empty');
    await subscribe(demo.coaches[0]!.login, 'coach'); // keeps no diary

    t.clock.set('2026-10-10T13:59:00Z'); // 19:59 in Bishkek
    expect(await reminders.tick()).toEqual({ kind: null, sent: 0 });

    t.clock.set('2026-10-10T14:00:20Z'); // 20:00
    expect(await reminders.tick()).toEqual({ kind: 'first', sent: 3 });
    const first = new Map(t.push.sent.map((m) => [m.endpoint, m.payload.body]));
    expect(first.get(endpoint('below'))).toBe('Пора внести тренировку за сегодня');
    expect(first.get(endpoint('empty'))).toBe('Бүгүнкү машыгууну киргизүүгө убакыт келди');
    // The captain's plan of today is not marked yet: the reminder mentions it.
    expect(first.get(endpoint('captain'))).toBe(
      'Бүгүнкү машыгууну киргизип, жумалык планды белгилөөгө убакыт келди',
    );
    expect(first.has(endpoint('coach'))).toBe(false);

    // A second API instance in the same minute sends nothing.
    expect(await reminders.tick()).toEqual({ kind: 'first', sent: 0, skipped: true });

    t.push.sent = [];
    t.clock.set('2026-10-10T16:00:05Z'); // 22:00
    expect(await reminders.tick()).toEqual({ kind: 'second', sent: 1 });
    expect(t.push.sent.map((m) => m.endpoint)).toEqual([endpoint('empty')]);
  });

  it('follows the reminder times from the settings', async () => {
    await subscribe(demo.teams[0]!.members[1]!.login, 'empty');
    await t.prisma.setting.update({
      where: { key: 'reminderFirstTime' },
      data: { value: '19:30' },
    });
    t.app.get(SettingsService).invalidate();

    t.clock.set('2026-10-10T14:00:00Z'); // 20:00 is no longer a reminder time
    expect(await reminders.tick()).toEqual({ kind: null, sent: 0 });
    t.clock.set('2026-10-10T13:30:00Z'); // 19:30
    expect(await reminders.tick()).toEqual({ kind: 'first', sent: 1 });
    t.app.get(SettingsService).invalidate();
  });
});
