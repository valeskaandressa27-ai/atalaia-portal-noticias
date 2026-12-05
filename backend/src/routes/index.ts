import { Router } from 'express';
import { adminRoutes } from './adminRoutes';
import { AuthRateLimiters, createAuthRoutes } from './authRoutes';
import { publicRoutes } from './publicRoutes';

export function createApiRouter(limiters: AuthRateLimiters) {
  const router = Router();
  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  router.use(publicRoutes);
  router.use('/auth', createAuthRoutes(limiters));
  router.use('/admin', adminRoutes);
  return router;
}
