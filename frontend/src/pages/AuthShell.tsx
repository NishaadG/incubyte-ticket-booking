import { Ticket } from 'lucide-react';
import type { ReactNode } from 'react';

/** The login and register frame: a coral brand panel beside the form (DESIGN.md). */
export function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <aside className="flex flex-col justify-between bg-gradient-to-br from-coral-600 to-coral-800 p-8 text-white lg:p-12">
        <div className="flex items-center gap-2 text-lg font-semibold">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-white/15">
            <Ticket size={20} aria-hidden />
          </span>
          Event Tickets
        </div>
        <div className="my-10 max-w-md">
          <p className="text-3xl leading-tight font-semibold tracking-tight lg:text-4xl">
            Find concerts, conferences, sports and theatre near you, and book your seats in seconds.
          </p>
        </div>
        <p className="hidden text-sm text-white/80 lg:block">Browse upcoming events and book tickets.</p>
      </aside>
      <main className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-sm">
          <h1 className="mb-6 text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
          {children}
        </div>
      </main>
    </div>
  );
}
