import { z } from 'zod';

export const signupRequestSchema = z.object({
  name: z.string().trim().min(2, 'Informe seu nome.').max(80),
  email: z.string().trim().toLowerCase().max(254).email('Informe um e-mail válido.'),
  password: z.string().min(12, 'A senha deve ter pelo menos 12 caracteres.').max(128)
    .regex(/[A-Za-z]/, 'A senha deve conter ao menos uma letra.')
    .regex(/[0-9]/, 'A senha deve conter ao menos um número.'),
});
