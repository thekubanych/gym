import { addDays, type IsoDate, type RatingResponse, weekStartOf } from '@club/shared';
import ExcelJS from 'exceljs';

export interface EvaluationRow {
  date: IsoDate;
  team: string;
  captain: string;
  inspector: string;
  details: string;
  total: number;
  max: number;
}

export interface PerformanceData {
  from: IsoDate;
  to: IsoDate;
  generatedAt: Date;
  /** Name of the team when the report is for one team, otherwise null. */
  teamName: string | null;
  rating: RatingResponse;
  evaluations: EvaluationRow[];
}

type Locale = 'ru' | 'ky' | 'en';

const L = {
  ru: {
    sheets: {
      general: 'Общая статистика',
      trainers: 'Тренеры',
      captains: 'Капитаны',
      participants: 'Участники',
      daily: 'Дневной отчёт',
      weekly: 'Недельный отчёт',
      monthly: 'Месячный отчёт',
      evaluations: 'Оценки проверяющих',
    },
    rank: 'Место',
    name: 'Имя',
    login: 'Логин',
    team: 'Команда',
    teams: 'Команд',
    people: 'Человек',
    points: 'Баллы',
    avg: 'Средний балл в день',
    percent: 'Выполнение, %',
    days: 'Дней',
    completed: 'Заполнено дней',
    correct: 'Минимум недели выполнен (недель)',
    incorrect: 'Ниже минимума недели (недель)',
    teamPercent: 'Результат команды, %',
    inspectorPercent: 'Оценка проверяющего, %',
    finalScore: 'Итог капитана, %',
    date: 'Дата',
    week: 'Неделя',
    month: 'Месяц',
    met: 'Выполнили минимум недели',
    inspector: 'Проверяющий',
    captain: 'Капитан',
    details: 'По категориям',
    total: 'Сумма',
    max: 'Максимум',
    metric: 'Показатель',
    value: 'Значение',
    period: 'Период',
    scope: 'Охват',
    whole: 'Весь доступный клуб',
    generated: 'Сформирован',
    best: 'Лучший участник',
    worst: 'Наименьший результат',
    note: 'Минимум считается за неделю (среда–вторник): выполнен и ниже минимума — по неделям участников, заполнено — по дням',
    none: 'Нет данных для вашей роли',
  },
  ky: {
    sheets: {
      general: 'Жалпы статистика',
      trainers: 'Машыктыруучулар',
      captains: 'Капитандар',
      participants: 'Катышуучулар',
      daily: 'Күнүмдүк отчёт',
      weekly: 'Жумалык отчёт',
      monthly: 'Айлык отчёт',
      evaluations: 'Текшерүүчүлөрдүн баалары',
    },
    rank: 'Орун',
    name: 'Аты-жөнү',
    login: 'Логин',
    team: 'Команда',
    teams: 'Команда',
    people: 'Адам',
    points: 'Упай',
    avg: 'Күнүнө орточо упай',
    percent: 'Аткаруу, %',
    days: 'Күн',
    completed: 'Толтурулган күн',
    correct: 'Жумалык минимум аткарылды (жума)',
    incorrect: 'Жумалык минимумдан төмөн (жума)',
    teamPercent: 'Команданын жыйынтыгы, %',
    inspectorPercent: 'Текшерүүчүнүн баасы, %',
    finalScore: 'Капитандын жыйынтыгы, %',
    date: 'Датасы',
    week: 'Апта',
    month: 'Ай',
    met: 'Жумалык минимумду аткарды',
    inspector: 'Текшерүүчү',
    captain: 'Капитан',
    details: 'Категориялар боюнча',
    total: 'Сумма',
    max: 'Максимум',
    metric: 'Көрсөткүч',
    value: 'Мааниси',
    period: 'Мезгил',
    scope: 'Камтуу',
    whole: 'Жеткиликтүү бүт клуб',
    generated: 'Түзүлгөн',
    best: 'Мыкты катышуучу',
    worst: 'Эң төмөн жыйынтык',
    note: 'Минимум жума боюнча эсептелет (шаршемби–шейшемби): аткарылган жана төмөн — катышуучулардын жумалары боюнча, толтурулган — күндөр боюнча',
    none: 'Сиздин ролуңуз үчүн маалымат жок',
  },
  en: {
    sheets: {
      general: 'General statistics',
      trainers: 'Coaches',
      captains: 'Captains',
      participants: 'Participants',
      daily: 'Daily report',
      weekly: 'Weekly report',
      monthly: 'Monthly report',
      evaluations: 'Inspector grades',
    },
    rank: 'Rank',
    name: 'Name',
    login: 'Username',
    team: 'Team',
    teams: 'Teams',
    people: 'People',
    points: 'Points',
    avg: 'Average points per day',
    percent: 'Completion, %',
    days: 'Days',
    completed: 'Days filled in',
    correct: 'Weekly minimum met (weeks)',
    incorrect: 'Below weekly minimum (weeks)',
    teamPercent: 'Team result, %',
    inspectorPercent: 'Inspector grade, %',
    finalScore: 'Captain final score, %',
    date: 'Date',
    week: 'Week',
    month: 'Month',
    met: 'Met the weekly minimum',
    inspector: 'Inspector',
    captain: 'Captain',
    details: 'By category',
    total: 'Total',
    max: 'Maximum',
    metric: 'Metric',
    value: 'Value',
    period: 'Period',
    scope: 'Scope',
    whole: 'The whole club you can see',
    generated: 'Generated',
    best: 'Best participant',
    worst: 'Lowest result',
    note: 'The minimum is weekly (Wednesday–Tuesday): met and below are counted in participant-weeks, filled in in days',
    none: 'No data for your role',
  },
} as const;

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF1F2937' },
};
const BAND_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFF3F4F6' },
};
const LINE = { style: 'thin', color: { argb: 'FFD1D5DB' } } as const;

