import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { config } from './config';
import { errorHandler, notFoundHandler } from './middlewares/error';
import { createRateLimiter, RateLimitOptions } from './middlewares/rateLimit';
import { createApiRouter } from './routes';

export interface AppOptions {
  /** Override usado em testes de integração; aplica-se apenas ao login. */
  loginRateLimit?: RateLimitOptions;
}

/**
 * Monta o app Express. Ele NÃO chama listen():
 * - local: src/server.ts faz o listen;
 * - Vercel: api/index.ts exporta este app como Serverless Function.
 */
export function createApp(options: AppOptions = {}) {
  const app = express();

  // Atrás do proxy da Vercel: usa X-Forwarded-For para descobrir o IP real.
  app.set('trust proxy', 1);

  app.use(helmet());

  // CORS restrito: só as origens listadas em CORS_ORIGINS recebem permissão.
  app.use(
    cors({
      origin: (origin, callback) => callback(null, !origin || config.corsOrigins.includes(origin)),
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      allowedHeaders: ['Content-Type', 'X-Requested-With'],
    }),
  );

  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  // Limites independentes por operação e persistidos no PostgreSQL compartilhado.
  const limiters = {
    signupRequest: createRateLimiter({ scope: 'auth:signup-request', windowMs: 60 * 60 * 1000, max: 5 }),
    setup: createRateLimiter({ scope: 'auth:setup', windowMs: 60 * 60 * 1000, max: 5 }),
    login: createRateLimiter({ scope: 'auth:login', ...(options.loginRateLimit ?? { windowMs: 15 * 60 * 1000, max: 10 }) }),
    passwordForgot: createRateLimiter({ scope: 'auth:password-forgot', windowMs: 60 * 60 * 1000, max: 3 }),
    passwordValidate: createRateLimiter({ scope: 'auth:password-validate', windowMs: 15 * 60 * 1000, max: 15 }),
    passwordReset: createRateLimiter({ scope: 'auth:password-reset', windowMs: 60 * 60 * 1000, max: 5 }),
  };

  app.use('/api', createApiRouter(limiters));
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
