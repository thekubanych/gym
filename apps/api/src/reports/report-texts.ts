import { type DayStatus, type ReportLocale, type ReportPeriod, type Role } from '@club/shared';

/** Words of the Excel report. The file is read outside the portal, so it carries its own labels. */
export interface ReportTexts {
  sheets: {
    summary: string;
    days: string;
    exercises: string;
    exercisePoints: string;
    entries: string;
    plans: string;
  };
  title: Record<ReportPeriod, string>;
  period: string;
  generated: string;
  countedTo: string;
  team: string;
  coach: string;
  captain: string;
  people: string;
  name: string;
  role: string;
  date: string;
  weekday: string;
  points: string;
  totalPoints: string;
  status: string;
  enteredBy: string;
  daysFilled: string;
  metShare: string;
  total: string;
  noTeam: string;
  item: string;
  order: string;
  code: string;
  exerciseName: string;
  minimum: string;
  pointsPerUnit: string;
  fullNorm: string;
  active: string;
  exerciseValue: string;
  exercisePoints: string;
  rank: string;
  done: string;
  week: string;
  dailyBlock: string;
  counters: string;
  results: string;
  legend: string;
  /** "weeks", after a status name in a column header: the minimum is weekly. */
  daysWord: string;
  statuses: Record<DayStatus, string>;
  roles: Record<Role, string>;
  /** Monday first. */
  weekdays: [string, string, string, string, string, string, string];
}

