import jwt from 'jsonwebtoken';
import { config } from '../config';

export const COOKIE_NAME = 'portal_session';

export interface SessionPayload {
  sub: number; // id do administrador
  tv: number; // tokenVersion: se o valor no banco mudar (logout), o token deixa de valer
}

export function signSession(adminId: number, tokenVersion: number): string {
  return jwt.sign({ sub: String(adminId), tv: tokenVersion }, config.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: config.JWT_EXPIRES_IN_SECONDS,
  });
}

/** Lança erro se a assinatura for inválida, o token estiver expirado ou o algoritmo não for HS256. */
export function verifySession(token: string): SessionPayload {
  const decoded = jwt.verify(token, config.JWT_SECRET, { algorithms: ['HS256'] });
  if (typeof decoded === 'string') throw new Error('payload inválido');
  const sub = Number(decoded.sub);
  const tv = Number(decoded.tv);
  if (!Number.isInteger(sub) || !Number.isInteger(tv)) throw new Error('payload inválido');
  return { sub, tv };
}

export const cookieOptions = {
  httpOnly: true, // JavaScript do navegador não consegue ler o cookie (protege contra roubo via XSS)
  secure: config.isProduction, // só trafega por HTTPS em produção
  sameSite: 'strict' as const, // o navegador não envia o cookie em requisições vindas de outros sites (CSRF)
  path: '/',
};

export const sessionCookieOptions = {
  ...cookieOptions,
  maxAge: config.JWT_EXPIRES_IN_SECONDS * 1000,
};
