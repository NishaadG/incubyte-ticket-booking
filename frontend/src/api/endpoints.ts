import type { ApiClient } from './client';
import type { AuthResult, BookingDto, EventDto, EventPatch, NewEventInput, SearchFilters } from './types';

/** One typed function per API endpoint. */
export function createApi(client: ApiClient) {
  return {
    health: () => client.request<{ status: string }>('GET', '/health'),

    login: (body: { email: string; password: string }) => client.request<AuthResult>('POST', '/auth/login', body),
    register: (body: { name: string; email: string; password: string }) =>
      client.request<AuthResult>('POST', '/auth/register', body),

    listEvents: (includePast = false) =>
      client.request<EventDto[]>('GET', includePast ? '/events?includePast=true' : '/events'),
    searchEvents: (filters: SearchFilters) => client.request<EventDto[]>('GET', `/events/search?${toQuery(filters)}`),
    createEvent: (event: NewEventInput) => client.request<EventDto>('POST', '/events', event),
    updateEvent: (id: string, patch: EventPatch) => client.request<EventDto>('PUT', `/events/${id}`, patch),
    deleteEvent: (id: string) => client.request<undefined>('DELETE', `/events/${id}`),
    addSeats: (id: string, seats: number) => client.request<EventDto>('POST', `/events/${id}/add-seats`, { seats }),

    book: (eventId: string, tickets: number) =>
      client.request<BookingDto>('POST', `/events/${eventId}/book`, { tickets }),
    myBookings: () => client.request<BookingDto[]>('GET', '/bookings/me'),
    cancelBooking: (id: string) => client.request<BookingDto>('POST', `/bookings/${id}/cancel`),
  };
}

export type Api = ReturnType<typeof createApi>;

function toQuery(filters: SearchFilters): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  return params.toString();
}
