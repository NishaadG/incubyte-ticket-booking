import type { BookingDto } from '../api/types';
import { canCancel } from '../lib/booking-rules';
import { formatEventDate } from '../lib/dates';
import { formatPaise } from '../lib/money';
import { Button, Pill } from './ui';

/** One booking in My Bookings (S6-14 to S6-16): status as text, Cancel only where allowed. */
export function BookingItem({
  booking,
  now,
  onCancel,
}: {
  booking: BookingDto;
  now: Date;
  onCancel: (booking: BookingDto) => void;
}) {
  return (
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone={booking.status === 'confirmed' ? 'success' : 'neutral'}>
            {booking.status === 'confirmed' ? 'Confirmed' : 'Cancelled'}
          </Pill>
          <span className="text-sm text-slate-700 tabular-nums">
            {booking.tickets} {booking.tickets === 1 ? 'ticket' : 'tickets'}
          </span>
          <span className="text-sm font-semibold text-slate-900 tabular-nums">
            {formatPaise(booking.totalPricePaise)}
          </span>
        </div>
        <p className="text-xs text-slate-500">Booked {formatEventDate(booking.bookedAt)}</p>
        {booking.eventCancelledByOrganiser && (
          <p className="text-sm text-amber-800">This event was cancelled by the organiser.</p>
        )}
      </div>
      {canCancel(booking, now) && (
        <Button
          variant="secondary"
          onClick={() => {
            onCancel(booking);
          }}
          aria-label={`Cancel booking of ${booking.tickets} ${booking.tickets === 1 ? 'ticket' : 'tickets'}`}
        >
          Cancel
        </Button>
      )}
    </li>
  );
}
