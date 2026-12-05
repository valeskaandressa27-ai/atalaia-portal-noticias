import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { createAdmin, resetDb, ADMIN_EMAIL } from './helpers';

const mail = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock('../src/services/emailService', () => ({
  sendPasswordResetEmail: mail.send,
}));

const app = createApp({ loginRateLimit: { windowMs: 60_000, max: 1000 } });
const post = (path: string, body: object) =>
  request(app).post(path).set('X-Requested-With', 'XMLHttpRequest').send(body);

describe('Recuperação de senha administrativa', () => {
  beforeEach(async () => {
    await resetDb();
    await createAdmin();
    mail.send.mockReset();
    mail.send.mockResolvedValue(true);
  });

  it('responde de forma genérica para e-mail existente e inexistente', async () => {
    const known = await post('/api/auth/password/forgot', { email: ADMIN_EMAIL });
    const unknown = await post('/api/auth/password/forgot', { email: 'nao-existe@portal.test' });
    expect(known.status).toBe(202);
    expect(unknown.status).toBe(202);
    expect(known.body).toEqual(unknown.body);
  });

  it('armazena somente o hash do token e redefine a senha com token válido', async () => {
    await post('/api/auth/password/forgot', { email: ADMIN_EMAIL });
    expect(mail.send).toHaveBeenCalledOnce();
    const resetUrl = new URL(mail.send.mock.calls[0][1]);
    const token = resetUrl.searchParams.get('token');
    expect(token).toBeTruthy();

    const stored = await prisma.passwordResetToken.findFirstOrThrow();
    expect(stored.tokenHash).not.toBe(token);
    expect(stored.tokenHash).toHaveLength(64);

    const result = await post('/api/auth/password/reset', { token, password: 'NovaSenhaSegura123' });
    expect(result.status).toBe(200);
    expect(await prisma.passwordResetToken.count()).toBe(0);

    const login = await post('/api/auth/login', { email: ADMIN_EMAIL, password: 'NovaSenhaSegura123' });
    expect(login.status).toBe(200);
    const reused = await post('/api/auth/password/reset', { token, password: 'OutraSenhaSegura123' });
    expect(reused.status).toBe(400);
  });

  it('não cria token ativo quando o provedor de e-mail falha', async () => {
    mail.send.mockResolvedValueOnce(false);
    await post('/api/auth/password/forgot', { email: ADMIN_EMAIL });
    expect(await prisma.passwordResetToken.count()).toBe(0);
  });

  it('recusa token inválido e senha fraca', async () => {
    const invalid = await post('/api/auth/password/reset', { token: 'x'.repeat(43), password: 'NovaSenhaSegura123' });
    expect(invalid.status).toBe(400);
    const weak = await post('/api/auth/password/reset', { token: 'x'.repeat(43), password: 'fraca' });
    expect(weak.status).toBe(400);
  });

  it('exige cabeçalho anti-CSRF para solicitar recuperação', async () => {
    const result = await request(app).post('/api/auth/password/forgot').send({ email: ADMIN_EMAIL });
    expect(result.status).toBe(403);
  });
});
