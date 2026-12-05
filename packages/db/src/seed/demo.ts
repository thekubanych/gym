import {
  addDays,
  computeDay,
  computeWeekToDate,
  DAY_STATUSES,
  type DayStatus,
  type IsoDate,
  isoDateToUtcDate,
  makeLogin,
  PASSWORD_HASH_PARAMS,
  weekDates,
  weekStartOf,
} from '@club/shared';
import argon2 from 'argon2';
import { type PrismaClient, type Role } from '../generated/prisma/client';

/**
 * Demo club for local development and tests: one head coach, two coaches,
 * three teams, days for the last two weeks with a fixed status pattern.
 * Requires the dictionaries to be seeded first.
 */

interface Person {
  firstName: string;
  lastName: string;
  digits: number;
}

const HEAD_COACH: Person = { firstName: 'Айбек', lastName: 'Осмонов', digits: 100 };
const INSPECTOR: Person = { firstName: 'Самат', lastName: 'Исаков', digits: 400 };
/** Cleanliness categories of the demo club (labels equal codes, see CLAUDE.md). */
const CLEANLINESS_CATEGORIES = [
  { label: 'К1', maxScore: 5 },
  { label: 'К2', maxScore: 5 },
  { label: 'К3', maxScore: 10 },
];
const COACHES: Person[] = [
  { firstName: 'Нурлан', lastName: 'Бакиров', digits: 101 },
  { firstName: 'Динара', lastName: 'Садыкова', digits: 102 },
];
const TEAMS: Array<{ name: string; coach: number; captain: Person; members: Person[] }> = [
  {
    name: 'Команда 1',
    coach: 0,
    captain: { firstName: 'Эрлан', lastName: 'Жумабаев', digits: 201 },
    members: [
      { firstName: 'Адилет', lastName: 'Мамытов', digits: 301 },
      { firstName: 'Бекзат', lastName: 'Кадыров', digits: 302 },
      { firstName: 'Тилек', lastName: 'Абдыкалыков', digits: 303 },
      { firstName: 'Нурбек', lastName: 'Шаршеев', digits: 304 },
      { firstName: 'Эмир', lastName: 'Сатаров', digits: 305 },
    ],
  },
  {
    name: 'Команда 2',
    coach: 0,
    captain: { firstName: 'Азамат', lastName: 'Токтосунов', digits: 202 },
    members: [
      { firstName: 'Айдана', lastName: 'Эсенова', digits: 311 },
      { firstName: 'Мээрим', lastName: 'Курманова', digits: 312 },
      { firstName: 'Жибек', lastName: 'Асанова', digits: 313 },
      { firstName: 'Нургүл', lastName: 'Төрөбекова', digits: 314 },
      { firstName: 'Сезим', lastName: 'Алымкулова', digits: 315 },
    ],
  },
  {
    name: 'Команда 3',
    coach: 1,
    captain: { firstName: 'Бакыт', lastName: 'Үсөнов', digits: 203 },
    members: [
      { firstName: 'Улан', lastName: 'Бообеков', digits: 321 },
      { firstName: 'Талант', lastName: 'Ыбыраев', digits: 322 },
      { firstName: 'Мирлан', lastName: 'Өмүров', digits: 323 },
    ],
  },
];

const HISTORY_DAYS = 14;

export interface DemoUser {
  id: string;
  login: string;
  firstName: string;
  lastName: string;
}

export interface DemoSeedResult {
  password: string;
  headCoach: DemoUser;
  inspector: DemoUser;
  coaches: DemoUser[];
  teams: Array<{
    id: string;
    name: string;
    coachId: string;
    captain: DemoUser;
    members: DemoUser[];
  }>;
  /** Status counts of tracked users for `today`, as written by the seed. */
  expectedToday: Record<DayStatus, number>;
}

type DayKind = 'exact' | 'short' | 'empty' | 'extra';
const PATTERN: DayKind[] = ['exact', 'short', 'empty', 'extra'];

/** Kind of the demo day for the user with this index, `daysAgo` days back. */
export function demoDayKind(userIndex: number, daysAgo: number): DayKind {
  return PATTERN[(userIndex + daysAgo) % PATTERN.length]!;
}

