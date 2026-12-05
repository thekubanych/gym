import { ACCESS_TOKEN_TTL_SECONDS, AUTH_COOKIES, REFRESH_TOKEN_TTL_DAYS } from '@club/shared';
import { type CookieOptions, type Response } from 'express';
import { API_PREFIX } from '../configure-app';

const REFRESH_PATH = `/${API_PREFIX}/auth`;
const DAY_MS = 24 * 60 * 60 * 1000;

function base(secure: boolean): CookieOptions {
  return { httpOnly: true, secure, sameSite: 'lax' };
}

export function setAuthCookies(
  res: Response,
  tokens: { access: string; refresh: string },
  secure: boolean,
): void {
  res.cookie(AUTH_COOKIES.access, tokens.access, {
    ...base(secure),
    path: '/',
    maxAge: ACCESS_TOKEN_TTL_SECONDS * 1000,
  });
  res.cookie(AUTH_COOKIES.refresh, tokens.refresh, {
    ...base(secure),
    path: REFRESH_PATH,
    maxAge: REFRESH_TOKEN_TTL_DAYS * DAY_MS,
  });
  res.cookie(AUTH_COOKIES.marker, '1', {
    ...base(secure),
    path: '/',
    maxAge: REFRESH_TOKEN_TTL_DAYS * DAY_MS,
  });
}

export function clearAuthCookies(res: Response, secure: boolean): void {
  res.clearCookie(AUTH_COOKIES.access, { ...base(secure), path: '/' });
  res.clearCookie(AUTH_COOKIES.refresh, { ...base(secure), path: REFRESH_PATH });
  res.clearCookie(AUTH_COOKIES.marker, { ...base(secure), path: '/' });
}
