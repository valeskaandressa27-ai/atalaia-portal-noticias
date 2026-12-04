import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { ADMIN_EMAIL, ADMIN_PASSWORD, asAdmin, asVisitor, createAdmin, loginCookie, resetDb } from './helpers';

const app = createApp({ loginRateLimit: { windowMs: 60_000, max: 1000 } });

describe('Gerenciamento de administradores', () => {
  beforeEach(async () => {
    await resetDb();
    await createAdmin();
  });

  it('bloqueia visitantes na listagem e no cadastro', async () => {
    expect((await asVisitor(app).get('/api/admin/admins')).status).toBe(401);
    expect((await asVisitor(app).post('/api/admin/admins').send({ name: 'Editor', email: 'editor@portal.test', password: 'SenhaSegura123' })).status).toBe(401);
  });

  it('permite que um administrador autenticado crie outro administrador', async () => {
    const cookie = await loginCookie(app);
    const res = await asAdmin(app, cookie).post('/api/admin/admins').send({
      name: 'Editora Atalaia',
      email: 'editora@portal.test',
      password: 'SenhaSegura123',
    });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ name: 'Editora Atalaia', email: 'editora@portal.test' });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|tokenVersion/);
    const created = await prisma.admin.findUniqueOrThrow({ where: { email: 'editora@portal.test' } });
    expect(created.passwordHash).not.toBe('SenhaSegura123');
  });

  it('recusa e-mail duplicado e senha fraca', async () => {
    const cookie = await loginCookie(app);
    const duplicate = await asAdmin(app, cookie).post('/api/admin/admins').send({
      name: 'Duplicado', email: ADMIN_EMAIL, password: ADMIN_PASSWORD,
    });
    expect(duplicate.status).toBe(409);
    const weak = await asAdmin(app, cookie).post('/api/admin/admins').send({
      name: 'Novo', email: 'novo@portal.test', password: 'fraca',
    });
    expect(weak.status).toBe(400);
  });

  it('lista apenas campos públicos dos administradores', async () => {
    const cookie = await loginCookie(app);
    const res = await asAdmin(app, cookie).get('/api/admin/admins');
    expect(res.status).toBe(200);
    expect(res.body.data[0]).toMatchObject({ email: ADMIN_EMAIL, name: 'Administrador' });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|tokenVersion/);
  });
});
