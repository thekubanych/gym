import {
  addDays,
  type DayStatus,
  type IsoDate,
  isoDateToUtcDate,
  weekDates,
  weekdayIndex,
  weekStartOf,
} from '@club/shared';
import ExcelJS from 'exceljs';
import { type ReportData, type ReportPerson } from './report-data';
import { type ReportTexts } from './report-texts';

const COLOR = {
  header: 'FF1F2937',
  headerText: 'FFFFFFFF',
  band: 'FFF3F4F6',
  line: 'FFD1D5DB',
  done: 'FFC6EFCE',
  notDone: 'FFFFC7CE',
};

/** Cell colors of a day status; the same pairs Excel uses for "good / neutral / bad". */
const STATUS_STYLE: Record<DayStatus, { fill: string; font: string }> = {
  FULL_NORM: { fill: 'FFA9D08E', font: 'FF0B5300' },
  MIN_MET: { fill: 'FFC6EFCE', font: 'FF006100' },
  BELOW_MIN: { fill: 'FFFFEB9C', font: 'FF9C5700' },
  NOT_FILLED: { fill: 'FFFFC7CE', font: 'FF9C0006' },
};

const BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: COLOR.line } },
  left: { style: 'thin', color: { argb: COLOR.line } },
  bottom: { style: 'thin', color: { argb: COLOR.line } },
  right: { style: 'thin', color: { argb: COLOR.line } },
};

type CellValue = string | number | Date | null;

function solid(argb: string): ExcelJS.Fill {
  return { type: 'pattern', pattern: 'solid', fgColor: { argb } };
}

function longDate(date: IsoDate): string {
  const [y, m, d] = date.split('-');
  return `${d}.${m}.${y}`;
}

function shortDate(date: IsoDate): string {
  const [, m, d] = date.split('-');
  return `${d}.${m}`;
}

/** Adds a row and frames its first `width` cells, the empty ones too. */
function addRow(ws: ExcelJS.Worksheet, values: CellValue[], width = values.length): ExcelJS.Row {
  const row = ws.addRow(values);
  for (let c = 1; c <= width; c++) {
    const cell = row.getCell(c);
    cell.border = BORDER;
    cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : undefined };
  }
  return row;
}