const TEXTS: Record<ReportLocale, ReportTexts> = {
  ru: {
    sheets: {
      summary: 'Сводка',
      days: 'По дням',
      exercises: 'Упражнения',
      exercisePoints: 'Баллы по упражнениям',
      entries: 'Упражнения по дням',
      plans: 'План недели',
    },
    title: { week: 'Отчёт за неделю', month: 'Отчёт за месяц' },
    period: 'Период',
    generated: 'Сформирован',
    countedTo: 'Дни учтены по',
    team: 'Команда',
    coach: 'Тренер',
    captain: 'Капитан',
    people: 'Человек',
    name: 'Фамилия и имя',
    role: 'Роль',
    date: 'Дата',
    weekday: 'День',
    points: 'Баллы',
    totalPoints: 'Баллы всего',
    status: 'Неделя на этот день',
    enteredBy: 'Внёс',
    daysFilled: 'Дней заполнено',
    metShare: 'Минимум недели выполнен, %',
    total: 'Итого',
    noTeam: 'Без команды',
    item: 'Пункт',
    order: 'Порядок',
    code: 'Код',
    exerciseName: 'Название',
    minimum: 'Минимум',
    pointsPerUnit: 'Баллов за единицу',
    fullNorm: 'Полная норма',
    active: 'Активно',
    exerciseValue: 'Количество за период',
    exercisePoints: 'Баллы за упражнение',
    rank: 'Место по упражнению',
    done: 'Выполнено',
    week: 'Неделя',
    dailyBlock: 'Ежедневные занятия',
    counters: 'Счётчики недели',
    results: 'Итоги недели',
    legend: 'Обозначения',
    daysWord: 'недель',
    statuses: {
      NOT_FILLED: 'Не заполнен',
      BELOW_MIN: 'Ниже минимума',
      MIN_MET: 'Минимум выполнен',
      FULL_NORM: 'Полная норма',
    },
    roles: {
      MEMBER: 'Участник',
      CAPTAIN: 'Капитан',
      COACH: 'Тренер',
      HEAD_COACH: 'Главный тренер',
      INSPECTOR: 'Проверяющий',
      ADMIN: 'Администратор',
    },
    weekdays: ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'],
  },
  ky: {
    sheets: {
      summary: 'Жыйынтык',
      days: 'Күндөр боюнча',
      exercises: 'Көнүгүүлөр',
      exercisePoints: 'Көнүгүү упайлары',
      entries: 'Көнүгүүлөр күн боюнча',
      plans: 'Жумалык план',
    },
    title: { week: 'Жумалык отчёт', month: 'Айлык отчёт' },
    period: 'Мезгил',
    generated: 'Түзүлгөн',
    countedTo: 'Күндөр ушул датага чейин эсептелди',
    team: 'Команда',
    coach: 'Машыктыруучу',
    captain: 'Капитан',
    people: 'Адам саны',
    name: 'Фамилиясы жана аты',
    role: 'Ролу',
    date: 'Дата',
    weekday: 'Күн',
    points: 'Упай',
    totalPoints: 'Жалпы упай',
    status: 'Ушул күнгө жума',
    enteredBy: 'Киргизген',
    daysFilled: 'Толтурулган күндөр',
    metShare: 'Жумалык минимум аткарылды, %',
    total: 'Жалпы',
    noTeam: 'Командасыз',
    item: 'Пункт',
    order: 'Ирети',
    code: 'Код',
    exerciseName: 'Аталышы',
    minimum: 'Минимум',
    pointsPerUnit: 'Бирдиги үчүн упай',
    fullNorm: 'Толук норма',
    active: 'Активдүү',
    exerciseValue: 'Мезгилдеги саны',
    exercisePoints: 'Көнүгүү упайы',
    rank: 'Көнүгүү боюнча орун',
    done: 'Аткарылды',
    week: 'Жума',
    dailyBlock: 'Күнүмдүк сабактар',
    counters: 'Жуманын эсептегичтери',
    results: 'Жуманын жыйынтыктары',
    legend: 'Белгилер',
    daysWord: 'жума',
    statuses: {
      NOT_FILLED: 'Толтурулган жок',
      BELOW_MIN: 'Минимумдан төмөн',
      MIN_MET: 'Минимум аткарылды',
      FULL_NORM: 'Толук норма',
    },
    roles: {
      MEMBER: 'Катышуучу',
      CAPTAIN: 'Капитан',
      COACH: 'Машыктыруучу',
      HEAD_COACH: 'Башкы машыктыруучу',
      INSPECTOR: 'Текшерүүчү',
      ADMIN: 'Администратор',
    },
    weekdays: ['дш', 'шш', 'шр', 'бш', 'жм', 'иш', 'жк'],
  },
  en: {
    sheets: {
      summary: 'Summary',
      days: 'By day',
      exercises: 'Exercises',
      exercisePoints: 'Exercise points',
      entries: 'Exercises by day',
      plans: 'Weekly plan',
    },
    title: { week: 'Weekly report', month: 'Monthly report' },
    period: 'Period',
    generated: 'Generated',
    countedTo: 'Days counted up to',
    team: 'Team',
    coach: 'Coach',
    captain: 'Captain',
    people: 'People',
    name: 'Last and first name',
    role: 'Role',
    date: 'Date',
    weekday: 'Day',
    points: 'Points',
    totalPoints: 'Total points',
    status: 'Week so far',
    enteredBy: 'Entered by',
    daysFilled: 'Days filled in',
    metShare: 'Weekly minimum met, %',
    total: 'Total',
    noTeam: 'No team',
    item: 'Item',
    order: 'Order',
    code: 'Code',
    exerciseName: 'Name',
    minimum: 'Minimum',
    pointsPerUnit: 'Points per unit',
    fullNorm: 'Full norm',
    active: 'Active',
    exerciseValue: 'Period quantity',
    exercisePoints: 'Exercise points',
    rank: 'Exercise rank',
    done: 'Done',
    week: 'Week',
    dailyBlock: 'Daily sessions',
    counters: 'Weekly counters',
    results: 'Weekly results',
    legend: 'Legend',
    daysWord: 'weeks',
    statuses: {
      NOT_FILLED: 'Not filled in',
      BELOW_MIN: 'Below minimum',
      MIN_MET: 'Minimum met',
      FULL_NORM: 'Full norm',
    },
    roles: {
      MEMBER: 'Participant',
      CAPTAIN: 'Captain',
      COACH: 'Coach',
      HEAD_COACH: 'Head coach',
      INSPECTOR: 'Inspector',
      ADMIN: 'Administrator',
    },
    weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  },
};

export function reportTexts(locale: ReportLocale): ReportTexts {
  return TEXTS[locale];
}
