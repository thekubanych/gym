export const LOCALES = ['ky', 'ru', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'ky';
export const LOCALE_COOKIE = 'NEXT_LOCALE';

export const THEMES = ['dark', 'light'] as const;
export type Theme = (typeof THEMES)[number];
export const DEFAULT_THEME: Theme = 'dark';
export const THEME_COOKIE = 'cp_theme';

export function isLocale(value: string | undefined): value is Locale {
  return value === 'ky' || value === 'ru' || value === 'en';
}

export function isTheme(value: string | undefined): value is Theme {
  return value === 'dark' || value === 'light';
}

/** Long-lived preference cookie set from the browser. */
export function setPreferenceCookie(name: string, value: string): void {
  document.cookie = `${name}=${value}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
}
