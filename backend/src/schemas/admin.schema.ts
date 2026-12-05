import { z } from 'zod';

export const createAdminSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome.').max(80, 'O nome deve ter no máximo 80 caracteres.'),
  email: z.string().trim().toLowerCase().max(254, 'E-mail muito longo.').email('Informe um e-mail válido.'),
  password: z.string().min(12, 'A senha deve ter pelo menos 12 caracteres.').max(128, 'A senha deve ter no máximo 128 caracteres.')
    .regex(/[A-Za-z]/, 'A senha deve conter ao menos uma letra.')
    .regex(/[0-9]/, 'A senha deve conter ao menos um número.'),
});
