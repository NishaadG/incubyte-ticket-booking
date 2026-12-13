import { useCallback, useEffect, useState } from 'react';
import type { BookingDto } from '../api/types';
import { BookingItem } from '../components/BookingItem';
import { Alert, SkeletonCards } from '../components/ui';
import { CATEGORY_STYLE } from '../lib/categories';
import { formatEventDate } from '../lib/dates';
import { messageFor } from '../lib/error-messages';
import { useNow } from '../lib/use-now';
import { useSession } from '../session/SessionProvider';

interface EventGroup {
  event: BookingDto['event'];
  bookings: BookingDto[];
}

/**
 * Bookings come newest first, so grouping by event in order of first appearance orders the
 * groups by their newest booking (A#12, A#35).
 */
function groupByEvent(bookings: BookingDto[]): EventGroup[] {
  const groups = new Map<string, EventGroup>();
  for (const booking of bookings) {
    const group = groups.get(booking.event.id) ?? { event: booking.event, bookings: [] };
    group.bookings.push(booking);
    groups.set(booking.event.id, group);
  }
  return [...groups.values()];
}

/** My Bookings (S6-14 to S6-16). */
export function MyBookingsPage() {
  const { api } = useSession();
  const now = useNow();
  const [bookings, setBookings] = useState<BookingDto[] | undefined>();
  const [error, setError] = useState<string | undefined>();

  const load = useCallback(async () => {
    try {
      setBookings(await api.myBookings());
    } catch (e) {
      setError(messageFor(e));
      setBookings([]);
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  const cancel = async (booking: BookingDto) => {
    setError(undefined);
    try {
      await api.cancelBooking(booking.id);
    } catch (e) {
      setError(messageFor(e));
    }
    await load();
  };

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">My Bookings</h1>
      {error && <Alert>{error}</Alert>}

      {bookings === undefined ? (
        <SkeletonCards count={2} />
      ) : bookings.length === 0 ? (
        <div className="rounded-2xl bg-white p-10 text-center shadow-sm ring-1 ring-slate-200">
          <p className="font-medium text-slate-900">No bookings yet.</p>
          <p className="mt-1 text-sm text-slate-600">Book an event and it will show up here.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {groupByEvent(bookings).map(({ event, bookings: items }) => {
            const { gradient, Icon, label } = CATEGORY_STYLE[event.category];
            return (
              <section
                key={event.id}
                aria-label={event.name}
                className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200"
              >
                <div className="flex items-center gap-4 border-b border-slate-100 p-4">
                  <span
                    className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white ${gradient}`}
                  >
                    <Icon size={20} aria-label={label} />
                  </span>
                  <div>
                    <h2 className="font-semibold text-slate-900">{event.name}</h2>
                    <p className="text-sm text-slate-600">
                      {formatEventDate(event.startsAt)} · {event.venue}
                    </p>
                  </div>
                </div>
                <ul className="divide-y divide-slate-100 px-4">
                  {items.map((b) => (
                    <BookingItem
                      key={b.id}
                      booking={b}
                      now={now}
                      onCancel={(item) => {
                        void cancel(item);
                      }}
                    />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
