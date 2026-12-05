import { RequestHandler, Router } from 'express';
import * as auth from '../controllers/authController';
import * as passwordReset from '../controllers/passwordResetController';
import { requireAdmin } from '../middlewares/auth';
import { csrfProtection } from '../middlewares/csrf';
import { noStore } from '../middlewares/noStore';

export interface AuthRateLimiters {
  signupRequest: RequestHandler;
  setup: RequestHandler;
  login: RequestHandler;
  passwordForgot: RequestHandler;
  passwordValidate: RequestHandler;
  passwordReset: RequestHandler;
}

export function createAuthRoutes(limiters: AuthRateLimiters) {
  const router = Router();
  router.use(noStore);
  router.get('/setup-status', auth.setupStatus);
  router.post('/signup-request', csrfProtection, limiters.signupRequest, auth.requestSignup);
  router.post('/setup', csrfProtection, limiters.setup, auth.createFirstAdmin);
  router.post('/login', csrfProtection, limiters.login, auth.login);
  router.post('/password/forgot', csrfProtection, limiters.passwordForgot, passwordReset.requestPasswordReset);
  router.post('/password/validate', csrfProtection, limiters.passwordValidate, passwordReset.validatePasswordReset);
  router.post('/password/reset', csrfProtection, limiters.passwordReset, passwordReset.resetPassword);
  router.post('/logout', csrfProtection, auth.logout);
  router.get('/me', requireAdmin, auth.me);
  return router;
}
