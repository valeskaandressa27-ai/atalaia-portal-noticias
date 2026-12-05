import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../lib/errors';
import { COOKIE_NAME, verifySession } from '../lib/jwt';
import { adminRepository } from '../repositories/adminRepository';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      admin?: { id: number; name: string; email: string };
    }
  }
}

/**
 * Autenticação + autorização, verificadas SEMPRE no servidor, a cada requisição administrativa:
 * 1. existe o cookie HttpOnly com o JWT?
 * 2. a assinatura é válida e o token não expirou?
 * 3. o administrador ainda existe no banco E o tokenVersion bate (logout invalida o token)?
 * Só então a requisição segue adiante.
 */
export async function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  const token: string | undefined = req.cookies?.[COOKIE_NAME];
  if (!token) throw new AppError(401, 'UNAUTHENTICATED', 'Autenticação necessária.');

  let payload;
  try {
    payload = verifySession(token);
  } catch {
    throw new AppError(401, 'INVALID_TOKEN', 'Sessão inválida ou expirada. Faça login novamente.');
  }

  const admin = await adminRepository.findById(payload.sub);
  if (!admin || admin.tokenVersion !== payload.tv) {
    throw new AppError(401, 'INVALID_TOKEN', 'Sessão inválida ou expirada. Faça login novamente.');
  }

  req.admin = { id: admin.id, name: admin.name, email: admin.email };
  next();
}
