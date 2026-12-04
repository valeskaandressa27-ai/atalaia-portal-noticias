import type { NextFunction, Request, Response } from 'express';
import { config } from '../config';
import { AppError } from '../lib/errors';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Proteção CSRF em camadas (o cookie já é SameSite=Strict):
 * 1. Se houver cabeçalho Origin, ele precisa ser o próprio site ou uma origem permitida.
 * 2. Requisições que alteram dados precisam do cabeçalho X-Requested-With. Um site malicioso
 *    não consegue enviá-lo sem passar por CORS (que só libera as origens permitidas).
 */
export function csrfProtection(req: Request, _res: Response, next: NextFunction) {
  if (SAFE_METHODS.has(req.method)) return next();

  const origin = req.get('origin');
  if (origin) {
    const sameOrigin = origin === `${req.protocol}://${req.get('host')}`;
    if (!sameOrigin && !config.corsOrigins.includes(origin)) {
      throw new AppError(403, 'CSRF_ORIGIN', 'Origem da requisição não permitida.');
    }
  }

  if (req.get('x-requested-with') !== 'XMLHttpRequest') {
    throw new AppError(403, 'CSRF_HEADER', 'Requisição rejeitada pela proteção contra CSRF.');
  }
  next();
}
