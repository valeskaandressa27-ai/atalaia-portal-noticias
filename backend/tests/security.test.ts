import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';

const app = createApp({ loginRateLimit: { windowMs: 60_000, max: 1000 } });

describe('Cabeçalhos e comportamento de segurança', () => {
  it('envia cabeçalhos do Helmet e não revela o framework (X-Powered-By)', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toBeTruthy();
    expect(res.headers['x-frame-options']).toBeTruthy();
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('CORS: libera apenas origens permitidas', async () => {
    const allowed = await request(app).get('/api/health').set('Origin', 'http://localhost:5173');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');

    const denied = await request(app).get('/api/health').set('Origin', 'https://site-malicioso.example');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('rota inexistente retorna 404 em JSON padronizado', async () => {
    const res = await request(app).get('/api/nao-existe');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('ROUTE_NOT_FOUND');
  });

  it('JSON malformado retorna 400 sem detalhes internos', async () => {
    const res = await request(app).post('/api/auth/login').set('X-Requested-With', 'XMLHttpRequest').set('Content-Type', 'application/json').send('{"email": ');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });

  it('corpo acima do limite retorna 413', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ email: 'a@b.com', password: 'x'.repeat(200_000) });
    expect(res.status).toBe(413);
  });

  it('erro inesperado vira 500 genérico: sem stack trace, SQL ou segredos na resposta', async () => {
    const spy = vi.spyOn(prisma, '$transaction').mockRejectedValueOnce(new Error('password=SEGREDO SELECT * FROM "Admin" at /app/src/x.ts:10'));
    const res = await request(app).get('/api/news');
    spy.mockRestore();
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
    const body = JSON.stringify(res.body);
    expect(body).not.toMatch(/SEGREDO|SELECT|\/app\/|stack/i);
  });
});
