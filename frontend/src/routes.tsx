import { Navigate, Outlet, type RouteObject } from 'react-router';
import { Layout } from './components/Layout';
import { AdminPage } from './pages/AdminPage';
import { EventsPage } from './pages/EventsPage';
import { LoginPage } from './pages/LoginPage';
import { MyBookingsPage } from './pages/MyBookingsPage';
import { RegisterPage } from './pages/RegisterPage';
import { SessionProvider, useSession } from './session/SessionProvider';

/** Every event page needs a login (A#14): visitors land on the login page first. */
function RequireLogin() {
  const { session } = useSession();
  return session ? <Outlet /> : <Navigate to="/login" replace />;
}

/** Admin screens are hidden from others; the API refuses them anyway (403). */
function RequireAdmin() {
  const { session } = useSession();
  return session?.user.role === 'admin' ? <Outlet /> : <Navigate to="/" replace />;
}

function GuestOnly() {
  const { session } = useSession();
  return session ? <Navigate to="/" replace /> : <Outlet />;
}

export const routes: RouteObject[] = [
  {
    element: (
      <SessionProvider>
        <Outlet />
      </SessionProvider>
    ),
    children: [
      {
        element: <GuestOnly />,
        children: [
          { path: '/login', element: <LoginPage /> },
          { path: '/register', element: <RegisterPage /> },
        ],
      },
      {
        element: <RequireLogin />,
        children: [
          {
            element: <Layout />,
            children: [
              { path: '/', element: <EventsPage /> },
              { path: '/bookings', element: <MyBookingsPage /> },
              { element: <RequireAdmin />, children: [{ path: '/admin', element: <AdminPage /> }] },
            ],
          },
        ],
      },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
];
