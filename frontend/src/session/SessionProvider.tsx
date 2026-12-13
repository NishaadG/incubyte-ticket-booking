import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { createApiClient } from '../api/client';
import { createApi, type Api } from '../api/endpoints';
import type { AuthResult } from '../api/types';
import { API_BASE_URL } from '../config';
import { clearSession, readSession, writeSession, type Session } from './session-storage';

interface SessionValue {
  session: Session | undefined;
  api: Api;
  signIn: (result: AuthResult) => void;
  signOut: () => void;
}

const SessionContext = createContext<SessionValue | undefined>(undefined);

/**
 * Holds the login session and the API client. Any 401 from the API clears the session and goes
 * to the login page (A#21, S6-05). The role is only used to decide what to show; the server
 * checks it on every request.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const [session, setSession] = useState<Session | undefined>(readSession);

  const endSession = useCallback(() => {
    clearSession();
    setSession(undefined);
    void navigate('/login', { replace: true });
  }, [navigate]);

  const api = useMemo(
    () =>
      createApi(
        createApiClient({ baseUrl: API_BASE_URL, getToken: () => readSession()?.token, onUnauthorized: endSession }),
      ),
    [endSession],
  );

  const value = useMemo<SessionValue>(
    () => ({
      session,
      api,
      signIn: (result) => {
        writeSession(result);
        setSession(result);
      },
      signOut: endSession,
    }),
    [session, api, endSession],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession() must be used inside <SessionProvider>.');
  return value;
}
