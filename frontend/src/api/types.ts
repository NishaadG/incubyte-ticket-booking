/** The API's JSON shapes (ASSUMPTIONS #26, #33): camelCase fields, money in paise, ISO times. */

export type Category = 'concert' | 'conference' | 'sports' | 'theatre';
export const CATEGORIES: Category[] = ['concert', 'conference', 'sports', 'theatre'];

export interface EventDto {
  id: string;
  code: string;
  name: string;
  venue: string;
  category: Category;
  startsAt: string;
  pricePaise: number;
  seatsAvailable: number;
}

export interface BookingDto {
  id: string;
  status: 'confirmed' | 'cancelled';
  tickets: number;
  totalPricePaise: number;
  bookedAt: string;
  event: Pick<EventDto, 'id' | 'code' | 'name' | 'venue' | 'category' | 'startsAt'>;
  eventCancelledByOrganiser: boolean;
}

export interface UserDto {
  id: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
}

export interface AuthResult {
  token: string;
  user: UserDto;
}

export interface NewEventInput {
  code: string;
  name: string;
  venue: string;
  category: Category;
  startsAt: string;
  pricePaise: number;
  seatsAvailable: number;
}

export type EventPatch = Partial<Omit<NewEventInput, 'seatsAvailable'>>;

export interface SearchFilters {
  name?: string;
  venue?: string;
  category?: Category;
  from?: string;
  to?: string;
  minPrice?: number;
  maxPrice?: number;
}
