import { useState } from 'react';
import type { BookingDto, EventDto } from '../api/types';
import { isValidTicketCount } from '../lib/booking-rules';
import { messageFor } from '../lib/error-messages';
import { formatPaise } from '../lib/money';
import { Alert, Button, Dialog, Field } from './ui';

/**
 * Choose how many tickets, see the total, confirm (S6-12, S6-13, A#35). The count is checked
 * here only to guide the user; the server decides (A#15), and its refusal is shown by code.
 */
export function BookDialog({
  event,
  book,
  onBooked,
  onClose,
}: {
  event: EventDto;
  book: (tickets: number) => Promise<BookingDto>;
  onBooked: (booking: BookingDto) => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState('1');
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const tickets = value.trim() === '' ? Number.NaN : Number(value);
  const valid = isValidTicketCount(tickets, event.seatsAvailable);

  const confirm = async () => {
    setBusy(true);
    setError(undefined);
    try {
      onBooked(await book(tickets));
    } catch (e) {
      setError(messageFor(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog title={`Book ${event.name}`} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) void confirm();
        }}
      >
        <Field
          label="Tickets"
          type="number"
          inputMode="numeric"
          min={1}
          max={event.seatsAvailable}
          step={1}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
          }}
          error={value !== '' && !valid ? `Choose a whole number from 1 to ${event.seatsAvailable}.` : undefined}
          hint={`${event.seatsAvailable} ${event.seatsAvailable === 1 ? 'seat' : 'seats'} left · ${formatPaise(event.pricePaise)} each`}
        />

        <div className="flex items-center justify-between rounded-lg bg-slate-50 px-4 py-3">
          <span className="text-sm text-slate-600">Total</span>
          <span className="text-lg font-semibold text-slate-900 tabular-nums">
            {valid ? formatPaise(event.pricePaise * tickets) : '—'}
          </span>
        </div>

        {error && <Alert>{error}</Alert>}

        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Back
          </Button>
          <Button type="submit" disabled={!valid || busy}>
            {busy ? 'Booking…' : 'Confirm booking'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
