import { loadConfig } from '../config/load-config.js';
import { runMigrations } from './migrate.js';

// `npm run migrate` applies all pending migrations; `npm run migrate -- down` undoes the last one.
const direction = process.argv[2] === 'down' ? 'down' : 'latest';

try {
  const { databaseUrl } = loadConfig(process.env);
  await runMigrations(databaseUrl, direction);
  console.log(direction === 'latest' ? 'Database is up to date.' : 'Last migration undone.');
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
