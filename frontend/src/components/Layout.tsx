import { LogOut, Ticket } from 'lucide-react';
import { NavLink, Outlet } from 'react-router';
import { useSession } from '../session/SessionProvider';

const navClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-lg px-3 py-2 text-sm font-medium ${isActive ? 'bg-coral-50 text-coral-800' : 'text-slate-600 hover:bg-slate-100'}`;

/** The frame around every logged-in page: app name, navigation, the user and Log out. */
export function Layout() {
  const { session, signOut } = useSession();
  const isAdmin = session?.user.role === 'admin';

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <NavLink to="/" className="flex items-center gap-2 font-semibold tracking-tight text-slate-900">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-coral-700 text-white">
              <Ticket size={18} aria-hidden />
            </span>
            Event Tickets
          </NavLink>
          <nav aria-label="Main" className="flex flex-1 gap-1">
            <NavLink to="/" end className={navClass}>
              Events
            </NavLink>
            <NavLink to="/bookings" className={navClass}>
              My Bookings
            </NavLink>
            {isAdmin && (
              <NavLink to="/admin" className={navClass}>
                Admin
              </NavLink>
            )}
          </nav>
          <div className="flex items-center gap-3 text-sm text-slate-600">
            <span>
              {session?.user.name}
              {isAdmin && <span className="ml-1 text-xs font-semibold text-coral-700">(admin)</span>}
            </span>
            <button
              type="button"
              onClick={signOut}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 font-medium text-slate-700 hover:bg-slate-100"
            >
              <LogOut size={16} aria-hidden /> Log out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