export async function seedDemo(
  prisma: PrismaClient,
  options: { today: IsoDate; password: string },
): Promise<DemoSeedResult> {
  const { today, password } = options;
  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id,
    ...PASSWORD_HASH_PARAMS,
  });

  const exercises = await prisma.exercise.findMany({ orderBy: { sortOrder: 'asc' } });
  if (exercises.length === 0) throw new Error('Seed the dictionaries before the demo club');

  const createUser = async (p: Person, role: Role, teamId: string | null): Promise<DemoUser> => {
    const tracksDaily = role === 'MEMBER' || role === 'CAPTAIN';
    const user = await prisma.user.create({
      data: {
        firstName: p.firstName,
        lastName: p.lastName,
        login: makeLogin(p.lastName, p.digits),
        passwordHash,
        role,
        tracksDaily,
        teamId,
      },
    });
    return { id: user.id, login: user.login, firstName: user.firstName, lastName: user.lastName };
  };

  const headCoach = await createUser(HEAD_COACH, 'HEAD_COACH', null);
  const inspector = await createUser(INSPECTOR, 'INSPECTOR', null);
  for (const [i, c] of CLEANLINESS_CATEGORIES.entries()) {
    await prisma.cleanlinessCategory.create({ data: { ...c, sortOrder: (i + 1) * 10 } });
  }
  const coaches: DemoUser[] = [];
  for (const c of COACHES) coaches.push(await createUser(c, 'COACH', null));

  const teams: DemoSeedResult['teams'] = [];
  for (const t of TEAMS) {
    const coach = coaches[t.coach]!;
    const team = await prisma.team.create({ data: { name: t.name, coachId: coach.id } });
    const captain = await createUser(t.captain, 'CAPTAIN', team.id);
    await prisma.team.update({ where: { id: team.id }, data: { captainId: captain.id } });
    const members: DemoUser[] = [];
    for (const m of t.members) members.push(await createUser(m, 'MEMBER', team.id));
    teams.push({ id: team.id, name: t.name, coachId: coach.id, captain, members });
  }

  // Days of every tracked user for the last two weeks.
  const expectedToday = Object.fromEntries(DAY_STATUSES.map((s) => [s, 0])) as Record<
    DayStatus,
    number
  >;
  const tracked = teams.flatMap((t) => [
    { user: t.captain, captainId: t.captain.id, isCaptain: true },
    ...t.members.map((m) => ({ user: m, captainId: t.captain.id, isCaptain: false })),
  ]);
  const scoring = exercises.map((e) => ({ ...e, fullValue: e.fullValue ?? null }));

  for (const [u, { user, captainId, isCaptain }] of tracked.entries()) {
    // Oldest first: the minimum is weekly, so a day's status depends on the days before it.
    const weeks = new Map<IsoDate, Array<Record<string, number>>>();
    // What the overview shows today: the latest filled day of the current week.
    let thisWeek: DayStatus = 'NOT_FILLED';
    for (let daysAgo = HISTORY_DAYS - 1; daysAgo >= 0; daysAgo--) {
      const date = addDays(today, -daysAgo);
      const kind = demoDayKind(u, daysAgo);
      if (kind === 'empty') continue;
      const values: Record<string, number> = {};
      exercises.forEach((e, i) => {
        if (kind === 'exact') values[e.id] = e.minValue;
        else if (kind === 'extra') values[e.id] = Math.ceil(e.minValue * 1.5);
        else values[e.id] = i === exercises.length - 1 ? 0 : e.minValue;
      });
      const result = computeDay(scoring, values);
      const week = weeks.get(weekStartOf(date)) ?? [];
      week.push(values);
      weeks.set(weekStartOf(date), week);
      const status = computeWeekToDate(scoring, week).status;
      if (weekStartOf(date) === weekStartOf(today) && status !== 'NOT_FILLED') thisWeek = status;
      // Some older days of members were entered by their captain.
      const enteredById = !isCaptain && daysAgo >= 2 && u % 3 === 0 ? captainId : user.id;
      await prisma.dailyLog.create({
        data: {
          userId: user.id,
          date: isoDateToUtcDate(date),
          totalPoints: result.totalPoints,
          status,
          entries: {
            create: exercises.map((e) => ({
              exerciseId: e.id,
              value: values[e.id] ?? 0,
              points: (values[e.id] ?? 0) * e.pointsPerUnit,
              pointsPerUnitSnapshot: e.pointsPerUnit,
              minValueSnapshot: e.minValue,
              enteredById,
            })),
          },
        },
      });
    }
    expectedToday[thisWeek] += 1;
  }

  // The plan of the current week of the first team, marked up to yesterday.
  const firstTeam = teams[0]!;
  const weekStart = weekStartOf(today);
  const items = await prisma.planItem.findMany({ orderBy: { sortOrder: 'asc' } });
  const plan = await prisma.weeklyPlan.create({
    data: { teamId: firstTeam.id, weekStart: isoDateToUtcDate(weekStart) },
  });
  const pastDates = weekDates(weekStart).filter((d) => d < today);
  const daily = items.filter((i) => i.block === 'DAILY_CHECK');
  await prisma.planCheck.createMany({
    data: daily.flatMap((item, i) =>
      pastDates.map((date, j) => ({
        weeklyPlanId: plan.id,
        planItemId: item.id,
        date: isoDateToUtcDate(date),
        done: (i + j) % 3 !== 0,
      })),
    ),
  });
  const counters = items.filter((i) => i.block === 'WEEKLY_COUNT');
  await prisma.planValue.createMany({
    data: counters.map((item, i) => ({ weeklyPlanId: plan.id, planItemId: item.id, count: i + 1 })),
  });

  return { password, headCoach, inspector, coaches, teams, expectedToday };
}
