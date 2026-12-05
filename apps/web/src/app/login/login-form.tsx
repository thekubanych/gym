'use client';

import { Button, Input, Label } from '@club/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, LogIn } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { api, queryKeys } from '@/lib/api';
import { useErrorText } from '@/lib/errors';
import { homeFor } from '@/lib/nav';

export function LoginForm() {
  const t = useTranslations('login');
  const tCommon = useTranslations('common');
  const errorText = useErrorText();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const club = useQuery({ queryKey: ['club-public'], queryFn: api.auth.club, retry: 1 });
  const signIn = useMutation({
    mutationFn: () => api.auth.login({ login: login.trim().toLowerCase(), password }),
    onSuccess: (me) => {
      queryClient.setQueryData(queryKeys.me, me);
      router.replace(homeFor(me.user));
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!login.trim() || !password) return;
    signIn.mutate();
  };

  return (
    <div className="flex w-full max-w-sm flex-col gap-8">
      <div>
        <p className="font-display text-sm uppercase tracking-[0.2em] text-text-2">
          {tCommon('portal')}
        </p>
        <h1 className="mt-1 font-display text-5xl font-medium uppercase tracking-wide">
          {club.data?.name ?? ' '}
        </h1>
      </div>

      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <h2 className="text-lg font-medium">{t('title')}</h2>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="login">{t('login')}</Label>
          <Input
            id="login"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={login}
            onChange={(e) => setLogin(e.target.value)}
            required
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="password">{t('password')}</Label>
          <div className="relative">
            <Input
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="pr-12"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? t('hidePassword') : t('showPassword')}
              aria-pressed={showPassword}
              className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-[10px] text-text-2 hover:text-text"
            >
              {showPassword ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
            </button>
          </div>
        </div>

        {signIn.isError && (
          <p role="alert" className="text-sm text-danger">
            {errorText(signIn.error)}
          </p>
        )}

        <Button type="submit" size="lg" disabled={signIn.isPending} className="mt-2 w-full">
          <LogIn aria-hidden />
          {t('submit')}
        </Button>
        <p className="text-sm text-text-2">{t('hint')}</p>
      </form>
    </div>
  );
}
