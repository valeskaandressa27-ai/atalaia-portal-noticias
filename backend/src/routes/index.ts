import { RequestHandler, Router } from 'express';
import { adminRoutes } from './adminRoutes';
import { createAuthRoutes } from './authRoutes';
import { publicRoutes } from './publicRoutes';

export function createApiRouter(loginLimiter: RequestHandler) {
  const router = Router();
  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  router.use(publicRoutes);
  router.use('/auth', createAuthRoutes(loginLimiter));
  router.use('/admin', adminRoutes);
  return router;
}
