import type { RequestHandler, Response } from 'express';
import { ForbiddenError, UnauthenticatedError } from '../domain/errors.js';
import type { AuthService, CurrentUser } from './auth-service.js';

declare module 'express-serve-static-core' {
  interface Locals {
    /** Set by requireLogin. */
    currentUser?: CurrentUser;
  }
}

export interface AuthGuards {
  /** 401 unless the request carries a valid Bearer token for an existing user. */
  requireLogin: RequestHandler;
  /** 403 unless the logged-in user is an admin. Use after requireLogin. */
  requireAdmin: RequestHandler;
}

const BEARER = /^Bearer (\S+)$/;

export function createAuthGuards(auth: AuthService): AuthGuards {
  return {
    requireLogin: async (req, res, next) => {
      const token = BEARER.exec(req.get('Authorization') ?? '')?.[1];
      if (token === undefined) {
        throw new UnauthenticatedError({
          code: 'UNAUTHENTICATED',
          title: 'Login required',
          detail: 'Send a valid login token as "Authorization: Bearer <token>".',
        });
      }
      res.locals.currentUser = await auth.authenticate(token);
      next();
    },

    requireAdmin: (_req, res, next) => {
      if (currentUser(res).role !== 'admin') {
        throw new ForbiddenError({
          code: 'FORBIDDEN',
          title: 'Forbidden',
          detail: 'This action is only available to admins.',
        });
      }
      next();
    },
  };
}

/** The logged-in user. Only valid on routes behind requireLogin. */
export function currentUser(res: Response): CurrentUser {
  const user = res.locals.currentUser;
  if (!user) throw new Error('currentUser() used on a route without requireLogin.');
  return user;
}
