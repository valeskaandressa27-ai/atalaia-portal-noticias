import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { asAdmin, asVisitor, createAdmin, createCategory, createNews, loginCookie, resetDb } from './helpers';

const app = createApp({ loginRateLimit: { windowMs: 60_000, max: 1000 } });
let admin: ReturnType<typeof asAdmin>;

beforeEach(async () => {
  await resetDb();
  await createAdmin();
  admin = asAdmin(app, await loginCookie(app));
});

describe('Categorias', () => {
  it('listagem pública é aberta e ordenada por nome', async () => {
    await createCategory('Esportes', 'esportes');
    await createCategory('Cultura', 'cultura');
    const res = await asVisitor(app).get('/api/categories');
    expect(res.status).toBe(200);
    expect(res.body.data.map((c: { name: string }) => c.name)).toEqual(['Cultura', 'Esportes']);
  });

  it('admin cria categoria gerando o slug automaticamente (sem acentos)', async () => {
    const res = await admin.post('/api/admin/categories').send({ name: 'Educação & Saúde' });
    expect(res.status).toBe(201);
    expect(res.body.data.slug).toBe('educacao-saude');
  });

  it('nome duplicado retorna 409', async () => {
    await createCategory('Política', 'politica');
    const res = await admin.post('/api/admin/categories').send({ name: 'Política' });
    expect(res.status).toBe(409);
  });

  it('nome inválido retorna 400', async () => {
    expect((await admin.post('/api/admin/categories').send({ name: 'a' })).status).toBe(400);
    expect((await admin.post('/api/admin/categories').send({ name: '!!!' })).status).toBe(400);
  });

  it('admin renomeia categoria; inexistente retorna 404', async () => {
    const category = await createCategory('Antigo', 'antigo');
    const res = await admin.put(`/api/admin/categories/${category.id}`).send({ name: 'Novo Nome' });
    expect(res.status).toBe(200);
    expect(res.body.data.slug).toBe('novo-nome');
    expect((await admin.put('/api/admin/categories/99999').send({ name: 'Qualquer' })).status).toBe(404);
  });

  it('não exclui categoria que ainda tem notícias (409) mas exclui categoria vazia', async () => {
    const used = await createCategory('Usada', 'usada');
    const empty = await createCategory('Vazia', 'vazia');
    await createNews(used.id);
    const blocked = await admin.delete(`/api/admin/categories/${used.id}`);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('CATEGORY_IN_USE');
    expect((await admin.delete(`/api/admin/categories/${empty.id}`)).status).toBe(204);
  });
});
