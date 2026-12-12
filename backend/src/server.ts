import { Router, type Express } from 'express';
import { loadConfig, type Config, type Env } from './config/load-config.js';
import { createApp } from './http/app.js';
import { consoleLogger, type Logger } from './logging/logger.js';

export interface ServerDependencies {
  /** Starts accepting requests. Injected so tests can check it is never reached with bad settings. */
  listen: (app: Express, port: number) => void;
  logger?: Logger;
}

/**
 * The composition root: reads settings, wires every dependency by hand (no DI framework),
 * and only then starts listening. loadConfig throws on any invalid setting, so a bad
 * setting means no server (ASSUMPTIONS #21).
 */
export function startServer(env: Env, { listen, logger = consoleLogger }: ServerDependencies): Config {
  const config = loadConfig(env);

  // Feature routers are mounted here as each slice is built.
  const apiRouter = Router();

  const app = createApp({ logger, apiRouter });
  listen(app, config.port);
  return config;
}
