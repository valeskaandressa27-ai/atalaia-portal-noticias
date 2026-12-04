import { RequestHandler, Router } from 'express';
import * as auth from '../controllers/authController';
import { requireAdmin } from '../middlewares/auth';
import { csrfProtection } from '../middlewares/csrf';
import { noStore } from '../middlewares/noStore';

export function createAuthRoutes(loginLimiter: RequestHandler) {
  const router = Router();
  router.use(noStore);
  router.get('/setup-status', auth.setupStatus);
  router.post('/setup', csrfProtection, loginLimiter, auth.createFirstAdmin);
  router.post('/login', csrfProtection, loginLimiter, auth.login);
  router.post('/logout', csrfProtection, auth.logout);
  router.get('/me', requireAdmin, auth.me);
  return router;
}
