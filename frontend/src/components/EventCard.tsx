import { CalendarDays, MapPin } from 'lucide-react';
import type { EventDto } from '../api/types';
import { bookingAvailability } from '../lib/booking-rules';
import { CATEGORY_STYLE } from '../lib/categories';
import { formatEventDate } from '../lib/dates';
import { formatPaise } from '../lib/money';
import { Button, Pill } from './ui';

/** One event in the grid (S6-07). Book is disabled when sold out or started (S6-11). */
export function EventCard({ event, now, onBook }: { event: EventDto; now: Date; onBook: (event: EventDto) => void }) {
  const { label, gradient, Icon } = CATEGORY_STYLE[event.category];
  const availability = bookingAvailability(event, now);
  const start = new Date(event.startsAt);

  return (
    <article className="flex flex-col overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
      <div className={`relative flex h-28 items-end justify-between bg-gradient-to-br p-4 text-white ${gradient}`}>
        <span className="flex items-center gap-1.5 text-xs font-semibold tracking-wide uppercase">
          <Icon size={16} aria-hidden /> {label}
        </span>
        <span className="rounded-xl bg-white/90 px-3 py-1.5 text-center text-slate-900 shadow-sm" aria-hidden>
          <span className="block text-xs font-semibold text-coral-700 uppercase">
            {start.toLocaleString('en-IN', { month: 'short' })}
          </span>
          <span className="block text-xl leading-none font-bold tabular-nums">{start.getDate()}</span>
        </span>
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <h3 className="text-lg font-semibold tracking-tight text-slate-900">{event.name}</h3>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600">
            <MapPin size={14} aria-hidden /> <span>{event.venue}</span>
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600">
            <CalendarDays size={14} aria-hidden /> <span>{formatEventDate(event.startsAt)}</span>
          </p>
        </div>

        <div className="mt-auto flex items-end justify-between gap-3">
          <div>
            <p className="text-lg font-semibold text-slate-900 tabular-nums">{formatPaise(event.pricePaise)}</p>
            {availability === 'available' ? (
              <p className="text-sm text-slate-600 tabular-nums">
                {event.seatsAvailable} {event.seatsAvailable === 1 ? 'seat' : 'seats'} left
              </p>
            ) : (
              <Pill tone="neutral">{availability === 'started' ? 'Started' : 'Sold out'}</Pill>
            )}
          </div>
          <Button
            disabled={availability !== 'available'}
            onClick={() => {
              onBook(event);
            }}
            aria-label={`Book ${event.name}`}
          >
            Book
          </Button>
        </div>
      </div>
    </article>
  );
}
