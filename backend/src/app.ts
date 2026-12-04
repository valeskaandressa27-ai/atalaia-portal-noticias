import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { config } from './config';
import { errorHandler, notFoundHandler } from './middlewares/error';
import { createLoginLimiter, RateLimitOptions } from './middlewares/rateLimit';
import { createApiRouter } from './routes';

export interface AppOptions {
  loginRateLimit?: RateLimitOptions;
}

/**
 * Monta o app Express. Ele NÃO chama listen():
 * - local: src/server.ts faz o listen;
 * - Vercel: api/index.ts exporta este app como Serverless Function.
 */
export function createApp(options: AppOptions = {}) {
  const app = express();

  // Atrás do proxy da Vercel: usa X-Forwarded-For para descobrir o IP real (rate limit) e o protocolo.
  app.set('trust proxy', 1);

  app.use(helmet()); // cabeçalhos de segurança (CSP, nosniff, HSTS, frameguard...) e remove X-Powered-By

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

  const loginLimiter = createLoginLimiter(options.loginRateLimit ?? { windowMs: 15 * 60 * 1000, max: 10 });
  app.use('/api', createApiRouter(loginLimiter));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
