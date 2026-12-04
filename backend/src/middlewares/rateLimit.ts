import rateLimit from 'express-rate-limit';
import { AppError } from '../lib/errors';

export interface RateLimitOptions {
  windowMs: number;
  max: number;
}

/**
 * Limita tentativas de login por IP. Só conta tentativas que FALHAM (skipSuccessfulRequests).
 * Atenção: na Vercel (serverless) o contador fica na memória de cada instância da Function,
 * então é uma barreira "melhor esforço". Veja a seção de limitações no README.
 */
export function createLoginLimiter(options: RateLimitOptions) {
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    handler: (_req, _res, next) => {
      next(new AppError(429, 'TOO_MANY_ATTEMPTS', 'Muitas tentativas de login. Aguarde alguns minutos e tente novamente.'));
    },
  });
}
