import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError } from '../api/client';
import { Alert, Button, Field } from '../components/ui';
import { messageFor } from '../lib/error-messages';
import { useSession } from '../session/SessionProvider';
import { AuthShell } from './AuthShell';

/**
 * Register (S6-04): the server's field errors appear next to their fields. On success the
 * user is logged in straight away and lands on the events page (A#26).
 */
export function RegisterPage() {
  const { api, signIn } = useSession();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm({ ...form, [key]: e.target.value });
  };

  const submit = async () => {
    setBusy(true);
    setError(undefined);
    setFieldErrors({});
    try {
      signIn(await api.register(form));
      void navigate('/', { replace: true });
    } catch (e) {
      const fields = e instanceof ApiError ? e.fieldErrors() : {};
      setFieldErrors(fields);
      if (Object.keys(fields).length === 0 || (e instanceof ApiError && e.code === 'EMAIL_TAKEN')) {
        setError(messageFor(e));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Create an account">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Field
          label="Name"
          autoComplete="name"
          required
          value={form.name}
          onChange={set('name')}
          error={fieldErrors.name}
        />
        <Field
          label="Email"
          type="email"
          autoComplete="email"
          required
          value={form.email}
          onChange={set('email')}
          error={fieldErrors.email}
        />
        <Field
          label="Password"
          type="password"
          autoComplete="new-password"
          required
          value={form.password}
          onChange={set('password')}
          error={fieldErrors.password}
          hint="8 to 128 characters."
        />
        {error && <Alert>{error}</Alert>}
        <Button type="submit" disabled={busy}>
          {busy ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
      <p className="mt-6 text-sm text-slate-600">
        Already have an account?{' '}
        <Link to="/login" className="font-semibold text-coral-700 hover:underline">
          Log in
        </Link>
      </p>
    </AuthShell>
  );
}
