import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, type LoginInput } from '@netstock/shared';
import { AlertTriangle } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { Button, Field, Input, WakingHint } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';

export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/';
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({ resolver: zodResolver(loginSchema) });

  if (user) return <Navigate to={from} replace />;

  const submit = handleSubmit(async (data) => {
    setError(null);
    try {
      await login(data);
      navigate(from, { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 429
          ? 'Demasiados intentos. Espera un minuto.'
          : err instanceof ApiError
            ? err.message
            : 'No se pudo iniciar sesión',
      );
    }
  });

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10 sm:px-6">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <img src="/favicon.svg" alt="" className="size-16" />
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-text">NetStock</h1>
            <p className="mt-1 text-sm text-text-muted">Inventario de equipos del taller</p>
          </div>
        </div>
        <form
          onSubmit={submit}
          className="space-y-4 rounded-lg border border-border bg-surface p-5 sm:p-6"
          noValidate
        >
          <Field label="Usuario" htmlFor="username" error={errors.username?.message}>
            <Input
              id="username"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              invalid={Boolean(errors.username)}
              {...register('username')}
            />
          </Field>
          <Field label="Contraseña" htmlFor="password" error={errors.password?.message}>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              invalid={Boolean(errors.password)}
              {...register('password')}
            />
          </Field>
          {error && (
            <p
              className="flex items-start gap-2 rounded-md border border-danger/40 bg-danger/10 px-3 py-2.5 text-sm text-danger"
              role="alert"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              {error}
            </p>
          )}
          <Button type="submit" size="lg" block loading={isSubmitting}>
            Entrar
          </Button>
          {isSubmitting && (
            <div className="flex justify-center">
              <WakingHint />
            </div>
          )}
        </form>
      </div>
    </main>
  );
}
