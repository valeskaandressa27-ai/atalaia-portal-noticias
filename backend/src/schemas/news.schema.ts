import { z } from 'zod';
import { cleanText } from './common';

/** Só aceitamos imagens hospedadas no Cloudinary (https). Bloqueia "javascript:", http e domínios arbitrários. */
export function isCloudinaryUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'res.cloudinary.com';
  } catch {
    return false;
  }
}

export const newsBodySchema = z.object({
  title: cleanText('Título', 3, 150),
  summary: cleanText('Resumo', 10, 300),
  content: cleanText('Conteúdo', 20, 20000),
  imageUrl: z
    .string({ error: 'Imagem é obrigatória.' })
    .trim()
    .max(500, 'URL da imagem muito longa.')
    .refine(isCloudinaryUrl, 'A imagem deve ser enviada pelo painel (URL do Cloudinary).'),
  categoryId: z
    .number({ error: 'Selecione uma categoria.' })
    .int('Selecione uma categoria.')
    .positive('Selecione uma categoria.'),
});

export const publicNewsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(9),
  category: z
    .string()
    .regex(/^[a-z0-9-]+$/, 'Categoria inválida.')
    .max(60)
    .optional(),
});

export const adminNewsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
  status: z.enum(['DRAFT', 'PUBLISHED']).optional(),
});

export type NewsBody = z.infer<typeof newsBodySchema>;
