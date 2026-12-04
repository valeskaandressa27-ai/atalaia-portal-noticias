import type { RequestHandler } from 'express';
import { COOKIE_NAME, cookieOptions, sessionCookieOptions } from '../lib/jwt';
import { loginSchema } from '../schemas/auth.schema';
import { authService } from '../services/authService';

export const login: RequestHandler = async (req, res) => {
  const { email, password } = loginSchema.parse(req.body);
  const { token, admin } = await authService.login(email, password);
  res.cookie(COOKIE_NAME, token, sessionCookieOptions); // JWT vai em cookie HttpOnly, nunca no corpo da resposta
  res.json({ admin });
};

export const logout: RequestHandler = async (req, res) => {
  await authService.logout(req.cookies?.[COOKIE_NAME]);
  res.clearCookie(COOKIE_NAME, cookieOptions);
  res.status(204).send();
};

export const me: RequestHandler = (req, res) => {
  res.json({ admin: req.admin });
};
