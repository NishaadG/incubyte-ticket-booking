import { setupServer } from 'msw/node';

/** Shared mock API for component tests; each test adds the handlers it needs with server.use(). */
export const server = setupServer();
