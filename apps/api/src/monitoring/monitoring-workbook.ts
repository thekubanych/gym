import {
  type CellState,
  type ProgressStatus,
  type ReportLocale,
  type RequirementState,
} from '@club/shared';
import ExcelJS from 'exceljs';
import { type MonitoringExportData } from './monitoring.service';

const L = {
  ru: {
    sheets: {
      progress: 'Прогресс',
      requirements: 'Минимумы',
      incomplete: 'Невыполненное',
      done: 'Выполненное',
    },
    name: 'Имя',
    login: 'Логин',
    role: 'Роль',
    roles: { MEMBER: 'Участник', CAPTAIN: 'Капитан', COACH: 'Тренер' } as Record<string, string>,
    team: 'Команда',
    captain: 'Капитан',
    coach: 'Тренер',
    assigned: 'Всего заданий',
    completed: 'Выполнено',
    incomplete: 'Не выполнено до конца',
    pending: 'Ожидает',
    missed: 'Пропущено',
    minAchieved: 'Минимум достигнут',
    minNotAchieved: 'Минимум не достигнут',
    percent: 'Выполнение, %',
    minPercent: 'Достижение минимумов, %',
    points: 'Баллы',
    status: 'Статус',
    statuses: {
      ON_TRACK: 'В норме',
      AT_RISK: 'Под риском',
      BEHIND: 'Отстаёт',
      NOT_STARTED: 'Не начато',
    } as Record<ProgressStatus, string>,
    exercise: 'Упражнение',
    minPerDay: 'Минимум в день',
    perUnit: 'Балл за единицу',
    minPoints: 'Баллы по минимуму',
    actualPoints: 'Баллы фактически',
    days: 'Дней',
    daysAchieved: 'Дней с минимумом',
    required: 'Нужно по минимуму',
    actual: 'Фактически',
    missing: 'Не хватает',
    requirement: {
      ACHIEVED: 'Достигнуто',
      NOT_ACHIEVED: 'Не достигнуто',
      IN_PROGRESS: 'В процессе',
      NOT_STARTED: 'Не начато',
    } as Record<RequirementState, string>,
    date: 'Дата',
    min: 'Минимум',
    value: 'Значение',
    state: 'Состояние',
    cell: {
      DONE: 'Выполнено',
      INCOMPLETE: 'Не выполнено до конца',
      MISSED: 'Пропущено',
      PENDING: 'Ожидает',
    } as Record<CellState, string>,
    enteredAt: 'Внесено',
    enteredBy: 'Внёс',
  },
  ky: {
    sheets: {
      progress: 'Прогресс',
      requirements: 'Минимумдар',
      incomplete: 'Аткарылбаган',
      done: 'Аткарылган',
    },
    name: 'Аты-жөнү',
    login: 'Логин',
    role: 'Ролу',
    roles: { MEMBER: 'Катышуучу', CAPTAIN: 'Капитан', COACH: 'Машыктыруучу' } as Record<
      string,
      string
    >,
    team: 'Команда',
    captain: 'Капитан',
    coach: 'Машыктыруучу',
    assigned: 'Бардык тапшырма',
    completed: 'Аткарылды',
    incomplete: 'Толук аткарылган жок',
    pending: 'Күтүүдө',
    missed: 'Калтырылды',
    minAchieved: 'Минимум аткарылды',
    minNotAchieved: 'Минимум аткарылган жок',
    percent: 'Аткаруу, %',
    minPercent: 'Минимумга жетүү, %',
    points: 'Упай',
    status: 'Абалы',
    statuses: {
      ON_TRACK: 'Нормада',
      AT_RISK: 'Тобокелде',
      BEHIND: 'Артта',
      NOT_STARTED: 'Башталган жок',
    } as Record<ProgressStatus, string>,
    exercise: 'Көнүгүү',
    minPerDay: 'Күнүнө минимум',
    perUnit: 'Бирдик үчүн упай',
    minPoints: 'Минимум боюнча упай',
    actualPoints: 'Иш жүзүндөгү упай',
    days: 'Күн',
    daysAchieved: 'Минимум аткарылган күн',
    required: 'Минимум боюнча керек',
    actual: 'Иш жүзүндө',
    missing: 'Жетишпейт',
    requirement: {
      ACHIEVED: 'Жетилди',
      NOT_ACHIEVED: 'Жетилген жок',
      IN_PROGRESS: 'Жүрүп жатат',
      NOT_STARTED: 'Башталган жок',
    } as Record<RequirementState, string>,
    date: 'Күнү',
    min: 'Минимум',
    value: 'Мааниси',
    state: 'Абалы',
    cell: {
      DONE: 'Аткарылды',
      INCOMPLETE: 'Толук аткарылган жок',
      MISSED: 'Калтырылды',
      PENDING: 'Күтүүдө',
    } as Record<CellState, string>,
    enteredAt: 'Киргизилди',
    enteredBy: 'Киргизген',
  },
  en: {
    sheets: {
      progress: 'Progress',
      requirements: 'Minimums',
      incomplete: 'Not completed',
      done: 'Completed',
    },
    name: 'Name',
    login: 'Username',
    role: 'Role',
    roles: { MEMBER: 'Participant', CAPTAIN: 'Captain', COACH: 'Trainer' } as Record<
      string,
      string
    >,
    team: 'Team',
    captain: 'Captain',
    coach: 'Trainer',
    assigned: 'Tasks assigned',
    completed: 'Completed',
    incomplete: 'Incomplete',
    pending: 'Pending',
    missed: 'Missed',
    minAchieved: 'Minimum achieved',
    minNotAchieved: 'Minimum not achieved',
    percent: 'Completion, %',
    minPercent: 'Minimums achieved, %',
    points: 'Score',
    status: 'Status',
    statuses: {
      ON_TRACK: 'On track',
      AT_RISK: 'At risk',
      BEHIND: 'Behind',
      NOT_STARTED: 'Not started',
    } as Record<ProgressStatus, string>,
    exercise: 'Exercise',
    minPerDay: 'Minimum per day',
    perUnit: 'Points per unit',
    minPoints: 'Points at minimum',
    actualPoints: 'Points earned',
    days: 'Days',
    daysAchieved: 'Days at minimum',
    required: 'Required by minimum',
    actual: 'Actual',
    missing: 'Missing',
    requirement: {
      ACHIEVED: 'Achieved',
      NOT_ACHIEVED: 'Not achieved',
      IN_PROGRESS: 'In progress',
      NOT_STARTED: 'Not started',
    } as Record<RequirementState, string>,
    date: 'Date',
    min: 'Minimum',
    value: 'Value',
    state: 'State',
    cell: {
      DONE: 'Completed',
      INCOMPLETE: 'Incomplete',
      MISSED: 'Missed',
      PENDING: 'Pending',
    } as Record<CellState, string>,
    enteredAt: 'Submitted',
    enteredBy: 'Submitted by',
  },
} satisfies Record<ReportLocale, unknown>;

