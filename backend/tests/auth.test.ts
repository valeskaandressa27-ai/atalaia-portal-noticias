import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { adminRepository } from '../src/repositories/adminRepository';
import { ADMIN_EMAIL, ADMIN_PASSWORD, asAdmin, createAdmin, loginCookie, resetDb } from './helpers';

const app = createApp({ loginRateLimit: { windowMs: 60_000, max: 1000 } });
const login = (body: object) => request(app).post('/api/auth/login').set('X-Requested-With', 'XMLHttpRequest').send(body);

describe('Autenticação', () => {
  beforeEach(async () => {
    await resetDb();
    await createAdmin();
  });

  it('login com credenciais válidas retorna 200 e define cookie de sessão HttpOnly/SameSite=Strict', async () => {
    const res = await login({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.admin.email).toBe(ADMIN_EMAIL);

    const cookie = (res.headers['set-cookie'] as unknown as string[])[0];
    expect(cookie).toContain('portal_session=');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
  });

  it('a resposta do login não expõe senha, hash nem token', async () => {
    const res = await login({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
    const body = JSON.stringify(res.body);
    expect(body).not.toMatch(/password|hash|token|\$2[aby]\$/i);
  });

  it('login com senha incorreta retorna 401 com mensagem genérica', async () => {
    const res = await login({ email: ADMIN_EMAIL, password: 'senha-errada' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('login com e-mail inexistente retorna a MESMA resposta (não revela quais e-mails existem)', async () => {
    const wrongPassword = await login({ email: ADMIN_EMAIL, password: 'senha-errada' });
    const unknownEmail = await login({ email: 'ninguem@portal.test', password: 'qualquer-senha' });
    expect(unknownEmail.status).toBe(401);
    expect(unknownEmail.body).toEqual(wrongPassword.body);
  });

  it('login com campos ausentes ou inválidos retorna 400 com detalhes por campo', async () => {
    const res = await login({ email: 'nao-e-email' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    const fields = res.body.error.details.map((d: { field: string }) => d.field);
    expect(fields).toEqual(expect.arrayContaining(['email', 'password']));
  });

  it('tentativa de SQL Injection no login é rejeitada pela validação', async () => {
    const res = await login({ email: "' OR 1=1 --", password: "' OR '1'='1" });
    expect(res.status).toBe(400);
  });

  it('login sem o cabeçalho anti-CSRF é recusado (403)', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CSRF_HEADER');
  });

  it('bloqueia com 429 depois de muitas tentativas falhas (rate limit)', async () => {
    const limitedApp = createApp({ loginRateLimit: { windowMs: 60_000, max: 3 } });
    const attempt = () =>
      request(limitedApp).post('/api/auth/login').set('X-Requested-With', 'XMLHttpRequest').send({ email: ADMIN_EMAIL, password: 'errada' });
    for (let i = 0; i < 3; i++) expect((await attempt()).status).toBe(401);
    const blocked = await attempt();
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('TOO_MANY_ATTEMPTS');
  });

  it('GET /api/auth/me exige sessão: 401 sem cookie e 200 com cookie válido', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    const cookie = await loginCookie(app);
    const res = await asAdmin(app, cookie).get('/api/auth/me');
    expect(res.status).toBe(200);
    expect(res.body.admin.email).toBe(ADMIN_EMAIL);
  });

  it('rejeita token adulterado', async () => {
    const res = await request(app).get('/api/auth/me').set('Cookie', 'portal_session=abc.def.ghi');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_TOKEN');
  });

  it('rejeita token expirado', async () => {
    const admin = await prisma.admin.findUniqueOrThrow({ where: { email: ADMIN_EMAIL } });
    const expired = jwt.sign({ sub: String(admin.id), tv: admin.tokenVersion, exp: Math.floor(Date.now() / 1000) - 60 }, process.env.JWT_SECRET!);
    const res = await request(app).get('/api/auth/me').set('Cookie', `portal_session=${expired}`);
    expect(res.status).toBe(401);
  });

  it('rejeita token assinado com outro segredo', async () => {
    const admin = await prisma.admin.findUniqueOrThrow({ where: { email: ADMIN_EMAIL } });
    const forged = jwt.sign({ sub: String(admin.id), tv: admin.tokenVersion }, 'outro-segredo-qualquer-com-mais-de-32-caracteres');
    const res = await request(app).get('/api/auth/me').set('Cookie', `portal_session=${forged}`);
    expect(res.status).toBe(401);
  });

  it('rejeita token sem assinatura (alg "none")', async () => {
    const admin = await prisma.admin.findUniqueOrThrow({ where: { email: ADMIN_EMAIL } });
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const unsigned = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: String(admin.id), tv: admin.tokenVersion })}.`;
    const res = await request(app).get('/api/auth/me').set('Cookie', `portal_session=${unsigned}`);
    expect(res.status).toBe(401);
  });

  it('logout encerra a sessão no servidor: o token antigo para de funcionar', async () => {
    const cookie = await loginCookie(app);
    const client = asAdmin(app, cookie);
    expect((await client.get('/api/auth/me')).status).toBe(200);

    const logout = await client.post('/api/auth/logout');
    expect(logout.status).toBe(204);
    expect((logout.headers['set-cookie'] as unknown as string[])[0]).toMatch(/portal_session=;/);

    // mesmo reaproveitando o cookie antigo, o servidor recusa (tokenVersion mudou)
    expect((await client.get('/api/auth/me')).status).toBe(401);
  });

  it('administrador removido do banco perde acesso mesmo com token ainda válido', async () => {
    const cookie = await loginCookie(app);
    await prisma.admin.deleteMany();
    expect((await asAdmin(app, cookie).get('/api/auth/me')).status).toBe(401);
  });
});

describe('Logout: falhas e invalidação de sessões', () => {
  const logout = (cookie?: string) => {
    const req = request(app).post('/api/auth/logout').set('X-Requested-With', 'XMLHttpRequest');
    return cookie ? req.set('Cookie', cookie) : req;
  };
  const clearsCookie = (res: request.Response) => ((res.headers['set-cookie'] as unknown as string[] | undefined) ?? []).some((c) => /portal_session=;/.test(c));
  // Espiona a camada de repositório (objeto simples). Espionar os delegates do Prisma (prisma.admin) não é confiável: são proxies.
  let invalidate: MockInstance<typeof adminRepository.invalidateSessions>;

  beforeEach(async () => {
    await resetDb();
    await createAdmin();
    invalidate = vi.spyOn(adminRepository, 'invalidateSessions');
  });

  afterEach(() => {
    invalidate.mockRestore();
  });

  it('sem cookie: 204, cookie limpo e nada é gravado no banco (idempotente)', async () => {
    const res = await logout();
    expect(res.status).toBe(204);
    expect(clearsCookie(res)).toBe(true);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it.each([
    ['token adulterado', () => 'portal_session=abc.def.ghi'],
    [
      'token expirado',
      async () => {
        const admin = await prisma.admin.findUniqueOrThrow({ where: { email: ADMIN_EMAIL } });
        return `portal_session=${jwt.sign({ sub: String(admin.id), tv: admin.tokenVersion, exp: Math.floor(Date.now() / 1000) - 60 }, process.env.JWT_SECRET!)}`;
      },
    ],
    ['token assinado com outro segredo', () => `portal_session=${jwt.sign({ sub: '1', tv: 0 }, 'outro-segredo-qualquer-com-mais-de-32-caracteres')}`],
  ])('JWT inválido (%s): não há o que invalidar — 204, cookie limpo e o banco nem é consultado', async (_name, makeCookie) => {
    const res = await logout(await makeCookie());
    expect(res.status).toBe(204);
    expect(clearsCookie(res)).toBe(true);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('FALHA DO BANCO não é engolida: 500 genérico, cookie NÃO é limpo e a sessão continua válida (estado consistente)', async () => {
    const cookie = await loginCookie(app);
    invalidate.mockRejectedValueOnce(new Error('connect ECONNREFUSED postgresql://usuario:SENHA-DO-BANCO@db.exemplo.com:5432/app'));

    const res = await logout(cookie);

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: { code: 'INTERNAL_ERROR', message: 'Erro interno do servidor. Tente novamente mais tarde.' } });
    expect(JSON.stringify(res.body) + JSON.stringify(res.headers)).not.toMatch(/SENHA-DO-BANCO|ECONNREFUSED|postgresql:/);
    expect(clearsCookie(res)).toBe(false); // o navegador mantém o cookie: o usuário pode tentar de novo
    expect((await asAdmin(app, cookie).get('/api/auth/me')).status).toBe(200); // e o servidor ainda reconhece a sessão
  });

  it('depois da falha, repetir o logout com o banco de volta encerra a sessão de verdade', async () => {
    const cookie = await loginCookie(app);
    invalidate.mockRejectedValueOnce(new Error('timeout'));
    expect((await logout(cookie)).status).toBe(500);

    const retry = await logout(cookie);
    expect(retry.status).toBe(204);
    expect(clearsCookie(retry)).toBe(true);
    expect((await asAdmin(app, cookie).get('/api/auth/me')).status).toBe(401);
  });

  it('a invalidação continua sendo por tokenVersion: o logout incrementa uma vez e não derruba uma sessão mais nova', async () => {
    const oldCookie = await loginCookie(app);
    expect((await logout(oldCookie)).status).toBe(204);
    expect((await prisma.admin.findUniqueOrThrow({ where: { email: ADMIN_EMAIL } })).tokenVersion).toBe(1);

    const newCookie = await loginCookie(app); // nova sessão, já com tokenVersion = 1
    expect((await logout(oldCookie)).status).toBe(204); // repetir o logout com o token ANTIGO é inofensivo
    expect((await prisma.admin.findUniqueOrThrow({ where: { email: ADMIN_EMAIL } })).tokenVersion).toBe(1); // não incrementou de novo
    expect((await asAdmin(app, newCookie).get('/api/auth/me')).status).toBe(200); // a sessão nova segue válida
  });
});



describe('Configuração inicial do administrador', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('informa que a configuração é necessária quando não há administradores', async () => {
    const res = await request(app).get('/api/auth/setup-status');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ needsSetup: true });
    expect(res.headers['cache-control']).toContain('no-store');
  });

  it('cria o primeiro administrador, define cookie de sessão e bloqueia nova tentativa', async () => {
    const res = await request(app)
      .post('/api/auth/setup')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ email: 'primeiro@portal.test', password: 'SenhaInicial123!', confirmation: 'SenhaInicial123!' });
    expect(res.status).toBe(201);
    expect(res.body.admin.email).toBe('primeiro@portal.test');
    const cookie = (res.headers['set-cookie'] as unknown as string[])[0];
    expect(cookie).toContain('portal_session=');
    expect(cookie).toContain('HttpOnly');

    const stored = await prisma.admin.findUniqueOrThrow({ where: { email: 'primeiro@portal.test' } });
    expect(stored.passwordHash).not.toBe('SenhaInicial123!');
    expect(stored.passwordHash).toMatch(/^\\$2[aby]\\$/);

    expect((await request(app).get('/api/auth/setup-status')).body).toEqual({ needsSetup: false });
    const second = await request(app)
      .post('/api/auth/setup')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ email: 'segundo@portal.test', password: 'OutraSenha123!' });
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('SETUP_ALREADY_COMPLETED');
    expect(await prisma.admin.count()).toBe(1);
  });

  it('recusa senha fraca e não cria administrador', async () => {
    const res = await request(app)
      .post('/api/auth/setup')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ email: 'primeiro@portal.test', password: 'fraca' });
    expect(res.status).toBe(400);
    expect(await prisma.admin.count()).toBe(0);
  });

  it('recusa configuração sem cabeçalho anti-CSRF', async () => {
    const res = await request(app).post('/api/auth/setup').send({ email: 'primeiro@portal.test', password: 'SenhaInicial123!' });
    expect(res.status).toBe(403);
    expect(await prisma.admin.count()).toBe(0);
  });
});
