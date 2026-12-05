'use client';

import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { ApiRequestError, isNetworkError } from './api';

/** Turns any error into a short translated sentence. */
export function useErrorText(): (error: unknown) => string {
  const t = useTranslations('errors');
  return useCallback(
    (error: unknown) => {
      if (isNetworkError(error)) return t('NETWORK');
      if (error instanceof ApiRequestError) {
        if (error.code === 'LOGIN_LOCKED') {
          return t('LOGIN_LOCKED', {
            minutes: Math.max(1, Math.ceil((error.retryAfter ?? 900) / 60)),
          });
        }
        return t(error.code);
      }
      return t('INTERNAL');
    },
    [t],
  );
}
