import type { RequestHandler } from 'express';
import { passwordResetRequestSchema, passwordResetSchema, passwordResetTokenSchema } from '../schemas/auth.schema';
import { passwordResetService } from '../services/passwordResetService';

export const requestPasswordReset: RequestHandler = async (req, res) => {
  const { email } = passwordResetRequestSchema.parse(req.body);
  await passwordResetService.request(email);
  res.status(202).json({ message: 'Se o e-mail estiver cadastrado, você receberá as instruções de recuperação.' });
};

export const validatePasswordReset: RequestHandler = async (req, res) => {
  const { token } = passwordResetTokenSchema.parse(req.body);
  res.json({ valid: await passwordResetService.validate(token) });
};

export const resetPassword: RequestHandler = async (req, res) => {
  const { token, password } = passwordResetSchema.parse(req.body);
  const changed = await passwordResetService.reset(token, password);
  if (!changed) {
    res.status(400).json({ error: { code: 'INVALID_RESET_TOKEN', message: 'Este link expirou ou já foi utilizado. Solicite uma nova recuperação.' } });
    return;
  }
  res.json({ message: 'Senha redefinida. Entre novamente com sua nova senha.' });
};
