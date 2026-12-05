import { z } from 'zod';

export const loginSchema = z.object({
  email: z
    .string({ error: 'Informe o e-mail.' })
    .trim()
    .toLowerCase()
    .max(254, 'E-mail muito longo.')
    .email('Informe um e-mail válido.'),
  password: z
    .string({ error: 'Informe a senha.' })
    .min(1, 'Informe a senha.')
    .max(128, 'Senha muito longa.'),
});

export type LoginInput = z.infer<typeof loginSchema>;


export const firstAdminSchema = z.object({
  email: z.string({ error: 'Informe o e-mail.' }).trim().toLowerCase().max(254, 'E-mail muito longo.').email('Informe um e-mail válido.'),
  password: z.string({ error: 'Informe a senha.' }).min(12, 'A senha deve ter pelo menos 12 caracteres.').max(128, 'A senha deve ter no máximo 128 caracteres.').regex(/[A-Za-z]/, 'A senha deve conter ao menos uma letra.').regex(/[0-9]/, 'A senha deve conter ao menos um número.'),
});


export const passwordResetRequestSchema = z.object({
  email: z.string({ error: 'Informe o e-mail.' }).trim().toLowerCase().max(254).email('Informe um e-mail válido.'),
});

export const passwordResetTokenSchema = z.object({
  token: z.string().min(40).max(128),
});

const strongPassword = z.string()
  .min(12, 'A senha deve ter pelo menos 12 caracteres.')
  .max(128, 'A senha deve ter no máximo 128 caracteres.')
  .regex(/[A-Za-z]/, 'A senha deve conter ao menos uma letra.')
  .regex(/[0-9]/, 'A senha deve conter ao menos um número.');

export const passwordResetSchema = z.object({
  token: z.string().min(40).max(128),
  password: strongPassword,
});
