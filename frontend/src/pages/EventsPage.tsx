import { Search } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { CATEGORIES, type Category, type EventDto, type SearchFilters } from '../api/types';
import { BookDialog } from '../components/BookDialog';
import { EventCard } from '../components/EventCard';
import { Alert, Button, Field, SkeletonCards } from '../components/ui';
import { CATEGORY_STYLE } from '../lib/categories';
import { dateRangeToQuery } from '../lib/dates';
import { messageFor } from '../lib/error-messages';
import { rupeesToPaise } from '../lib/money';
import { useNow } from '../lib/use-now';
import { useSession } from '../session/SessionProvider';

interface FilterForm {
  name: string;
  venue: string;
  category: '' | Category;
  from: string;
  to: string;
  minRupees: string;
  maxRupees: string;
}

const EMPTY: FilterForm = { name: '', venue: '', category: '', from: '', to: '', minRupees: '', maxRupees: '' };

/** Turns the form into API filters: dates by the browser's zone (A#10), prices into paise (A#9). */
function toFilters(form: FilterForm): { filters: SearchFilters; invalidPrice: boolean } {
  const min = form.minRupees.trim() ? rupeesToPaise(form.minRupees) : undefined;
  const max = form.maxRupees.trim() ? rupeesToPaise(form.maxRupees) : undefined;
  const invalidPrice =
    (form.minRupees.trim() !== '' && min === undefined) || (form.maxRupees.trim() !== '' && max === undefined);
  const range = dateRangeToQuery({
    ...(form.from && { from: form.from }),
    ...(form.to && { to: form.to }),
  });
  return {
    invalidPrice,
    filters: {
      ...(form.name.trim() && { name: form.name.trim() }),
      ...(form.venue.trim() && { venue: form.venue.trim() }),
      ...(form.category && { category: form.category }),
      ...range,
      ...(min !== undefined && { minPrice: min }),
      ...(max !== undefined && { maxPrice: max }),
    },
  };
}

/** Upcoming events with search and filters (S6-07 to S6-13). */
export function EventsPage() {
  const { api } = useSession();
  const now = useNow();
  const [form, setForm] = useState<FilterForm>(EMPTY);
  const [applied, setApplied] = useState<SearchFilters>({});
  const [events, setEvents] = useState<EventDto[] | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [booking, setBooking] = useState<EventDto | undefined>();
  const [notice, setNotice] = useState<string | undefined>();

  const load = useCallback(async () => {
    setError(undefined);
    try {
      const hasFilters = Object.keys(applied).length > 0;
      setEvents(hasFilters ? await api.searchEvents(applied) : await api.listEvents());
    } catch (e) {
      setError(messageFor(e));
      setEvents([]);
    }
  }, [api, applied]);

  useEffect(() => {
    void load();
  }, [load]);

  const { filters, invalidPrice } = toFilters(form);
  const set = (key: keyof FilterForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setForm({ ...form, [key]: e.target.value });
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Upcoming events</h1>
        <p className="mt-1 text-sm text-slate-600">Book tickets for concerts, conferences, sports and theatre.</p>
      </div>

      <form
        role="search"
        aria-label="Search events"
        className="grid gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:grid-cols-2 lg:grid-cols-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!invalidPrice) {
            setEvents(undefined);
            setApplied(filters);
          }
        }}
      >
        <Field label="Name" placeholder="e.g. jazz" value={form.name} onChange={set('name')} />
        <Field label="Venue" placeholder="e.g. Mumbai" value={form.venue} onChange={set('venue')} />
        <div className="flex flex-col gap-1">
          <label htmlFor="category" className="text-sm font-medium text-slate-700">
            Category
          </label>
          <select
            id="category"
            value={form.category}
            onChange={set('category')}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm"
          >
            <option value="">All categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_STYLE[c].label}
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="From" type="date" value={form.from} onChange={set('from')} />
          <Field label="To" type="date" value={form.to} onChange={set('to')} />
        </div>
        <Field label="Min price (₹)" inputMode="decimal" value={form.minRupees} onChange={set('minRupees')} />
        <Field label="Max price (₹)" inputMode="decimal" value={form.maxRupees} onChange={set('maxRupees')} />
        <div className="flex items-end gap-2 lg:col-span-2">
          <Button type="submit" disabled={invalidPrice}>
            <Search size={16} aria-hidden /> Search
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              setForm(EMPTY);
              setEvents(undefined);
              setApplied({});
            }}
          >
            Clear
          </Button>
          {invalidPrice && <p className="text-sm text-red-700">Prices must be amounts like 1500 or 1500.50.</p>}
        </div>
      </form>

      {notice && <Alert tone="success">{notice}</Alert>}
      {error && <Alert>{error}</Alert>}

      {events === undefined ? (
        <SkeletonCards />
      ) : events.length === 0 ? (
        <div className="rounded-2xl bg-white p-10 text-center shadow-sm ring-1 ring-slate-200">
          <p className="font-medium text-slate-900">No events match.</p>
          <p className="mt-1 text-sm text-slate-600">Try different filters, or clear them to see everything.</p>
        </div>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {events.map((event) => (
            <EventCard
              key={event.id}
              event={event}
              now={now}
              onBook={(e) => {
                setNotice(undefined);
                setBooking(e);
              }}
            />
          ))}
        </div>
      )}

      {booking && (
        <BookDialog
          event={booking}
          book={(tickets) => api.book(booking.id, tickets)}
          onClose={() => {
            setBooking(undefined);
          }}
          onBooked={(b) => {
            setBooking(undefined);
            setNotice(`Booked ${b.tickets} ${b.tickets === 1 ? 'ticket' : 'tickets'} for ${b.event.name}.`);
            void load();
          }}
        />
      )}

      {notice && (
        <p className="text-sm text-slate-600">
          See it in{' '}
          <Link to="/bookings" className="font-semibold text-coral-700 hover:underline">
            My Bookings
          </Link>
          .
        </p>
      )}
    </div>
  );
}
