import { ConfigError } from './config/load-config.js';
import { startServer } from './server.js';

// Entry point. All logic lives in startServer, which is tested; this file only connects it
// to the real process environment and network.
try {
  startServer(process.env, {
    listen: (app, port) => {
      app.listen(port, () => {
        console.log(`API listening on port ${port}`);
      });
    },
  });
} catch (error) {
  console.error(error instanceof ConfigError ? error.message : error);
  process.exit(1);
}
