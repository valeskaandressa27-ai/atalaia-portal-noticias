import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { asAdmin, asVisitor, createAdmin, createCategory, createNews, loginCookie, resetDb, validNewsBody } from './helpers';

const app = createApp({ loginRateLimit: { windowMs: 60_000, max: 1000 } });
let admin: ReturnType<typeof asAdmin>;
let categoryId: number;

beforeEach(async () => {
  await resetDb();
  await createAdmin();
  categoryId = (await createCategory()).id;
  admin = asAdmin(app, await loginCookie(app));
});

describe('Cadastro de notícia', () => {
  it('cria notícia válida: 201, sempre como RASCUNHO e sem data de publicação', async () => {
    const res = await admin.post('/api/admin/news').send(validNewsBody(categoryId));
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ title: 'Título da notícia', status: 'DRAFT', publishedAt: null, categoryId });
    expect(res.body.data.createdAt).toBeTruthy();
    expect(res.body.data.updatedAt).toBeTruthy();
    expect(await prisma.news.count()).toBe(1);
  });

  it('ignora campos que o cliente não deveria controlar (status, publishedAt, id)', async () => {
    const res = await admin
      .post('/api/admin/news')
      .send({ ...validNewsBody(categoryId), status: 'PUBLISHED', publishedAt: '2020-01-01T00:00:00Z', id: 999 });
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('DRAFT');
    expect(res.body.data.publishedAt).toBeNull();
    expect(res.body.data.id).not.toBe(999);
  });

  it.each([
    ['título ausente', { title: undefined }, 'title'],
    ['título curto demais', { title: 'ab' }, 'title'],
    ['resumo curto demais', { summary: 'curto' }, 'summary'],
    ['conteúdo curto demais', { content: 'pouco' }, 'content'],
    ['conteúdo gigante', { content: 'x'.repeat(20001) }, 'content'],
    ['imagem de domínio externo', { imageUrl: 'https://evil.example/x.jpg' }, 'imageUrl'],
    ['imagem http (sem TLS)', { imageUrl: 'http://res.cloudinary.com/x/y.jpg' }, 'imageUrl'],
    ['imagem javascript:', { imageUrl: 'javascript:alert(1)' }, 'imageUrl'],
    ['categoria com tipo errado', { categoryId: 'abc' }, 'categoryId'],
    ['categoria negativa', { categoryId: -1 }, 'categoryId'],
  ])('validação: %s retorna 400 apontando o campo', async (_name, override, field) => {
    const res = await admin.post('/api/admin/news').send({ ...validNewsBody(categoryId), ...override });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d: { field: string }) => d.field)).toContain(field);
    expect(await prisma.news.count()).toBe(0);
  });

  it('categoria inexistente retorna 400 INVALID_CATEGORY', async () => {
    const res = await admin.post('/api/admin/news').send(validNewsBody(99999));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_CATEGORY');
  });

  it('remove HTML/scripts do texto antes de salvar (proteção contra XSS armazenado)', async () => {
    const res = await admin.post('/api/admin/news').send({
      ...validNewsBody(categoryId),
      title: '<script>alert(1)</script>Título <b>seguro</b>',
      content: 'Parágrafo com <img src=x onerror=alert(1)> imagem e <a href="javascript:alert(1)">link</a> perigosos.',
    });
    expect(res.status).toBe(201);
    expect(res.body.data.title).toBe('Título seguro');
    expect(res.body.data.content).not.toMatch(/<|onerror|javascript:/i);
  });

  it('texto com SQL é salvo literalmente (consultas parametrizadas) e o banco continua intacto', async () => {
    const evil = `Robert'); DROP TABLE "News";--`;
    const res = await admin.post('/api/admin/news').send({ ...validNewsBody(categoryId), title: evil });
    expect(res.status).toBe(201);
    expect(res.body.data.title).toBe(evil);
    expect(await prisma.news.count()).toBe(1);
  });
});

describe('Edição de notícia', () => {
  it('edita os dados e atualiza updatedAt', async () => {
    const created = await admin.post('/api/admin/news').send(validNewsBody(categoryId));
    await new Promise((resolve) => setTimeout(resolve, 25));
    const res = await admin
      .put(`/api/admin/news/${created.body.data.id}`)
      .send({ ...validNewsBody(categoryId), title: 'Título editado' });
    expect(res.status).toBe(200);
    expect(res.body.data.title).toBe('Título editado');
    expect(new Date(res.body.data.updatedAt).getTime()).toBeGreaterThan(new Date(created.body.data.updatedAt).getTime());
  });

  it('editar notícia inexistente retorna 404', async () => {
    const res = await admin.put('/api/admin/news/99999').send(validNewsBody(categoryId));
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NEWS_NOT_FOUND');
  });

  it('editar com dados inválidos retorna 400 e não altera o registro', async () => {
    const news = await createNews(categoryId, { title: 'Intacta' });
    const res = await admin.put(`/api/admin/news/${news.id}`).send({ ...validNewsBody(categoryId), title: '' });
    expect(res.status).toBe(400);
    expect((await prisma.news.findUniqueOrThrow({ where: { id: news.id } })).title).toBe('Intacta');
  });

  it('identificador inválido na URL retorna 400 (e não chega ao banco)', async () => {
    expect((await admin.get('/api/admin/news/abc')).status).toBe(400);
    expect((await admin.get('/api/admin/news/1;DROP TABLE "News"')).status).toBe(400);
  });
});

