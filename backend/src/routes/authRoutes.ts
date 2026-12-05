import { RequestHandler, Router } from 'express';
import * as auth from '../controllers/authController';
import * as passwordReset from '../controllers/passwordResetController';
import { requireAdmin } from '../middlewares/auth';
import { csrfProtection } from '../middlewares/csrf';
import { noStore } from '../middlewares/noStore';

export function createAuthRoutes(loginLimiter: RequestHandler) {
  const router = Router();
  router.use(noStore);
  router.get('/setup-status', auth.setupStatus);
  router.post('/signup-request', csrfProtection, loginLimiter, auth.requestSignup);
  router.post('/setup', csrfProtection, loginLimiter, auth.createFirstAdmin);
  router.post('/login', csrfProtection, loginLimiter, auth.login);
  router.post('/password/forgot', csrfProtection, loginLimiter, passwordReset.requestPasswordReset);
  router.post('/password/validate', csrfProtection, loginLimiter, passwordReset.validatePasswordReset);
  router.post('/password/reset', csrfProtection, loginLimiter, passwordReset.resetPassword);
  router.post('/logout', csrfProtection, auth.logout);
  router.get('/me', requireAdmin, auth.me);
  return router;
}
