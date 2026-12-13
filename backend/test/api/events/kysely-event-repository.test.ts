import { describe, expect, it } from 'vitest';
import { KyselyEventRepository } from '../../../src/events/kysely-event-repository.js';
import { useTestDatabase } from '../../support/test-database.js';

// "Upcoming" is decided against a `now` passed in, so an exact boundary can be tested
// here, which isn't possible through HTTP with a moving clock (spec S3-20, A#15).
describe('KyselyEventRepository.list', () => {
  const t = useTestDatabase();
  const NOW = new Date('2030-06-01T12:00:00.000Z');

  const insert = (code: string, startsAt: Date) =>
    t.db
      .insertInto('events')
      .values({ code, name: code, venue: 'V', category: 'sports', startsAt, pricePaise: 0, seatsAvailable: 1 })
      .execute();

  it('excludes an event starting exactly now, and includes one starting a millisecond later', async () => {
    await insert('AT-NOW', NOW);
    await insert('JUST-AFTER', new Date(NOW.getTime() + 1));
    await insert('JUST-BEFORE', new Date(NOW.getTime() - 1));

    const events = await new KyselyEventRepository(t.db).list({ now: NOW, includePast: false });

    expect(events.map((e) => e.code)).toEqual(['JUST-AFTER']);
  });
});
