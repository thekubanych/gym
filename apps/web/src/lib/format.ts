import { type IsoDate, isoDateToUtcDate, todayInTimeZone, weekdayIndex } from '@club/shared';

/**
 * Kyrgyz names are built in: many browsers have no Kyrgyz data in Intl
 * and would silently show another language.
 */
const KY_MONTHS = [
  'январь',
  'февраль',
  'март',
  'апрель',
  'май',
  'июнь',
  'июль',
  'август',
  'сентябрь',
  'октябрь',
  'ноябрь',
  'декабрь',
];
const KY_MONTHS_SHORT = [
  'янв.',
  'фев.',
  'мар.',
  'апр.',
  'май',
  'июн.',
  'июл.',
  'авг.',
  'сен.',
  'окт.',
  'ноя.',
  'дек.',
];
const KY_WEEKDAYS = ['дүйшөмбү', 'шейшемби', 'шаршемби', 'бейшемби', 'жума', 'ишемби', 'жекшемби'];
const KY_WEEKDAYS_SHORT = ['дш', 'шш', 'шр', 'бш', 'жм', 'иш', 'жк'];

function formatKyrgyz(date: IsoDate, options: Intl.DateTimeFormatOptions): string {
  const d = isoDateToUtcDate(date);
  const day = d.getUTCDate();
  const month = d.getUTCMonth();
  const weekday =
    options.weekday === 'long'
      ? KY_WEEKDAYS[weekdayIndex(date)]
      : options.weekday
        ? KY_WEEKDAYS_SHORT[weekdayIndex(date)]
        : null;
  const monthName =
    options.month === 'long' ? KY_MONTHS[month] : options.month ? KY_MONTHS_SHORT[month] : null;

  let main = '';
  if (options.day && monthName) main = `${day}-${monthName}`;
  else if (monthName) main = monthName;
  else if (options.day) main = String(day);
  if (options.year) main = `${main}${main ? ', ' : ''}${d.getUTCFullYear()}-ж.`;
  return [weekday, main].filter(Boolean).join(', ');
}

/** Calendar dates are formatted in UTC: they are dates, not instants. */
export function formatDate(
  date: IsoDate,
  locale: string,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long' },
): string {
  if (locale === 'ky') return formatKyrgyz(date, options);
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(
    isoDateToUtcDate(date),
  );
}

export function formatWeekday(date: IsoDate, locale: string, style: 'short' | 'long' = 'short') {
  return formatDate(date, locale, { weekday: style });
}

/** Wall-clock time of an instant in the club time zone. */
export function formatTime(instant: Date | string, locale: string, timeZone: string): string {
  return new Intl.DateTimeFormat(locale === 'ky' ? 'ru' : locale, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).format(typeof instant === 'string' ? new Date(instant) : instant);
}

/** Thousands separated by a space in both languages: 7 081. */
export function formatNumber(value: number, locale: string): string {
  return new Intl.NumberFormat(locale === 'ky' ? 'ru' : locale).format(value);
}

export function fullName(p: { firstName: string; lastName: string }): string {
  return `${p.lastName} ${p.firstName}`;
}

/** Date and time of an instant in the club time zone: "8 октября, 14:05". */
export function formatStamp(instant: string, locale: string, timeZone: string): string {
  const date = todayInTimeZone(timeZone, new Date(instant));
  return `${formatDate(date, locale, { day: 'numeric', month: 'long' })}, ${formatTime(instant, locale, timeZone)}`;
}
