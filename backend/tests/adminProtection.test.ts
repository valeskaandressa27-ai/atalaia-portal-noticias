import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { asAdmin, asVisitor, createAdmin, createCategory, createNews, loginCookie, resetDb, validNewsBody } from './helpers';

const app = createApp({ loginRateLimit: { windowMs: 60_000, max: 1000 } });

const adminRoutes: [string, string][] = [
  ['get', '/api/admin/news'],
  ['get', '/api/admin/news/1'],
  ['post', '/api/admin/news'],
  ['put', '/api/admin/news/1'],
  ['delete', '/api/admin/news/1'],
  ['patch', '/api/admin/news/1/publish'],
  ['patch', '/api/admin/news/1/unpublish'],
  ['get', '/api/admin/categories'],
  ['post', '/api/admin/categories'],
  ['put', '/api/admin/categories/1'],
  ['delete', '/api/admin/categories/1'],
  ['post', '/api/admin/uploads'],
];

describe('Proteção das rotas administrativas', () => {
  beforeEach(async () => {
    await resetDb();
    await createAdmin();
  });

  it.each(adminRoutes)('visitante sem login recebe 401 em %s %s', async (method, url) => {
    const res = await (asVisitor(app) as Record<string, (u: string) => request.Test>)[method](url);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('visitante não consegue criar, editar, excluir nem publicar por requisição direta (e nada muda no banco)', async () => {
    const category = await createCategory();
    const news = await createNews(category.id, { title: 'Original' });
    const visitor = asVisitor(app);

    expect((await visitor.post('/api/admin/news').send(validNewsBody(category.id))).status).toBe(401);
    expect((await visitor.put(`/api/admin/news/${news.id}`).send(validNewsBody(category.id))).status).toBe(401);
    expect((await visitor.patch(`/api/admin/news/${news.id}/publish`)).status).toBe(401);
    expect((await visitor.delete(`/api/admin/news/${news.id}`)).status).toBe(401);

    const admin = asAdmin(app, await loginCookie(app));
    const check = await admin.get(`/api/admin/news/${news.id}`);
    expect(check.body.data.title).toBe('Original');
    expect(check.body.data.status).toBe('DRAFT');
  });

  it('rotas públicas não aceitam escrita: POST/PUT/DELETE em /api/news não existem (404)', async () => {
    const visitor = asVisitor(app);
    expect((await visitor.post('/api/news')).status).toBe(404);
    expect((await visitor.put('/api/news/1')).status).toBe(404);
    expect((await visitor.delete('/api/news/1')).status).toBe(404);
  });

  it('cookie de outro tipo/valor não autentica', async () => {
    const res = await request(app).get('/api/admin/news').set('Cookie', 'portal_session=; other=1');
    expect(res.status).toBe(401);
  });

  it('com sessão válida mas SEM o cabeçalho anti-CSRF, operações que alteram dados são recusadas (403)', async () => {
    const category = await createCategory();
    const cookie = await loginCookie(app);
    const res = await request(app).post('/api/admin/news').set('Cookie', cookie).send(validNewsBody(category.id));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CSRF_HEADER');
  });

  it('com sessão válida mas Origin de outro site, a operação é recusada (403)', async () => {
    const category = await createCategory();
    const cookie = await loginCookie(app);
    const res = await request(app)
      .post('/api/admin/news')
      .set({ Cookie: cookie, 'X-Requested-With': 'XMLHttpRequest', Origin: 'https://site-malicioso.example' })
      .send(validNewsBody(category.id));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CSRF_ORIGIN');
  });

  it('respostas administrativas não são cacheáveis (Cache-Control: no-store)', async () => {
    const res = await asAdmin(app, await loginCookie(app)).get('/api/admin/news');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
  });
});
