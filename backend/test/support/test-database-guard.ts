/**
 * API tests empty every table before each test. Running them against the wrong database
 * would wipe real data, so the setup refuses any database whose name doesn't end in
 * `_test` (ASSUMPTIONS #22).
 */
export function assertIsTestDatabase(databaseUrl: string): void {
  const databaseName = decodeURIComponent(new URL(databaseUrl).pathname.replace(/^\//, ''));
  if (!databaseName.endsWith('_test')) {
    throw new Error(
      `Refusing to run API tests: database "${databaseName}" does not end in _test. ` +
        'Point TEST_DATABASE_URL at a dedicated test database.',
    );
  }
}