const fullName = (p: { firstName: string; lastName: string } | null) =>
  p ? `${p.lastName} ${p.firstName}` : '';

function sheet(wb: ExcelJS.Workbook, name: string, headers: string[], rows: unknown[][]) {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.addRow(headers).font = { bold: true };
  for (const r of rows) ws.addRow(r);
  ws.columns.forEach((c, i) => {
    const longest = Math.max(
      headers[i]?.length ?? 8,
      ...rows.map((r) => String(r[i] ?? '').length),
    );
    c.width = Math.min(48, Math.max(10, longest + 2));
  });
  return ws;
}

/** Progress, minimums, completed and incomplete tasks of the monitored people. */
export async function buildMonitoringWorkbook(
  data: MonitoringExportData,
  locale: ReportLocale,
): Promise<Buffer> {
  const t = L[locale];
  const wb = new ExcelJS.Workbook();
  wb.created = new Date();
  const label = (p: MonitoringExportData['people'][number]) => fullName(p.row);
  const stamp = (iso: string | null) => (iso ? iso.slice(0, 16).replace('T', ' ') : '');

  sheet(
    wb,
    t.sheets.progress,
    [
      t.name,
      t.login,
      t.role,
      t.team,
      t.captain,
      t.coach,
      t.assigned,
      t.completed,
      t.incomplete,
      t.pending,
      t.missed,
      t.minAchieved,
      t.minNotAchieved,
      t.percent,
      t.minPercent,
      t.points,
      t.minPoints,
      t.status,
    ],
    data.people.map((p) => [
      label(p),
      p.row.login,
      t.roles[p.row.role] ?? p.row.role,
      p.row.teamName ?? '',
      fullName(p.row.captain),
      fullName(p.row.coach),
      p.row.assigned,
      p.row.completed,
      p.row.incomplete,
      p.row.pending,
      p.row.missed,
      p.row.minAchieved,
      p.row.minNotAchieved,
      p.row.percent,
      p.row.minPercent,
      p.row.totalPoints,
      p.row.minPoints,
      t.statuses[p.row.status],
    ]),
  );

  sheet(
    wb,
    t.sheets.requirements,
    [
      t.name,
      t.team,
      t.exercise,
      t.minPerDay,
      t.perUnit,
      t.days,
      t.daysAchieved,
      t.required,
      t.actual,
      t.missing,
      t.minPoints,
      t.actualPoints,
      t.status,
    ],
    data.people.flatMap((p) =>
      p.analysis.requirements.map((r) => [
        label(p),
        p.row.teamName ?? '',
        r.label,
        r.minPerDay,
        r.pointsPerUnit,
        r.days,
        r.daysAchieved,
        r.required,
        r.actual,
        r.missing,
        r.requiredPoints,
        r.actualPoints,
        t.requirement[r.state],
      ]),
    ),
  );

  const cellRow = (
    p: MonitoringExportData['people'][number],
    c: (typeof p.analysis.cells)[number],
  ) => [
    label(p),
    p.row.teamName ?? '',
    c.date,
    c.label,
    c.min,
    c.value,
    c.points,
    t.cell[c.state],
    stamp(c.enteredAt),
    fullName(c.enteredBy),
  ];
  const cellHeaders = [
    t.name,
    t.team,
    t.date,
    t.exercise,
    t.min,
    t.value,
    t.points,
    t.state,
    t.enteredAt,
    t.enteredBy,
  ];
  sheet(
    wb,
    t.sheets.incomplete,
    cellHeaders,
    data.people.flatMap((p) =>
      p.analysis.cells.filter((c) => c.state !== 'DONE').map((c) => cellRow(p, c)),
    ),
  );
  sheet(
    wb,
    t.sheets.done,
    cellHeaders,
    data.people.flatMap((p) =>
      p.analysis.cells.filter((c) => c.state === 'DONE').map((c) => cellRow(p, c)),
    ),
  );
  return Buffer.from(await wb.xlsx.writeBuffer());
}
