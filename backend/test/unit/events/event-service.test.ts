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

  softDelete(id: string, at: Date): Promise<boolean> {
    const event = this.events.find((e) => e.id === id && e.deletedAt === null);
    if (event) event.deletedAt = at;
    return Promise.resolve(event !== undefined);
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
  let events: EventService;

  beforeEach(() => {
    repo = new InMemoryEventRepository();
    events = new EventService(repo, () => NOW);
  });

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

    it('returns an event that has started to anyone (A#32)', async () => {
      repo.events.push({ id: 'started', deletedAt: null, ...newEvent({ startsAt: new Date(NOW.getTime() - HOUR) }) });

      await expect(events.get('started')).resolves.toMatchObject({ id: 'started' });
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
