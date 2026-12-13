import { Argon2PasswordHasher } from '../auth/argon2-password-hasher.js';
import { loadSeedConfig } from '../config/load-seed-config.js';
import { createDatabase } from '../db/database.js';
import { runSeed } from './seed.js';

// `npm run seed`: creates or refreshes the admin, the demo user and the sample events.
try {
  const config = loadSeedConfig(process.env);
  const db = createDatabase(config.databaseUrl, { maxConnections: 2 });
  try {
    await runSeed(db, config, { hasher: new Argon2PasswordHasher(), now: () => new Date() });
    console.log('Seed complete.');
  } finally {
    await db.destroy();
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