const long = (d: IsoDate) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;
const round1 = (n: number) => Math.round(n * 10) / 10;
const fullName = (p: { firstName: string; lastName: string }) => `${p.lastName} ${p.firstName}`;

/**
 * A formatted table sheet: dark header, filter, frozen header, banded rows, readable widths,
 * landscape and fit-to-width for printing.
 */
function table(
  wb: ExcelJS.Workbook,
  name: string,
  headers: string[],
  rows: Array<Array<string | number | null>>,
  widths: number[],
  emptyText: string,
): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = headers.map((h, i) => ({ header: h, width: widths[i] ?? 16 }));
  const head = ws.getRow(1);
  head.height = 32;
  head.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = { top: LINE, left: LINE, bottom: LINE, right: LINE };
  });
  const data = rows.length ? rows : [[emptyText, ...headers.slice(1).map(() => null)]];
  data.forEach((values, i) => {
    const row = ws.addRow(values);
    row.eachCell({ includeEmpty: true }, (cell, c) => {
      if (c > headers.length) return;
      cell.border = { top: LINE, left: LINE, bottom: LINE, right: LINE };
      cell.alignment = {
        vertical: 'middle',
        horizontal: typeof cell.value === 'number' ? 'right' : 'left',
      };
      if (i % 2 === 1) cell.fill = BAND_FILL;
    });
  });
  if (rows.length) {
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };
  }
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  return ws;
}

