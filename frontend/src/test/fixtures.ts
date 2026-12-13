import type { BookingDto, EventDto } from '../api/types';

export const NOW = new Date('2027-01-15T10:00:00Z');

export const anEvent = (overrides: Partial<EventDto> = {}): EventDto => ({
  id: 'e1',
  code: 'MONSOON-1',
  name: 'Monsoon Beats Live',
  venue: 'NSCI Dome, Mumbai',
  category: 'concert',
  startsAt: '2027-02-15T14:00:00.000Z',
  pricePaise: 150000,
  seatsAvailable: 5,
  ...overrides,
});

export const aBooking = (overrides: Partial<BookingDto> = {}): BookingDto => ({
  id: 'b1',
  status: 'confirmed',
  tickets: 2,
  totalPricePaise: 300000,
  bookedAt: '2027-01-10T08:00:00.000Z',
  event: {
    id: 'e1',
    code: 'MONSOON-1',
    name: 'Monsoon Beats Live',
    venue: 'NSCI Dome, Mumbai',
    category: 'concert',
    startsAt: '2027-02-15T14:00:00.000Z',
  },
  eventCancelledByOrganiser: false,
  ...overrides,
});
