import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { AppError } from '../src/lib/errors';
import { prisma } from '../src/lib/prisma';
import { adminService } from '../src/services/adminService';
import { ADMIN_EMAIL, ADMIN_PASSWORD, asAdmin, asVisitor, createAdmin, createCategory, createNews, loginCookie, resetDb } from './helpers';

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

  describe('remoção de administrador', () => {
    const OTHER_EMAIL = 'recrutador@portal.test';
    const OTHER_PASSWORD = 'SenhaDoTeste123';

    async function createOther() {
      return createAdmin(OTHER_EMAIL, OTHER_PASSWORD);
    }

    it('visitante não remove ninguém (401) e nada é apagado', async () => {
      const other = await createOther();
      const res = await asVisitor(app).delete(`/api/admin/admins/${other.id}`);
      expect(res.status).toBe(401);
      expect(await prisma.admin.count()).toBe(2);
    });

    it('exige o cabeçalho anti-CSRF mesmo com sessão válida', async () => {
      const other = await createOther();
      const cookie = await loginCookie(app);
      const res = await request(app).delete(`/api/admin/admins/${other.id}`).set('Cookie', cookie);
      expect(res.status).toBe(403);
      expect(await prisma.admin.count()).toBe(2);
    });

    it('um administrador remove outro: 204, a conta some e a sessão dela cai na hora', async () => {
      const other = await createOther();
      const otherCookie = await loginCookie(app, OTHER_EMAIL, OTHER_PASSWORD);
      expect((await asAdmin(app, otherCookie).get('/api/auth/me')).status).toBe(200);

      const cookie = await loginCookie(app);
      const res = await asAdmin(app, cookie).delete(`/api/admin/admins/${other.id}`);
      expect(res.status).toBe(204);
      expect(await prisma.admin.findUnique({ where: { id: other.id } })).toBeNull();

      // O cookie da conta removida deixa de valer imediatamente.
      expect((await asAdmin(app, otherCookie).get('/api/auth/me')).status).toBe(401);
      expect((await asAdmin(app, otherCookie).get('/api/admin/news')).status).toBe(401);
      // E não é possível entrar de novo com ela.
      const login = await request(app).post('/api/auth/login').set('X-Requested-With', 'XMLHttpRequest').send({ email: OTHER_EMAIL, password: OTHER_PASSWORD });
      expect(login.status).toBe(401);
    });

    it('apaga em cascata os tokens de redefinição de senha da conta removida', async () => {
      const other = await createOther();
      await prisma.passwordResetToken.create({
        data: { adminId: other.id, tokenHash: 'hash-de-teste-remocao', expiresAt: new Date(Date.now() + 60_000) },
      });
      const cookie = await loginCookie(app);
      expect((await asAdmin(app, cookie).delete(`/api/admin/admins/${other.id}`)).status).toBe(204);
      expect(await prisma.passwordResetToken.count({ where: { adminId: other.id } })).toBe(0);
    });

    it('ninguém remove a própria conta (409), mesmo havendo outros administradores', async () => {
      await createOther();
      const me = await prisma.admin.findUniqueOrThrow({ where: { email: ADMIN_EMAIL } });
      const cookie = await loginCookie(app);
      const res = await asAdmin(app, cookie).delete(`/api/admin/admins/${me.id}`);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('CANNOT_DELETE_SELF');
      expect(await prisma.admin.count()).toBe(2);
    });

    it('remoções cruzadas ao mesmo tempo: quem acabou de ser removido não consegue remover ninguém', async () => {
      // Cenário determinístico com três contas: a primeira (protegida), A e B. A remoção "A remove B"
      // está em andamento e segura as linhas de Admin; nesse meio-tempo, B tenta remover A. Sem a trava
      // (FOR UPDATE), as duas venceriam: B, já removido, ainda conseguiria remover A.
      const a = await createOther();
      const b = await createAdmin('segundo@portal.test', 'SenhaDoSegundo123');

      let lockHeld!: () => void;
      const locked = new Promise<void>((resolve) => { lockHeld = resolve; });
      const first = prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Admin" ORDER BY "id" FOR UPDATE`;
        lockHeld();
        await new Promise((resolve) => setTimeout(resolve, 400));
        await tx.admin.delete({ where: { id: b.id } }); // A remove B
      }, { timeout: 10_000 });

      await locked;
      const second = adminService.remove(a.id, b.id).then(
        () => 'removeu',
        (error: unknown) => (error instanceof AppError ? error.code : 'erro'),
      ); // B tenta remover A

      await first;
      expect(await second).toBe('UNAUTHENTICATED'); // quem pediu já não existe: recusado
      expect(await prisma.admin.count()).toBe(2);
      expect(await prisma.admin.findUnique({ where: { id: a.id } })).not.toBeNull();
      expect((await asVisitor(app).get('/api/auth/setup-status')).body).toEqual({ needsSetup: false });
    });

    it('o primeiro administrador não pode ser removido por outra conta (409) e continua entrando', async () => {
      await createOther();
      const owner = await prisma.admin.findUniqueOrThrow({ where: { email: ADMIN_EMAIL } });
      const otherCookie = await loginCookie(app, OTHER_EMAIL, OTHER_PASSWORD);
      const res = await asAdmin(app, otherCookie).delete(`/api/admin/admins/${owner.id}`);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('OWNER_PROTECTED');
      expect(await prisma.admin.findUnique({ where: { id: owner.id } })).not.toBeNull();
      expect((await asAdmin(app, await loginCookie(app)).get('/api/auth/me')).status).toBe(200);
    });

    it('a listagem marca só o primeiro administrador como protegido (isOwner)', async () => {
      const other = await createOther();
      const owner = await prisma.admin.findUniqueOrThrow({ where: { email: ADMIN_EMAIL } });
      const res = await asAdmin(app, await loginCookie(app)).get('/api/admin/admins');
      expect(res.status).toBe(200);
      const byId = new Map(res.body.data.map((x: { id: number; isOwner: boolean }) => [x.id, x.isOwner]));
      expect(byId.get(owner.id)).toBe(true);
      expect(byId.get(other.id)).toBe(false);
    });

    it('id inexistente → 404; id inválido → 400', async () => {
      await createOther();
      const cookie = await loginCookie(app);
      expect((await asAdmin(app, cookie).delete('/api/admin/admins/999999')).status).toBe(404);
      expect((await asAdmin(app, cookie).delete('/api/admin/admins/abc')).status).toBe(400);
      expect((await asAdmin(app, cookie).delete('/api/admin/admins/0')).status).toBe(400);
      expect(await prisma.admin.count()).toBe(2);
    });

    it('não altera notícias nem categorias', async () => {
      const other = await createOther();
      const category = await createCategory();
      await createNews(category.id);
      const cookie = await loginCookie(app);
      expect((await asAdmin(app, cookie).delete(`/api/admin/admins/${other.id}`)).status).toBe(204);
      expect(await prisma.news.count()).toBe(1);
      expect(await prisma.category.count()).toBe(1);
    });
  });

  it('lista apenas campos públicos dos administradores', async () => {
    const cookie = await loginCookie(app);
    const res = await asAdmin(app, cookie).get('/api/admin/admins');
    expect(res.status).toBe(200);
    expect(res.body.data[0]).toMatchObject({ email: ADMIN_EMAIL, name: 'Administrador' });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|tokenVersion/);
  });
});
