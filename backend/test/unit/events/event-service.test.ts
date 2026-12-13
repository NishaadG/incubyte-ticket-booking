import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { ConflictError, NotFoundError, ValidationError } from '../../../src/domain/errors.js';
import {
  EventCodeTakenError,
  type Event,
  type EventPatch,
  type EventQuery,
  type EventRepository,
  type NewEvent,
} from '../../../src/events/event-repository.js';
import { EventService } from '../../../src/events/event-service.js';
import type { Booking } from '../../../src/bookings/booking-repository.js';
import { InMemoryBookingRepository } from '../fakes/in-memory-booking-repository.js';

const NOW = new Date('2027-01-15T10:00:00Z');
const HOUR = 60 * 60 * 1000;

class InMemoryEventRepository implements EventRepository {
  events: (Event & { deletedAt: Date | null })[] = [];
  lastQuery: EventQuery | undefined;

  create(event: NewEvent): Promise<Event> {
    if (this.events.some((e) => e.code === event.code)) return Promise.reject(new EventCodeTakenError());
    const created = { id: randomUUID(), deletedAt: null, ...event };
    this.events.push(created);
    return Promise.resolve(created);
  }

  findActive(id: string): Promise<Event | undefined> {
    return Promise.resolve(this.events.find((e) => e.id === id && e.deletedAt === null));
  }

  update(id: string, patch: EventPatch): Promise<Event | undefined> {
    const event = this.events.find((e) => e.id === id && e.deletedAt === null);
    if (!event) return Promise.resolve(undefined);
    if (patch.code && this.events.some((e) => e.code === patch.code && e.id !== id)) {
      return Promise.reject(new EventCodeTakenError());
    }
    Object.assign(event, patch);
    return Promise.resolve(event);
  }

  list(query: EventQuery): Promise<Event[]> {
    this.lastQuery = query;
    return Promise.resolve(this.events.filter((e) => e.deletedAt === null));
  }
}

const newEvent = (overrides: Partial<NewEvent> = {}): NewEvent => ({
  code: 'COLDPLAY-27',
  name: 'Coldplay Live',
  venue: 'DY Patil Stadium',
  category: 'concert',
  startsAt: new Date(NOW.getTime() + 24 * HOUR),
  pricePaise: 250000,
  seatsAvailable: 100,
  ...overrides,
});

