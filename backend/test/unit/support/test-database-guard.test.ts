import { describe, expect, it } from 'vitest';
import { assertIsTestDatabase } from '../../support/test-database-guard.js';

describe('assertIsTestDatabase', () => {
  it.each([
    'postgres://postgres:postgres@localhost:5432/ticket_booking_test',
    'postgresql://u:p@ci-host/anything_test?sslmode=disable',
  ])('allows %s, whose database name ends in _test', (url) => {
    expect(() => {
      assertIsTestDatabase(url);
    }).not.toThrow();
  });

  it.each([
    'postgres://postgres:postgres@localhost:5432/ticket_booking',
    'postgres://u:p@prod-host/ticket_booking_testing',
    'postgres://u:p@host_test/ticket_booking',
    'postgres://u:p@localhost:5432/',
  ])('refuses %s, whose database name does not end in _test', (url) => {
    expect(() => {
      assertIsTestDatabase(url);
    }).toThrow(/_test/);
  });
});
