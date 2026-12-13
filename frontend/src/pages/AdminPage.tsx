import { Armchair, Pencil, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../api/client';
import { CATEGORIES, type Category, type EventDto, type EventPatch, type NewEventInput } from '../api/types';
import { Alert, Button, Dialog, Field, Pill } from '../components/ui';
import { bookingAvailability } from '../lib/booking-rules';
import { CATEGORY_STYLE } from '../lib/categories';
import { formatEventDate, fromDateTimeInput, toDateTimeInput } from '../lib/dates';
import { messageFor } from '../lib/error-messages';
import { formatPaise, paiseToRupeesInput, rupeesToPaise } from '../lib/money';
import { useNow } from '../lib/use-now';
import { useSession } from '../session/SessionProvider';

type Modal =
  | { kind: 'create' }
  | { kind: 'edit'; event: EventDto }
  | { kind: 'add-seats'; event: EventDto }
  | { kind: 'delete'; event: EventDto };

/** Admin screens (S6-17 to S6-21): create, edit, add seats, delete, and show past events. */
export function AdminPage() {
  const { api } = useSession();
  const now = useNow();
  const [includePast, setIncludePast] = useState(false);
  const [events, setEvents] = useState<EventDto[] | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [modal, setModal] = useState<Modal | undefined>();

  const load = useCallback(async () => {
    try {
      setEvents(await api.listEvents(includePast));
    } catch (e) {
      setError(messageFor(e));
    }
  }, [api, includePast]);

  useEffect(() => {
    void load();
  }, [load]);

  const done = () => {
    setModal(undefined);
    void load();
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Manage events</h1>
          <p className="mt-1 text-sm text-slate-600">Create, edit and remove events, and add seats.</p>
        </div>
        <div className="flex items-center gap-4">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={includePast}
              onChange={(e) => {
                setIncludePast(e.target.checked);
              }}
              className="h-4 w-4 accent-coral-700"
            />
            Show past events
          </label>
          <Button
            onClick={() => {
              setModal({ kind: 'create' });
            }}
          >
            <Plus size={16} aria-hidden /> New event
          </Button>
        </div>
      </div>

      {error && <Alert>{error}</Alert>}

      <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
        {events === undefined ? (
          <p className="p-6 text-sm text-slate-600">Loading…</p>
        ) : events.length === 0 ? (
          <p className="p-6 text-sm text-slate-600">No events yet. Create the first one.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {events.map((event) => {
              const { Icon, gradient, label } = CATEGORY_STYLE[event.category];
              const started = bookingAvailability(event, now) === 'started';
              return (
                <li key={event.id} className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
                  <div className="flex items-center gap-3">
                    <span
                      className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white ${gradient}`}
                    >
                      <Icon size={18} aria-label={label} />
                    </span>
                    <div>
                      <p className="font-semibold text-slate-900">
                        {event.name} <span className="font-mono text-xs text-slate-500">{event.code}</span>
                      </p>
                      <p className="text-sm text-slate-600">
                        {formatEventDate(event.startsAt)} · {event.venue} · {formatPaise(event.pricePaise)} ·{' '}
                        {event.seatsAvailable} seats left
                      </p>
                    </div>
                    {started && <Pill tone="neutral">Started</Pill>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setModal({ kind: 'edit', event });
                      }}
                    >
                      <Pencil size={14} aria-hidden /> Edit
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={started}
                      onClick={() => {
                        setModal({ kind: 'add-seats', event });
                      }}
                    >
                      <Armchair size={14} aria-hidden /> Add seats
                    </Button>
                    <Button
                      variant="ghost"
                      className="text-red-700"
                      onClick={() => {
                        setModal({ kind: 'delete', event });
                      }}
                    >
                      <Trash2 size={14} aria-hidden /> Delete
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {modal?.kind === 'create' && (
        <EventFormDialog
          onClose={() => {
            setModal(undefined);
          }}
          onSaved={done}
        />
      )}
      {modal?.kind === 'edit' && (
        <EventFormDialog
          event={modal.event}
          onClose={() => {
            setModal(undefined);
          }}
          onSaved={done}
        />
      )}
      {modal?.kind === 'add-seats' && (
        <AddSeatsDialog
          event={modal.event}
          onClose={() => {
            setModal(undefined);
          }}
          onSaved={done}
        />
      )}
      {modal?.kind === 'delete' && (
        <DeleteDialog
          event={modal.event}
          onClose={() => {
            setModal(undefined);
          }}
          onDeleted={done}
        />
      )}
    </div>
  );
}

interface FormState {
  code: string;
  name: string;
  venue: string;
  category: Category;
  startsAt: string;
  rupees: string;
  seats: string;
}

/** Create or edit. Editing has no seats field (A#17) and sends only the fields that changed (A#31). */
function EventFormDialog({ event, onClose, onSaved }: { event?: EventDto; onClose: () => void; onSaved: () => void }) {
  const { api } = useSession();
  const initial: FormState = event
    ? {
        code: event.code,
        name: event.name,
        venue: event.venue,
        category: event.category,
        startsAt: toDateTimeInput(event.startsAt),
        rupees: paiseToRupeesInput(event.pricePaise),
        seats: '',
      }
    : { code: '', name: '', venue: '', category: 'concert', startsAt: '', rupees: '', seats: '100' };
  const [form, setForm] = useState(initial);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const set = (key: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setForm({ ...form, [key]: e.target.value });
  };

  const pricePaise = rupeesToPaise(form.rupees);

  const save = async () => {
    if (pricePaise === undefined) {
      setFieldErrors({ pricePaise: 'Enter an amount like 1500 or 1500.50.' });
      return;
    }
    setBusy(true);
    setError(undefined);
    setFieldErrors({});
    try {
      if (event) {
        const patch: EventPatch = {};
        if (form.code !== initial.code) patch.code = form.code;
        if (form.name !== initial.name) patch.name = form.name;
        if (form.venue !== initial.venue) patch.venue = form.venue;
        if (form.category !== initial.category) patch.category = form.category;
        if (form.startsAt !== initial.startsAt) patch.startsAt = fromDateTimeInput(form.startsAt);
        if (pricePaise !== event.pricePaise) patch.pricePaise = pricePaise;
        if (Object.keys(patch).length > 0) await api.updateEvent(event.id, patch);
      } else {
        const input: NewEventInput = {
          code: form.code,
          name: form.name,
          venue: form.venue,
          category: form.category,
          startsAt: form.startsAt ? fromDateTimeInput(form.startsAt) : '',
          pricePaise,
          seatsAvailable: Number(form.seats),
        };
        await api.createEvent(input);
      }
      onSaved();
    } catch (e) {
      const fields = e instanceof ApiError ? e.fieldErrors() : {};
      setFieldErrors(fields);
      setError(messageFor(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog title={event ? `Edit ${event.name}` : 'New event'} onClose={onClose}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field
          label="Event code"
          value={form.code}
          onChange={set('code')}
          error={fieldErrors.code}
          hint="3–20 characters: A–Z, 0–9 and -."
          required
        />
        <Field label="Name" value={form.name} onChange={set('name')} error={fieldErrors.name} required />
        <Field label="Venue" value={form.venue} onChange={set('venue')} error={fieldErrors.venue} required />
        <div className="flex flex-col gap-1">
          <label htmlFor="event-category" className="text-sm font-medium text-slate-700">
            Category
          </label>
          <select
            id="event-category"
            value={form.category}
            onChange={set('category')}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_STYLE[c].label}
              </option>
            ))}
          </select>
        </div>
        <Field
          label="Starts at"
          type="datetime-local"
          value={form.startsAt}
          onChange={set('startsAt')}
          error={fieldErrors.startsAt}
          required
        />
        <Field
          label="Ticket price (₹)"
          inputMode="decimal"
          value={form.rupees}
          onChange={set('rupees')}
          error={fieldErrors.pricePaise}
          hint="0 for a free event."
          required
        />
        {!event && (
          <Field
            label="Seats"
            type="number"
            min={1}
            max={150000}
            value={form.seats}
            onChange={set('seats')}
            error={fieldErrors.seatsAvailable}
            required
          />
        )}
        {error && <Alert>{error}</Alert>}
        <div className="mt-2 flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? 'Saving…' : event ? 'Save changes' : 'Create event'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function AddSeatsDialog({ event, onClose, onSaved }: { event: EventDto; onClose: () => void; onSaved: () => void }) {
  const { api } = useSession();
  const [seats, setSeats] = useState('10');
  const [error, setError] = useState<string | undefined>();

  return (
    <Dialog title={`Add seats to ${event.name}`} onClose={onClose}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          api.addSeats(event.id, Number(seats)).then(onSaved, (err: unknown) => {
            setError(messageFor(err));
          });
        }}
      >
        <Field
          label="Seats to add"
          type="number"
          min={1}
          max={10000}
          value={seats}
          onChange={(e) => {
            setSeats(e.target.value);
          }}
          hint={`Currently ${event.seatsAvailable} seats left. 1 to 10,000 at a time.`}
          required
        />
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">Add seats</Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Deleting cancels the event's confirmed bookings, so it asks first (A#16, A#35). */
function DeleteDialog({ event, onClose, onDeleted }: { event: EventDto; onClose: () => void; onDeleted: () => void }) {
  const { api } = useSession();
  const [error, setError] = useState<string | undefined>();

  return (
    <Dialog title={`Delete ${event.name}?`} onClose={onClose}>
      <p className="text-sm text-slate-700">
        This removes the event from every list. If it hasn't started yet,{' '}
        <strong>all its confirmed bookings will be cancelled</strong> and their seats released.
      </p>
      {error && (
        <div className="mt-3">
          <Alert>{error}</Alert>
        </div>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Keep event
        </Button>
        <Button
          variant="danger"
          onClick={() => {
            api.deleteEvent(event.id).then(onDeleted, (err: unknown) => {
              setError(messageFor(err));
            });
          }}
        >
          Delete event
        </Button>
      </div>
    </Dialog>
  );
}
