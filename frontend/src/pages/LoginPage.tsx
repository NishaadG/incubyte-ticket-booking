import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Alert, Button, Field } from '../components/ui';
import { DEMO_LOGIN } from '../config';
import { messageFor } from '../lib/error-messages';
import { useSession } from '../session/SessionProvider';
import { AuthShell } from './AuthShell';

const HEALTH_RETRY_MS = 3000;

/**
 * Login (S6-01 to S6-03, S6-06a). On load it calls /api/health: the free API sleeps after
 * 15 idle minutes and takes about a minute to wake, so until it answers the page says so and
 * keeps the form disabled instead of looking broken (A#37).
 */
export function LoginPage() {
  const { api, signIn } = useSession();
  const navigate = useNavigate();
  const [serverReady, setServerReady] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      api
        .health()
        .then(() => {
          if (!cancelled) setServerReady(true);
        })
        .catch(() => {
          if (!cancelled) retry = setTimeout(check, HEALTH_RETRY_MS);
        });
    };
    check();
    return () => {
      cancelled = true;
      clearTimeout(retry);
    };
  }, [api]);

  const logIn = async (credentials: { email: string; password: string }) => {
    setBusy(true);
    setError(undefined);
    try {
      signIn(await api.login(credentials));
      void navigate('/', { replace: true });
    } catch (e) {
      setError(messageFor(e));
    } finally {
      setBusy(false);
    }
  };

  const disabled = !serverReady || busy;
  const demo = DEMO_LOGIN;

  return (
    <AuthShell title="Log in">
      {!serverReady && (
        <div className="mb-4">
          <Alert tone="info">Waking the server up, about a minute… The free server sleeps when idle.</Alert>
        </div>
      )}
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void logIn({ email, password });
        }}
      >
        <Field
          label="Email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
          }}
        />
        <Field
          label="Password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
          }}
        />
        {error && <Alert>{error}</Alert>}
        <Button type="submit" disabled={disabled}>
          Log in
        </Button>
        {demo && (
          <Button
            variant="secondary"
            disabled={disabled}
            onClick={() => {
              void logIn(demo);
            }}
          >
            Log in as demo user
          </Button>
        )}
      </form>
      <p className="mt-6 text-sm text-slate-600">
        New here?{' '}
        <Link to="/register" className="font-semibold text-coral-700 hover:underline">
          Create an account
        </Link>
      </p>
    </AuthShell>
  );
}
