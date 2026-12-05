import request from 'supertest';
import type { Express } from 'express';
import { hashPassword } from '../src/lib/password';
import { prisma } from '../src/lib/prisma';

export const ADMIN_EMAIL = 'admin@portal.test';
export const ADMIN_PASSWORD = 'SenhaForte123!';
export const IMAGE_URL = 'https://res.cloudinary.com/teste/image/upload/v1/portal-noticias/foto.jpg';

let databaseVerified = false;

export async function resetDb() {
  if (!databaseVerified) {
    // Última trava antes do primeiro TRUNCATE: confirma, no próprio banco conectado, que ele é um banco de teste.
    const [{ name }] = await prisma.$queryRaw<{ name: string }[]>`SELECT current_database()::text AS name`;
    if (!name.endsWith('_test')) throw new Error(`resetDb recusado: o banco conectado ("${name}") não termina com "_test".`);
    databaseVerified = true;
  }
  await prisma.$executeRawUnsafe('TRUNCATE TABLE "RateLimitBucket", "News", "Category", "Admin" RESTART IDENTITY CASCADE');
}

export async function createAdmin(email = ADMIN_EMAIL, password = ADMIN_PASSWORD) {
  return prisma.admin.create({ data: { email, passwordHash: await hashPassword(password) } });
}

export async function createCategory(name = 'Tecnologia', slug = 'tecnologia') {
  return prisma.category.create({ data: { name, slug } });
}

export async function createNews(
  categoryId: number,
  overrides: Partial<{ title: string; status: 'DRAFT' | 'PUBLISHED'; publishedAt: Date | null }> = {},
) {
  const status = overrides.status ?? 'DRAFT';
  // `publishedAt` informado (inclusive null explícito) é gravado EXATAMENTE como veio. Só quando a chave é omitida
  // (undefined) vale o padrão coerente: PUBLISHED → agora; DRAFT → null. Isso permite testar estados inválidos de propósito.
  const publishedAt = overrides.publishedAt === undefined ? (status === 'PUBLISHED' ? new Date() : null) : overrides.publishedAt;
  return prisma.news.create({
    data: {
      title: overrides.title ?? 'Notícia de teste',
      summary: 'Resumo da notícia de teste com tamanho suficiente.',
      content: 'Conteúdo completo da notícia de teste, com mais de vinte caracteres.',
      imageUrl: IMAGE_URL,
      categoryId,
      status,
      publishedAt,
    },
  });
}

export function validNewsBody(categoryId: number) {
  return {
    title: 'Título da notícia',
    summary: 'Um resumo com tamanho adequado para a listagem.',
    content: 'Conteúdo completo da notícia, com bem mais de vinte caracteres para passar na validação.',
    imageUrl: IMAGE_URL,
    categoryId,
  };
}

/** Faz login e devolve o valor do cookie de sessão ("portal_session=..."). */
export async function loginCookie(app: Express, email = ADMIN_EMAIL, password = ADMIN_PASSWORD) {
  const res = await request(app).post('/api/auth/login').set('X-Requested-With', 'XMLHttpRequest').send({ email, password });
  if (res.status !== 200) throw new Error(`Login de teste falhou: ${res.status}`);
  return (res.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
}

/** Cliente HTTP já autenticado (cookie + cabeçalho anti-CSRF), como o frontend faria. */
export function asAdmin(app: Express, cookie: string) {
  const headers = { Cookie: cookie, 'X-Requested-With': 'XMLHttpRequest' };
  return {
    get: (url: string) => request(app).get(url).set(headers),
    post: (url: string) => request(app).post(url).set(headers),
    put: (url: string) => request(app).put(url).set(headers),
    patch: (url: string) => request(app).patch(url).set(headers),
    delete: (url: string) => request(app).delete(url).set(headers),
  };
}

/** Visitante: sem cookie. Envia o cabeçalho anti-CSRF para provar que quem barra é a autenticação. */
export function asVisitor(app: Express) {
  const headers = { 'X-Requested-With': 'XMLHttpRequest' };
  return {
    get: (url: string) => request(app).get(url).set(headers),
    post: (url: string) => request(app).post(url).set(headers),
    put: (url: string) => request(app).put(url).set(headers),
    patch: (url: string) => request(app).patch(url).set(headers),
    delete: (url: string) => request(app).delete(url).set(headers),
  };
}
