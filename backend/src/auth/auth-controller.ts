import type { RequestHandler } from 'express';
import { parseRequest } from '../http/validation.js';
import { loginSchema, registerSchema } from './auth-schemas.js';
import type { AuthService } from './auth-service.js';

/** HTTP edge of auth: parse the request, call the service, shape the response (A#26). */
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  register: RequestHandler = async (req, res) => {
    const input = parseRequest(registerSchema, req.body);
    res.status(201).json(await this.auth.register(input));
  };

  login: RequestHandler = async (req, res) => {
    const input = parseRequest(loginSchema, req.body);
    res.status(200).json(await this.auth.login(input));
  };
}