describe('Exclusão de notícia', () => {
  it('exclui e a notícia deixa de existir', async () => {
    const news = await createNews(categoryId);
    const res = await admin.delete(`/api/admin/news/${news.id}`);
    expect(res.status).toBe(204);
    expect(await prisma.news.count()).toBe(0);
    expect((await admin.get(`/api/admin/news/${news.id}`)).status).toBe(404);
  });

  it('excluir notícia inexistente retorna 404', async () => {
    expect((await admin.delete('/api/admin/news/99999')).status).toBe(404);
  });
});

describe('Publicação e despublicação', () => {
  it('publicar define status PUBLISHED e publishedAt; a notícia aparece no portal público', async () => {
    const news = await createNews(categoryId);
    expect((await asVisitor(app).get(`/api/news/${news.id}`)).status).toBe(404);

    const res = await admin.patch(`/api/admin/news/${news.id}/publish`);
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('PUBLISHED');
    expect(res.body.data.publishedAt).toBeTruthy();

    const publicRes = await asVisitor(app).get(`/api/news/${news.id}`);
    expect(publicRes.status).toBe(200);
  });

  it('publicar duas vezes é idempotente e mantém a data original', async () => {
    const news = await createNews(categoryId);
    const first = await admin.patch(`/api/admin/news/${news.id}/publish`);
    const second = await admin.patch(`/api/admin/news/${news.id}/publish`);
    expect(second.body.data.publishedAt).toBe(first.body.data.publishedAt);
  });

  it('despublicar volta para RASCUNHO, limpa publishedAt e some do portal público', async () => {
    const news = await createNews(categoryId, { status: 'PUBLISHED' });
    const res = await admin.patch(`/api/admin/news/${news.id}/unpublish`);
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('DRAFT');
    expect(res.body.data.publishedAt).toBeNull();
    expect((await asVisitor(app).get(`/api/news/${news.id}`)).status).toBe(404);
  });

  it('publicar/despublicar notícia inexistente retorna 404', async () => {
    expect((await admin.patch('/api/admin/news/99999/publish')).status).toBe(404);
    expect((await admin.patch('/api/admin/news/99999/unpublish')).status).toBe(404);
  });
});

describe('Listagem pública', () => {
  it('lista SOMENTE notícias publicadas, sem expor rascunhos nem o conteúdo completo', async () => {
    await createNews(categoryId, { title: 'Rascunho secreto', status: 'DRAFT' });
    await createNews(categoryId, { title: 'Publicada', status: 'PUBLISHED' });

    const res = await asVisitor(app).get('/api/news');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].title).toBe('Publicada');
    expect(JSON.stringify(res.body)).not.toContain('Rascunho secreto');
    expect(res.body.data[0]).not.toHaveProperty('content');
    expect(res.body.data[0]).not.toHaveProperty('status');
    expect(res.body.data[0].category).toMatchObject({ slug: 'tecnologia' });
  });

  it('pagina os resultados (mais recentes primeiro) e informa os totais', async () => {
    for (let i = 1; i <= 5; i++) {
      await createNews(categoryId, { title: `Notícia ${i}`, status: 'PUBLISHED', publishedAt: new Date(2026, 0, i) });
    }
    await createNews(categoryId, { status: 'DRAFT' });

    const page1 = await asVisitor(app).get('/api/news?page=1&pageSize=2');
    expect(page1.body.meta).toEqual({ page: 1, pageSize: 2, total: 5, totalPages: 3 });
    expect(page1.body.data.map((n: { title: string }) => n.title)).toEqual(['Notícia 5', 'Notícia 4']);

    const page3 = await asVisitor(app).get('/api/news?page=3&pageSize=2');
    expect(page3.body.data.map((n: { title: string }) => n.title)).toEqual(['Notícia 1']);
  });

  it('filtra por categoria (slug)', async () => {
    const economia = await createCategory('Economia', 'economia');
    await createNews(categoryId, { title: 'De tecnologia', status: 'PUBLISHED' });
    await createNews(economia.id, { title: 'De economia', status: 'PUBLISHED' });
    const res = await asVisitor(app).get('/api/news?category=economia');
    expect(res.body.data.map((n: { title: string }) => n.title)).toEqual(['De economia']);
  });

  it('parâmetros de consulta inválidos retornam 400 (inclusive tentativa de SQL Injection)', async () => {
    expect((await asVisitor(app).get('/api/news?page=0')).status).toBe(400);
    expect((await asVisitor(app).get('/api/news?pageSize=1000')).status).toBe(400);
    expect((await asVisitor(app).get("/api/news?category=' OR '1'='1")).status).toBe(400);
  });

  it('detalhe público traz o conteúdo completo; rascunho e inexistente retornam 404', async () => {
    const published = await createNews(categoryId, { status: 'PUBLISHED' });
    const draft = await createNews(categoryId, { status: 'DRAFT' });
    const ok = await asVisitor(app).get(`/api/news/${published.id}`);
    expect(ok.status).toBe(200);
    expect(ok.body.data.content).toContain('Conteúdo completo');
    expect((await asVisitor(app).get(`/api/news/${draft.id}`)).status).toBe(404);
    expect((await asVisitor(app).get('/api/news/99999')).status).toBe(404);
  });
});

describe('Listagem administrativa', () => {
  it('mostra rascunhos e publicadas, com filtro por status', async () => {
    await createNews(categoryId, { status: 'DRAFT' });
    await createNews(categoryId, { status: 'PUBLISHED' });
    expect((await admin.get('/api/admin/news')).body.data).toHaveLength(2);
    const onlyDrafts = await admin.get('/api/admin/news?status=DRAFT');
    expect(onlyDrafts.body.data).toHaveLength(1);
    expect(onlyDrafts.body.data[0].status).toBe('DRAFT');
  });
});