export async function buildPerformanceWorkbook(
  data: PerformanceData,
  locale: Locale,
): Promise<Buffer> {
  const t = L[locale];
  const { rating } = data;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Club portal';
  wb.created = data.generatedAt;

  const people = rating.everyone;
  const sum = (f: (p: (typeof people)[number]) => number) => people.reduce((s, p) => s + f(p), 0);
  const days = rating.trend.length;

  // 1. General statistics: a two-column table of metrics
  const completed = sum((p) => p.filledDays);
  const correct = sum((p) => p.minMetWeeks);
  const incorrect = sum((p) => p.belowMinWeeks);
  const personWeeks = people.reduce((s, p) => s + p.weeks, 0);
  table(
    wb,
    t.sheets.general,
    [t.metric, t.value],
    [
      [t.period, `${long(data.from)} – ${long(data.to)}`],
      [t.scope, data.teamName ?? t.whole],
      [t.generated, data.generatedAt.toISOString().slice(0, 16).replace('T', ' ')],
      [t.people, people.length],
      [t.days, days],
      [t.completed, completed],
      [t.correct, correct],
      [t.incorrect, incorrect],
      [t.points, rating.summary.totalPoints],
      [t.avg, rating.summary.avgPoints],
      [t.percent, personWeeks ? Math.round((correct / personWeeks) * 100) : 0],
      [t.best, rating.summary.best ? fullName(rating.summary.best) : null],
      [t.worst, rating.summary.worst ? fullName(rating.summary.worst) : null],
      [t.note, null],
    ],
    [44, 34],
    t.none,
  );

  // 2. Trainers (the head coach and the administrator only)
  table(
    wb,
    t.sheets.trainers,
    [t.rank, t.name, t.login, t.teams, t.people, t.points, t.percent],
    (rating.coaches ?? []).map((c) => [
      c.rank,
      fullName(c),
      c.login,
      c.teams,
      c.people,
      c.totalPoints,
      c.percent,
    ]),
    [8, 30, 18, 10, 10, 12, 14],
    t.none,
  );

  // 3. Captains
  table(
    wb,
    t.sheets.captains,
    [t.rank, t.name, t.login, t.team, t.points, t.teamPercent, t.inspectorPercent, t.finalScore],
    rating.captains.map((c) => [
      c.rank,
      fullName(c),
      c.login,
      c.teamName,
      c.totalPoints,
      c.teamPercent,
      c.inspectorPercent,
      c.finalScore,
    ]),
    [8, 30, 18, 22, 12, 16, 18, 16],
    t.none,
  );

  // 4. Participants
  table(
    wb,
    t.sheets.participants,
    [
      t.rank,
      t.name,
      t.login,
      t.team,
      t.points,
      t.avg,
      t.days,
      t.completed,
      t.correct,
      t.incorrect,
      t.percent,
    ],
    rating.participants.map((p) => [
      p.rank,
      fullName(p),
      p.login,
      p.teamName,
      p.totalPoints,
      p.avgPoints,
      p.days,
      p.filledDays,
      p.minMetWeeks,
      p.belowMinWeeks,
      p.percent,
    ]),
    [8, 30, 18, 22, 10, 14, 8, 14, 18, 18, 14],
    t.none,
  );

  // 5. Daily
  const headCount = people.length;
  table(
    wb,
    t.sheets.daily,
    [t.date, t.people, t.points, t.avg, t.met, t.percent],
    rating.trend.map((d) => [
      long(d.date),
      headCount,
      d.totalPoints,
      headCount ? round1(d.totalPoints / headCount) : 0,
      d.metCount,
      headCount ? Math.round((d.metCount / headCount) * 100) : 0,
    ]),
    [14, 10, 12, 14, 18, 14],
    t.none,
  );

  // 6. Weekly and 7. Monthly: the daily series grouped
  // The minimum is weekly: a week counts by the people who had met it by its last day.
  const group = (key: (d: IsoDate) => string, label: (k: string) => string) => {
    const map = new Map<
      string,
      { days: number; points: number; weekEnd: Map<IsoDate, number> }
    >();
    for (const d of rating.trend) {
      const k = key(d.date);
      const g = map.get(k) ?? { days: 0, points: 0, weekEnd: new Map() };
      g.days += 1;
      g.points += d.totalPoints;
      g.weekEnd.set(weekStartOf(d.date), d.metCount);
      map.set(k, g);
    }
    return [...map.entries()].map(([k, g]) => {
      const pd = headCount * g.days;
      const met = [...g.weekEnd.values()].reduce((a, b) => a + b, 0);
      const pw = headCount * g.weekEnd.size;
      return [
        label(k),
        g.days,
        g.points,
        pd ? round1(g.points / pd) : 0,
        met,
        pw ? Math.round((met / pw) * 100) : 0,
      ] as Array<string | number | null>;
    });
  };
  const heads = [t.week, t.days, t.points, t.avg, t.met, t.percent];
  table(
    wb,
    t.sheets.weekly,
    heads,
    group(
      (d) => weekStartOf(d),
      (k) => `${long(k)} – ${long(addDays(k, 6))}`,
    ),
    [26, 8, 12, 14, 18, 14],
    t.none,
  );
  table(
    wb,
    t.sheets.monthly,
    [t.month, ...heads.slice(1)],
    group(
      (d) => d.slice(0, 7),
      (k) => `${k.slice(5, 7)}.${k.slice(0, 4)}`,
    ),
    [14, 8, 12, 14, 18, 14],
    t.none,
  );

  // 8. Evaluations of the inspector
  table(
    wb,
    t.sheets.evaluations,
    [t.date, t.team, t.captain, t.inspector, t.details, t.total, t.max, t.percent],
    data.evaluations.map((e) => [
      long(e.date),
      e.team,
      e.captain,
      e.inspector,
      e.details,
      e.total,
      e.max,
      e.max ? Math.round((e.total / e.max) * 100) : 0,
    ]),
    [14, 22, 26, 26, 40, 10, 12, 12],
    t.none,
  );

  return Buffer.from(await wb.xlsx.writeBuffer());
}