describe('EventService', () => {
  let repo: InMemoryEventRepository;
  let scopes: InMemoryBookingRepository;
  let events: EventService;

  beforeEach(() => {
    repo = new InMemoryEventRepository();
    // Shares the same events array, as both repositories share one database.
    scopes = new InMemoryBookingRepository(repo.events, [], () => NOW);
    events = new EventService(repo, scopes, () => NOW);
  });

  const booking = (eventId: string, tickets: number, status: Booking['status'] = 'confirmed'): Booking => {
    const b: Booking = {
      id: randomUUID(),
      userId: randomUUID(),
      eventId,
      tickets,
      totalPricePaise: 0,
      status,
      bookedAt: NOW,
    };
    scopes.bookings.push(b);
    return b;
  };

  describe('create', () => {
    it('creates an event that starts in the future', async () => {
      await expect(events.create(newEvent())).resolves.toMatchObject({ code: 'COLDPLAY-27' });
    });

    it.each([
      ['exactly now', 0],
      ['in the past', -HOUR],
    ])('rejects a start time %s with 400 EVENT_IN_PAST (A#6)', async (_label, offset) => {
      const attempt = events.create(newEvent({ startsAt: new Date(NOW.getTime() + offset) }));

      await expect(attempt).rejects.toBeInstanceOf(ValidationError);
      await expect(attempt).rejects.toMatchObject({ code: 'EVENT_IN_PAST', errors: [{ field: 'startsAt' }] });
      expect(repo.events).toHaveLength(0);
    });

    it('rejects a code already in use with 409 EVENT_CODE_TAKEN on the code field (A#4)', async () => {
      await events.create(newEvent());

      const attempt = events.create(newEvent({ name: 'Another' }));

      await expect(attempt).rejects.toBeInstanceOf(ConflictError);
      await expect(attempt).rejects.toMatchObject({ code: 'EVENT_CODE_TAKEN', errors: [{ field: 'code' }] });
    });
  });

  describe('update', () => {
    it('changes only the fields sent (A#31)', async () => {
      const { id } = await events.create(newEvent());

      const updated = await events.update(id, { venue: 'Wankhede Stadium' });

      expect(updated).toMatchObject({ venue: 'Wankhede Stadium', name: 'Coldplay Live', code: 'COLDPLAY-27' });
    });

    it('rejects moving the start time into the past (A#6)', async () => {
      const { id } = await events.create(newEvent());

      await expect(events.update(id, { startsAt: new Date(NOW.getTime() - HOUR) })).rejects.toMatchObject({
        code: 'EVENT_IN_PAST',
      });
      expect(repo.events[0]?.startsAt.getTime()).toBe(NOW.getTime() + 24 * HOUR);
    });

    it('accepts resending the unchanged start time of an event that has started (A#31)', async () => {
      const startedAt = new Date(NOW.getTime() - HOUR);
      repo.events.push({ id: 'started', deletedAt: null, ...newEvent({ startsAt: startedAt }) });

      const updated = await events.update('started', { startsAt: new Date(startedAt), name: 'Typo fixed' });

      expect(updated.name).toBe('Typo fixed');
    });

    it.each([
      ['back into the future, which would reopen booking', 24 * HOUR],
      ['to another time in the past', -2 * HOUR],
    ])("refuses to move a started event's start time %s, with 409 EVENT_STARTED (A#31)", async (_label, offset) => {
      const startedAt = new Date(NOW.getTime() - HOUR);
      repo.events.push({ id: 'started', deletedAt: null, ...newEvent({ startsAt: startedAt }) });

      const attempt = events.update('started', { startsAt: new Date(NOW.getTime() + offset), name: 'Renamed' });

      await expect(attempt).rejects.toBeInstanceOf(ConflictError);
      await expect(attempt).rejects.toMatchObject({ code: 'EVENT_STARTED', errors: [{ field: 'startsAt' }] });
      expect(repo.events[0]).toMatchObject({ startsAt: startedAt, name: 'Coldplay Live' });
    });

    it('lets an event that has started have its other fields edited (A#6)', async () => {
      repo.events.push({ id: 'started', deletedAt: null, ...newEvent({ startsAt: new Date(NOW.getTime() - HOUR) }) });

      await expect(events.update('started', { venue: 'New venue' })).resolves.toMatchObject({ venue: 'New venue' });
    });

    it('rejects a code used by another event with 409', async () => {
      await events.create(newEvent({ code: 'TAKEN-1' }));
      const { id } = await events.create(newEvent({ code: 'MINE-1' }));

      await expect(events.update(id, { code: 'TAKEN-1' })).rejects.toMatchObject({ code: 'EVENT_CODE_TAKEN' });
    });

    it('returns 404 EVENT_NOT_FOUND for an unknown or deleted event', async () => {
      const { id } = await events.create(newEvent());
      await events.delete(id);

      await expect(events.update(id, { name: 'x' })).rejects.toBeInstanceOf(NotFoundError);
      await expect(events.update(randomUUID(), { name: 'x' })).rejects.toMatchObject({ code: 'EVENT_NOT_FOUND' });
    });
  });

  describe('delete and get', () => {
    it('soft-deletes at the current time, after which the event is not found (A#16)', async () => {
      const { id } = await events.create(newEvent());

      await events.delete(id);

      expect(repo.events[0]?.deletedAt).toEqual(NOW);
      await expect(events.get(id)).rejects.toMatchObject({ code: 'EVENT_NOT_FOUND' });
      await expect(events.delete(id)).rejects.toBeInstanceOf(NotFoundError);
    });

    it('cancels the confirmed bookings of an upcoming event and returns their seats (S4-23, A#16)', async () => {
      const { id } = await events.create(newEvent({ seatsAvailable: 10 }));
      const stored = repo.events[0];
      if (stored) stored.seatsAvailable = 5; // 5 seats already booked below
      const a = booking(id, 2);
      const b = booking(id, 3);
      const alreadyCancelled = booking(id, 4, 'cancelled');

      await events.delete(id);

      expect([a.status, b.status, alreadyCancelled.status]).toEqual(['cancelled', 'cancelled', 'cancelled']);
      expect(repo.events[0]?.seatsAvailable).toBe(10);
    });

    it('leaves the bookings of an event that has started exactly as they were (S4-24, A#16)', async () => {
      repo.events.push({ id: 'started', deletedAt: null, ...newEvent({ startsAt: new Date(NOW.getTime() - HOUR) }) });
      const b = booking('started', 2);

      await events.delete('started');

      expect(b.status).toBe('confirmed');
      expect(repo.events[0]?.deletedAt).toEqual(NOW);
    });

    it('returns an event that has started to anyone (A#32)', async () => {
      repo.events.push({ id: 'started', deletedAt: null, ...newEvent({ startsAt: new Date(NOW.getTime() - HOUR) }) });

      await expect(events.get('started')).resolves.toMatchObject({ id: 'started' });
    });
  });

  describe('addSeats', () => {
    it('raises seats available by exactly the amount (S4-10)', async () => {
      const { id } = await events.create(newEvent({ seatsAvailable: 100 }));

      await expect(events.addSeats(id, 50)).resolves.toMatchObject({ id, seatsAvailable: 150 });
      expect(repo.events[0]?.seatsAvailable).toBe(150);
    });

    it('accepts reaching exactly 150,000, and refuses going past it with 409 SEAT_CAP_EXCEEDED (S4-12)', async () => {
      const { id } = await events.create(newEvent({ seatsAvailable: 140000 }));

      await events.addSeats(id, 10000);
      await expect(events.addSeats(id, 1)).rejects.toMatchObject({ code: 'SEAT_CAP_EXCEEDED' });
      expect(repo.events[0]?.seatsAvailable).toBe(150000);
    });

    it('refuses an event that has started with 409 EVENT_STARTED, and 404s unknown or deleted events (S4-13)', async () => {
      repo.events.push({ id: 'started', deletedAt: null, ...newEvent({ startsAt: new Date(NOW.getTime() - HOUR) }) });
      const { id } = await events.create(newEvent({ code: 'GONE-1' }));
      await events.delete(id);

      await expect(events.addSeats('started', 1)).rejects.toBeInstanceOf(ConflictError);
      await expect(events.addSeats('started', 1)).rejects.toMatchObject({ code: 'EVENT_STARTED' });
      await expect(events.addSeats(id, 1)).rejects.toMatchObject({ code: 'EVENT_NOT_FOUND' });
      await expect(events.addSeats(randomUUID(), 1)).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe('list and search', () => {
    it('asks the repository for events relative to the server clock (A#15)', async () => {
      await events.list({ includePast: false });

      expect(repo.lastQuery).toEqual({ now: NOW, includePast: false });
    });

    it('passes search filters through with the server clock', async () => {
      await events.search({ name: 'cold', category: 'concert', minPricePaise: 0 }, { includePast: true });

      expect(repo.lastQuery).toEqual({
        now: NOW,
        includePast: true,
        name: 'cold',
        category: 'concert',
        minPricePaise: 0,
      });
    });
  });
});