function addHeader(ws: ExcelJS.Worksheet, values: string[], height = 34): ExcelJS.Row {
  const row = addRow(ws, values);
  row.height = height;
  for (let c = 1; c <= values.length; c++) {
    const cell = row.getCell(c);
    cell.fill = solid(COLOR.header);
    cell.font = { bold: true, color: { argb: COLOR.headerText } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  }
  return row;
}

function emphasize(row: ExcelJS.Row, width: number): void {
  for (let c = 1; c <= width; c++) {
    const cell = row.getCell(c);
    cell.font = { ...cell.font, bold: true };
    cell.fill = solid(COLOR.band);
  }
}

function paintStatus(cell: ExcelJS.Cell, status: DayStatus): void {
  const style = STATUS_STYLE[status];
  cell.fill = solid(style.fill);
  cell.font = { color: { argb: style.font } };
  cell.alignment = { vertical: 'middle', horizontal: 'center' };
}

interface Stats {
  points: number;
  filled: number;
  counts: Record<DayStatus, number>;
}

function emptyStats(): Stats {
  return {
    points: 0,
    filled: 0,
    counts: { NOT_FILLED: 0, BELOW_MIN: 0, MIN_MET: 0, FULL_NORM: 0 },
  };
}

/**
 * Points and filled days go by day; the statuses go by week, as the minimum is weekly:
 * a week counts with the status of its latest filled day in the period (that day carries
 * the week so far). A week without a filled day is "not filled".
 */
function statsOf(person: ReportPerson, counted: IsoDate[]): Stats {
  const stats = emptyStats();
  const weeks = new Map<IsoDate, DayStatus>();
  for (const date of counted) {
    const day = person.days.get(date);
    const status = day?.status ?? 'NOT_FILLED';
    const week = weekStartOf(date);
    if (!weeks.has(week)) weeks.set(week, 'NOT_FILLED');
    if (status !== 'NOT_FILLED') weeks.set(week, status);
    stats.points += day?.points ?? 0;
    if (status !== 'NOT_FILLED') stats.filled += 1;
  }
  for (const status of weeks.values()) stats.counts[status] += 1;
  return stats;
}

function sumStats(list: Stats[]): Stats {
  const total = emptyStats();
  for (const s of list) {
    total.points += s.points;
    total.filled += s.filled;
    for (const key of Object.keys(total.counts) as DayStatus[]) total.counts[key] += s.counts[key];
  }
  return total;
}

function metShare(stats: Stats): number {
  const days = Object.values(stats.counts).reduce((a, b) => a + b, 0);
  return days === 0 ? 0 : (stats.counts.MIN_MET + stats.counts.FULL_NORM) / days;
}

/** The name of a dictionary row: the code, with the label under it once an administrator set one. */
function named(item: { code: string; label: string }, separator: string): string {
  return item.label && item.label !== item.code
    ? `${item.code}${separator}${item.label}`
    : item.code;
}

/**
 * Builds the Excel file of a report: a summary by team, points by day,
 * exercise totals, exercise values by day and the weekly plans.
 */
export async function buildReportWorkbook(data: ReportData, t: ReportTexts): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = data.clubName;
  wb.calcProperties.fullCalcOnLoad = true;

  const counted = data.dates.filter((d) => d <= data.countedTo);
  const statuses: DayStatus[] = data.fullNormEnabled
    ? ['FULL_NORM', 'MIN_MET', 'BELOW_MIN', 'NOT_FILLED']
    : ['MIN_MET', 'BELOW_MIN', 'NOT_FILLED'];
  const statusHeaders = statuses.map((s) => `${t.statuses[s]}, ${t.daysWord}`);
  const teamName = new Map(data.teams.map((team) => [team.id, team.name]));
  const teamOf = (p: ReportPerson) => (p.teamId ? (teamName.get(p.teamId) ?? '') : t.noTeam);
  const stats = new Map(data.people.map((p) => [p.id, statsOf(p, counted)]));
  const clubStats = sumStats([...stats.values()]);
  const weekday = (d: IsoDate) => t.weekdays[weekdayIndex(d)] ?? '';
  const dayHeader = (d: IsoDate) => `${weekday(d)}\n${shortDate(d)}`;

  // ---------- Summary by team ----------
  {
    const ws = wb.addWorksheet(t.sheets.summary);
    const header = [
      t.team,
      t.coach,
      t.captain,
      t.people,
      ...statusHeaders,
      t.metShare,
      t.totalPoints,
    ];
    ws.columns = [
      { width: 24 },
      { width: 26 },
      { width: 26 },
      { width: 12 },
      ...statuses.map(() => ({ width: 18 })),
      { width: 16 },
      { width: 14 },
    ];
    ws.mergeCells(1, 1, 1, header.length);
    ws.getCell(1, 1).value = `${data.clubName} — ${t.title[data.period]}`;
    ws.getCell(1, 1).font = { bold: true, size: 14 };
    ws.getCell(2, 1).value = `${t.period}: ${longDate(data.from)} – ${longDate(data.to)}`;
    ws.getCell(3, 1).value = `${t.generated}: ${data.generatedAt}`;
    if (data.countedTo < data.to) {
      ws.getCell(4, 1).value = `${t.countedTo}: ${longDate(data.countedTo)}`;
    }
    ws.addRow([]);
    addHeader(ws, header, 40);

    const shareColumn = 5 + statuses.length;
    const line = (first: CellValue[], people: ReportPerson[]): ExcelJS.Row => {
      const total = sumStats(people.map((p) => stats.get(p.id)!));
      const row = addRow(ws, [
        ...first,
        people.length,
        ...statuses.map((s) => total.counts[s]),
        metShare(total),
        total.points,
      ]);
      row.getCell(shareColumn).numFmt = '0%';
      return row;
    };
    for (const team of data.teams) {
      line(
        [team.name, team.coach ?? '', team.captain ?? ''],
        data.people.filter((p) => p.teamId === team.id),
      );
    }
    const unassigned = data.people.filter((p) => p.teamId === null);
    if (unassigned.length > 0) line([t.noTeam, '', ''], unassigned);
    emphasize(line([t.total, '', ''], data.people), header.length);
  }

  // ---------- Points by day ----------
  {
    const ws = wb.addWorksheet(t.sheets.days, {
      views: [{ state: 'frozen', xSplit: 3, ySplit: 1 }],
    });
    const header = [
      t.team,
      t.name,
      t.role,
      ...data.dates.map(dayHeader),
      t.totalPoints,
      ...statusHeaders,
    ];
    ws.columns = [
      { width: 20 },
      { width: 28 },
      { width: 16 },
      ...data.dates.map(() => ({ width: 7.5 })),
      { width: 13 },
      ...statuses.map(() => ({ width: 16 })),
    ];
    addHeader(ws, header, 44);
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 3 } };

    for (const p of data.people) {
      const own = stats.get(p.id)!;
      const row = addRow(ws, [
        teamOf(p),
        p.name,
        t.roles[p.role],
        ...data.dates.map((d) => {
          if (d > data.countedTo) return null;
          const day = p.days.get(d);
          return day && day.status !== 'NOT_FILLED' ? day.points : '—';
        }),
        own.points,
        ...statuses.map((s) => own.counts[s]),
      ]);
      // A day tells only whether it was filled; the minimum is counted per week.
      data.dates.forEach((d, i) => {
        if (d <= data.countedTo && (p.days.get(d)?.status ?? 'NOT_FILLED') === 'NOT_FILLED') {
          paintStatus(row.getCell(4 + i), 'NOT_FILLED');
        }
      });
    }
    const totals = addRow(ws, [
      t.total,
      '',
      '',
      ...data.dates.map((d) =>
        d > data.countedTo
          ? null
          : data.people.reduce((sum, p) => sum + (p.days.get(d)?.points ?? 0), 0),
      ),
      clubStats.points,
      ...statuses.map((s) => clubStats.counts[s]),
    ]);
    emphasize(totals, header.length);

    ws.addRow([]);
    ws.addRow([t.legend]).getCell(1).font = { bold: true };
    for (const s of ['NOT_FILLED'] as const) {
      const row = ws.addRow(['', t.statuses[s]]);
      row.getCell(1).fill = solid(STATUS_STYLE[s].fill);
      row.getCell(1).border = BORDER;
    }
  }

  // ---------- Exercise totals ----------
  const exerciseHeaders = data.exercises.map((e) => named(e, '\n'));
  const exerciseHeaderHeight = data.exercises.some((e) => e.label !== e.code) ? 60 : 34;
  {
    const ws = wb.addWorksheet(t.sheets.exercises, {
      views: [{ state: 'frozen', xSplit: 2, ySplit: 1 }],
    });
    const header = [t.team, t.name, ...exerciseHeaders, t.totalPoints, t.daysFilled];
    ws.columns = [
      { width: 20 },
      { width: 28 },
      ...data.exercises.map(() => ({ width: 11 })),
      { width: 13 },
      { width: 13 },
    ];
    addHeader(ws, header, exerciseHeaderHeight);
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 2 } };

    const grand = data.exercises.map(() => 0);
    for (const p of data.people) {
      const sums = data.exercises.map((e) =>
        counted.reduce((sum, d) => sum + (p.days.get(d)?.values.get(e.id) ?? 0), 0),
      );
      sums.forEach((value, i) => (grand[i] = grand[i]! + value));
      const own = stats.get(p.id)!;
      addRow(ws, [teamOf(p), p.name, ...sums, own.points, own.filled]);
    }
    emphasize(
      addRow(ws, [t.total, '', ...grand, clubStats.points, clubStats.filled]),
      header.length,
    );
  }

  // ---------- Exercise points and leaders ----------
  {
    const ws = wb.addWorksheet(t.sheets.exercisePoints, {
      views: [{ state: 'frozen', xSplit: 3, ySplit: 1 }],
    });
    const header = [
      t.order,
      t.code,
      t.exerciseName,
      t.minimum,
      t.pointsPerUnit,
      t.fullNorm,
      t.active,
      t.team,
      t.name,
      t.role,
      t.exerciseValue,
      t.exercisePoints,
      t.rank,
    ];
    ws.columns = [
      { width: 9 },
      { width: 12 },
      { width: 24 },
      { width: 12 },
      { width: 16 },
      { width: 14 },
      { width: 11 },
      { width: 20 },
      { width: 28 },
      { width: 18 },
      { width: 18 },
      { width: 20 },
      { width: 20 },
    ];
    addHeader(ws, header, 40);
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: header.length } };

    const exerciseRows: number[] = [];
    for (const exercise of data.exercises) {
      for (const p of data.people) {
        const value = counted.reduce(
          (sum, d) => sum + (p.days.get(d)?.values.get(exercise.id) ?? 0),
          0,
        );
        const row = addRow(ws, [
          exercise.sortOrder,
          exercise.code,
          exercise.label,
          exercise.minValue,
          exercise.pointsPerUnit,
          exercise.fullValue,
          exercise.isActive ? '✓' : '—',
          teamOf(p),
          p.name,
          t.roles[p.role],
          value,
          null,
          null,
        ]);
        exerciseRows.push(row.number);
      }
    }

    const lastRow = ws.rowCount;
    for (const row of exerciseRows) {
      ws.getCell(row, 12).value = {
        formula: `IF(K${row}=0,"",K${row}*E${row})`,
      };
      // Rank within this exercise. Ties share the same place, so every leader is visible.
      ws.getCell(row, 13).value = {
        formula: `IF(L${row}="","",COUNTIFS($B$2:$B$${lastRow},B${row},$L$2:$L$${lastRow},">"&L${row})+1)`,
      };
    }
  }

  // ---------- Exercise values by day ----------
  {
    const ws = wb.addWorksheet(t.sheets.entries, {
      views: [{ state: 'frozen', xSplit: 2, ySplit: 1 }],
    });
    const header = [
      t.team,
      t.name,
      t.date,
      t.weekday,
      ...exerciseHeaders,
      t.points,
      t.status,
      t.enteredBy,
    ];
    ws.columns = [
      { width: 20 },
      { width: 28 },
      { width: 12 },
      { width: 7 },
      ...data.exercises.map(() => ({ width: 11 })),
      { width: 10 },
      { width: 20 },
      { width: 26 },
    ];
    addHeader(ws, header, exerciseHeaderHeight);
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: header.length } };

    const statusColumn = 6 + data.exercises.length;
    for (const p of data.people) {
      for (const d of counted) {
        const day = p.days.get(d);
        if (!day || day.status === 'NOT_FILLED') continue;
        const row = addRow(ws, [
          teamOf(p),
          p.name,
          isoDateToUtcDate(d),
          weekday(d),
          ...data.exercises.map((e) => day.values.get(e.id) ?? null),
          day.points,
          t.statuses[day.status],
          day.enteredBy ?? '',
        ]);
        row.getCell(3).numFmt = 'dd.mm.yyyy';
        paintStatus(row.getCell(statusColumn), day.status);
      }
    }
  }

  // ---------- Weekly plans ----------
  {
    const ws = wb.addWorksheet(t.sheets.plans);
    const width = 9;
    ws.columns = [{ width: 34 }, ...Array.from({ length: 7 }, () => ({ width: 8 })), { width: 13 }];
    const daily = data.planItems.filter((i) => i.block === 'DAILY_CHECK');
    const counters = data.planItems.filter((i) => i.block === 'WEEKLY_COUNT');
    const results = data.planItems.filter((i) => i.block === 'WEEKLY_RESULT');
    const title = (text: string): void => {
      const row = addRow(ws, [text], width);
      ws.mergeCells(row.number, 1, row.number, width);
      emphasize(row, width);
    };

    for (const team of data.teams) {
      for (const week of data.weeks) {
        const plan = data.plans.find((p) => p.teamId === team.id && p.weekStart === week);
        const dates = weekDates(week);
        const heading = ws.addRow([
          `${team.name} · ${t.week} ${shortDate(week)}–${longDate(addDays(week, 6))}`,
        ]);
        heading.getCell(1).font = { bold: true, size: 12 };

        addHeader(ws, [t.dailyBlock, ...dates.map(dayHeader), t.done], 34);
        for (const item of daily) {
          const marks = dates.map((d) => plan?.checks.get(`${item.id}|${d}`));
          const row = addRow(ws, [
            named(item, ' — '),
            ...marks.map((m) => (m === undefined ? null : m ? '✓' : '✗')),
            marks.filter((m) => m === true).length,
          ]);
          marks.forEach((m, i) => {
            const cell = row.getCell(2 + i);
            cell.alignment = { vertical: 'middle', horizontal: 'center' };
            if (m !== undefined) cell.fill = solid(m ? COLOR.done : COLOR.notDone);
          });
        }
        if (counters.length > 0) {
          title(t.counters);
          for (const item of counters) {
            addRow(ws, [named(item, ' — '), plan?.counts.get(item.id) ?? null], width);
          }
        }
        if (results.length > 0) {
          title(t.results);
          for (const item of results) {
            const row = addRow(ws, [named(item, ' — '), plan?.texts.get(item.id) ?? null], width);
            ws.mergeCells(row.number, 2, row.number, width);
          }
        }
        ws.addRow([]);
      }
    }
  }

  return Buffer.from(await wb.xlsx.writeBuffer());
}
