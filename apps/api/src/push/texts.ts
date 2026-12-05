/**
 * Notification texts. They are visible on a locked screen,
 * so they stay neutral: no names, points or exercises.
 */
type Locale = 'ky' | 'ru' | 'en';
export type ReminderKind = 'daily' | 'dailyAndPlan' | 'test';

const TEXTS: Record<Locale, Record<ReminderKind, string>> = {
  ky: {
    daily: 'Бүгүнкү машыгууну киргизүүгө убакыт келди',
    dailyAndPlan: 'Бүгүнкү машыгууну киргизип, жумалык планды белгилөөгө убакыт келди',
    test: 'Эскертмелер иштеп жатат',
  },
  ru: {
    daily: 'Пора внести тренировку за сегодня',
    dailyAndPlan: 'Пора внести тренировку и отметить план недели',
    test: 'Напоминания работают',
  },
  en: {
    daily: "Time to log today's workout",
    dailyAndPlan: "Time to log today's workout and mark the weekly plan",
    test: 'Reminders are working',
  },
};

export function reminderText(locale: string, kind: ReminderKind): string {
  return TEXTS[locale === 'ru' || locale === 'en' ? locale : 'ky'][kind];
}
