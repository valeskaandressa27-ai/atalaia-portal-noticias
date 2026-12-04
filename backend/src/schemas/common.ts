import { z } from 'zod';
import { sanitizeText } from '../lib/text';

export const idParamSchema = z.object({
  id: z.coerce.number({ error: 'Identificador inválido.' }).int('Identificador inválido.').positive('Identificador inválido.'),
});

/**
 * Campo de texto: limita o tamanho, remove HTML (sanitização) e só então confere o tamanho mínimo.
 * Campos desconhecidos enviados no corpo são descartados pelo Zod (evita "mass assignment").
 */
export function cleanText(label: string, min: number, max: number) {
  return z
    .string({ error: `${label} é obrigatório.` })
    .max(max, `${label} deve ter no máximo ${max} caracteres.`)
    .transform(sanitizeText)
    .pipe(z.string().min(min, `${label} deve ter pelo menos ${min} caracteres.`));
}
