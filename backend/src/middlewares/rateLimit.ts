import { createHmac } from 'node:crypto';
import type { RequestHandler } from 'express';
import { AppError } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { config } from '../config';

export interface RateLimitOptions {
  windowMs: number;
  max: number;
}

export interface PersistentRateLimitOptions extends RateLimitOptions {
  /** Escopo fixo por operação, nunca derivado de entrada do usuário. */
  scope: string;
}

/**
 * Rate limit compartilhado entre todas as instâncias serverless.
 * Os contadores ficam no PostgreSQL, não na memória da Function.
 * O IP é transformado em HMAC antes de ser persistido.
 * Falha fechada: se o banco não puder validar o limite, a operação é recusada.
 */
export function createRateLimiter(options: PersistentRateLimitOptions): RequestHandler {
  const windowSeconds = Math.max(1, Math.ceil(options.windowMs / 1000));

  return async (req, _res, next) => {
    try {
      const ip = req.ip || req.socket.remoteAddress || 'unknown';
      const key = createHmac('sha256', config.JWT_SECRET).update(ip).digest('hex');

      const rows = await prisma.$queryRaw<Array<{ count: number; resetAt: Date }>>`
        INSERT INTO "RateLimitBucket" ("scope", "key", "windowStart", "count", "expiresAt")
        VALUES (
          ${options.scope},
          ${key},
          to_timestamp(floor(extract(epoch from now()) / ${windowSeconds}) * ${windowSeconds}),
          1,
          to_timestamp(floor(extract(epoch from now()) / ${windowSeconds}) * ${windowSeconds}) + (${windowSeconds} * interval '1 second')
        )
        ON CONFLICT ("scope", "key", "windowStart")
        DO UPDATE SET "count" = "RateLimitBucket"."count" + 1
        RETURNING "count", "expiresAt" AS "resetAt"
      `;

      const bucket = rows[0];
      if (!bucket) throw new Error('Rate limit bucket was not returned');

      const remaining = Math.max(0, options.max - bucket.count);
      _res.setHeader('RateLimit-Limit', String(options.max));
      _res.setHeader('RateLimit-Remaining', String(remaining));
      _res.setHeader('RateLimit-Reset', String(Math.ceil(bucket.resetAt.getTime() / 1000)));

      // Limpeza oportunista, sem bloquear a requisição se a manutenção falhar.
      if (bucket.count % 128 === 0) {
        void prisma.$executeRaw`DELETE FROM "RateLimitBucket" WHERE "expiresAt" < now()`.catch(() => undefined);
      }

      if (bucket.count > options.max) {
        const retryAfter = Math.max(1, Math.ceil((bucket.resetAt.getTime() - Date.now()) / 1000));
        _res.setHeader('Retry-After', String(retryAfter));
        return next(new AppError(429, 'TOO_MANY_ATTEMPTS', 'Muitas tentativas. Aguarde alguns minutos e tente novamente.'));
      }

      return next();
    } catch {
      // Não permite que falha no mecanismo de proteção libere a operação sem limite.
      return next(new AppError(503, 'RATE_LIMIT_UNAVAILABLE', 'Não foi possível validar a proteção de acesso. Tente novamente em instantes.'));
    }
  };
}

/** Compatibilidade com os testes e chamadas existentes do limitador de login. */
export function createLoginLimiter(options: RateLimitOptions) {
  return createRateLimiter({ ...options, scope: 'auth:login' });
}
