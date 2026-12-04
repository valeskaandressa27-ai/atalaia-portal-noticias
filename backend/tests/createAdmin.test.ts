// Executa scripts/create-admin.ts de verdade (processo filho) contra o banco de TESTE.
// Prova: validações, duplicidade, redefinição de senha, falhas de conexão e que a senha nunca aparece na saída.
import bcrypt from 'bcryptjs';
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { Client } from 'pg';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { asAdmin } from './helpers';
import { createAdmin as insertAdmin, loginCookie, resetDb } from './helpers';
import { isLocalHost, TEST_DATABASE_URL } from './testEnv';

const backendDir = path.resolve(__dirname, '..');
const tsxCli = require.resolve('tsx/cli');
const script = path.join(backendDir, 'scripts/create-admin.ts');
const PASSWORD = 'SenhaMuitoForte2026';
const app = createApp({ loginRateLimit: { windowMs: 60_000, max: 1000 } });

function childEnv(extra: Record<string, string | undefined>) {
  const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: 'test', ADMIN_EMAIL: undefined, ADMIN_PASSWORD: undefined, ...extra };
  for (const key of Object.keys(env)) if (env[key] === undefined) delete env[key];
  return env;
}

function run(extra: Record<string, string | undefined>, args: string[] = [], input = '') {
  const result = spawnSync(process.execPath, [tsxCli, script, ...args], { cwd: backendDir, env: childEnv(extra), input, encoding: 'utf8', timeout: 60_000 });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

const login = (email: string, password: string) =>
  request(app).post('/api/auth/login').set('X-Requested-With', 'XMLHttpRequest').send({ email, password });

beforeEach(resetDb);

describe('create-admin: criação', () => {
  it('cria o administrador (e-mail normalizado), grava só o hash bcrypt e consegue logar na API', async () => {
    const { status, output } = run({ ADMIN_EMAIL: 'Novo@Portal.Test', ADMIN_PASSWORD: PASSWORD });

    expect(status).toBe(0);
    expect(output).toContain('Administrador criado: novo@portal.test');
    const admin = await prisma.admin.findUniqueOrThrow({ where: { email: 'novo@portal.test' } });
    expect(admin.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(admin.passwordHash).not.toContain(PASSWORD);
    expect(await bcrypt.compare(PASSWORD, admin.passwordHash)).toBe(true);
    expect(admin.tokenVersion).toBe(0);

    expect((await login('novo@portal.test', PASSWORD)).status).toBe(200);
    expect(output).not.toContain(PASSWORD);
    expect(output).not.toContain(admin.passwordHash);
  });

  it.each([
    ['curta demais', 'Abc123'],
    ['sem número', 'SomenteLetrasAqui'],
    ['sem letra', '123456789012345'],
    ['longa demais (129)', 'a1'.repeat(64) + 'b'],
  ])('recusa senha %s: sai com 1, não grava nada e não imprime a senha', async (_name, password) => {
    const { status, output } = run({ ADMIN_EMAIL: 'fraca@portal.test', ADMIN_PASSWORD: password });
    expect(status).toBe(1);
    expect(output).toMatch(/A senha deve/);
    expect(output).not.toContain(password);
    expect(await prisma.admin.count()).toBe(0);
  });

  it('recusa e-mail inválido sem gravar nada', async () => {
    const { status, output } = run({ ADMIN_EMAIL: 'nao-e-email', ADMIN_PASSWORD: PASSWORD });
    expect(status).toBe(1);
    expect(output).toContain('E-mail inválido.');
    expect(output).not.toContain(PASSWORD);
    expect(await prisma.admin.count()).toBe(0);
  });

  it('e-mail já cadastrado (inclusive com outra caixa): recusa, orienta o --reset e preserva o hash original', async () => {
    await insertAdmin('dono@portal.test', 'SenhaOriginal123');
    const before = await prisma.admin.findUniqueOrThrow({ where: { email: 'dono@portal.test' } });

    const { status, output } = run({ ADMIN_EMAIL: 'DONO@portal.test', ADMIN_PASSWORD: PASSWORD });

    expect(status).toBe(1);
    expect(output).toContain('Já existe um administrador com este e-mail');
    expect(output).toContain('--reset');
    expect(output).not.toContain(PASSWORD);
    expect((await prisma.admin.findUniqueOrThrow({ where: { email: 'dono@portal.test' } })).passwordHash).toBe(before.passwordHash);
  });

  it('duas execuções simultâneas com o mesmo e-mail: exatamente uma cria, a outra recebe a mensagem de duplicidade (não um erro cru do Prisma)', async () => {
    const launch = () =>
      new Promise<{ status: number | null; output: string }>((resolve) => {
        const child = spawn(process.execPath, [tsxCli, script], { cwd: backendDir, env: childEnv({ ADMIN_EMAIL: 'corrida@portal.test', ADMIN_PASSWORD: PASSWORD }) });
        let output = '';
        child.stdout.on('data', (d) => (output += d));
        child.stderr.on('data', (d) => (output += d));
        child.on('close', (status) => resolve({ status, output }));
      });

    const results = await Promise.all([launch(), launch()]);

    expect(results.map((r) => r.status).sort()).toEqual([0, 1]);
    const failed = results.find((r) => r.status === 1)!;
    expect(failed.output).toContain('Já existe um administrador com este e-mail');
    expect(failed.output).not.toMatch(/P2002|Unique constraint|Invalid `prisma/);
    expect(await prisma.admin.count()).toBe(1);
  });
});

describe('create-admin: redefinição de senha (--reset)', () => {
  it('troca a senha, incrementa tokenVersion, derruba sessões abertas e não imprime as senhas', async () => {
    await insertAdmin('dono@portal.test', 'SenhaAntiga123');
    const oldCookie = await loginCookie(app, 'dono@portal.test', 'SenhaAntiga123');
    const before = await prisma.admin.findUniqueOrThrow({ where: { email: 'dono@portal.test' } });

    const { status, output } = run({ ADMIN_EMAIL: 'dono@portal.test', ADMIN_PASSWORD: PASSWORD }, ['--reset']);

    expect(status).toBe(0);
    expect(output).toContain('Senha redefinida para dono@portal.test.');
    const after = await prisma.admin.findUniqueOrThrow({ where: { email: 'dono@portal.test' } });
    expect(after.passwordHash).not.toBe(before.passwordHash);
    expect(after.tokenVersion).toBe(before.tokenVersion + 1);
    expect((await login('dono@portal.test', 'SenhaAntiga123')).status).toBe(401);
    expect((await login('dono@portal.test', PASSWORD)).status).toBe(200);
    expect((await asAdmin(app, oldCookie).get('/api/auth/me')).status).toBe(401); // sessão antiga derrubada
    for (const secret of [PASSWORD, 'SenhaAntiga123', after.passwordHash]) expect(output).not.toContain(secret);
  });

  it('--reset de e-mail inexistente: erro claro e nada é criado', async () => {
    const { status, output } = run({ ADMIN_EMAIL: 'ninguem@portal.test', ADMIN_PASSWORD: PASSWORD }, ['--reset']);
    expect(status).toBe(1);
    expect(output).toContain('Administrador não encontrado');
    expect(await prisma.admin.count()).toBe(0);
  });

  it('--reset com senha fraca não altera o hash existente', async () => {
    await insertAdmin('dono@portal.test', 'SenhaOriginal123');
    const before = await prisma.admin.findUniqueOrThrow({ where: { email: 'dono@portal.test' } });
    const { status } = run({ ADMIN_EMAIL: 'dono@portal.test', ADMIN_PASSWORD: 'curta1' }, ['--reset']);
    expect(status).toBe(1);
    expect(await prisma.admin.findUniqueOrThrow({ where: { email: 'dono@portal.test' } })).toMatchObject({ passwordHash: before.passwordHash, tokenVersion: before.tokenVersion });
  });
});

describe('create-admin: falhas de conexão, configuração e entrada', () => {
  const DB_SECRET = 'SENHA-DO-BANCO-XYZ';

  it('banco inacessível: mensagem clara, código 1, sem vazar a senha do banco, a URL nem a senha do administrador', () => {
    const { status, output } = run({ ADMIN_EMAIL: 'x@portal.test', ADMIN_PASSWORD: PASSWORD, DATABASE_URL: `postgresql://postgres:${DB_SECRET}@127.0.0.1:1/portal_test` });
    expect(status).toBe(1);
    expect(output).toContain('Não foi possível conectar ao banco');
    for (const secret of [DB_SECRET, PASSWORD, 'postgresql://', '127.0.0.1:1']) expect(output).not.toContain(secret);
    expect(output).not.toMatch(/\n\s+at /); // sem stack trace
  });

  it('usuário/senha do banco recusados: mensagem específica e sem vazar segredos', () => {
    const wrong = new URL(TEST_DATABASE_URL);
    wrong.password = DB_SECRET;
    const { status, output } = run({ ADMIN_EMAIL: 'x@portal.test', ADMIN_PASSWORD: PASSWORD, DATABASE_URL: wrong.toString() });
    expect(status).toBe(1);
    expect(output).toContain('O banco recusou o usuário ou a senha');
    expect(output).not.toContain(DB_SECRET);
    expect(output).not.toContain(PASSWORD);
  });

  it('configuração inválida (sem JWT_SECRET): lista o NOME da variável, sem stack trace', () => {
    const { status, output } = run({ ADMIN_EMAIL: 'x@portal.test', ADMIN_PASSWORD: PASSWORD, JWT_SECRET: '' });
    expect(status).toBe(1);
    expect(output).toContain('Configuração de ambiente inválida');
    expect(output).toContain('JWT_SECRET');
    expect(output).not.toContain(PASSWORD);
    expect(output).not.toMatch(/\n\s+at /);
  });

  it('entrada encerrada antes da resposta (Ctrl+D / pipe fechado): falha com código 1 em vez de "sucesso" silencioso', async () => {
    const { status, output } = run({}, [], '');
    expect(status).toBe(1);
    expect(output).toContain('Entrada cancelada');
    expect(await prisma.admin.count()).toBe(0);
  });

  it('banco sem as tabelas (migrations não aplicadas): orienta rodar db:migrate:deploy', async (context) => {
    if (!isLocalHost(TEST_DATABASE_URL)) return context.skip();
    const emptyName = 'portal_vazio_test';
    const adminUrl = new URL(TEST_DATABASE_URL);
    adminUrl.pathname = '/postgres';
    const client = new Client({ connectionString: adminUrl.toString() });
    try {
      await client.connect();
      await client.query(`DROP DATABASE IF EXISTS ${emptyName}`);
      await client.query(`CREATE DATABASE ${emptyName}`);
    } catch {
      await client.end().catch(() => undefined);
      return context.skip(); // sem permissão para criar bancos neste ambiente
    }
    try {
      const target = new URL(TEST_DATABASE_URL);
      target.pathname = `/${emptyName}`;
      const { status, output } = run({ ADMIN_EMAIL: 'x@portal.test', ADMIN_PASSWORD: PASSWORD, DATABASE_URL: target.toString() });
      expect(status).toBe(1);
      expect(output).toContain('db:migrate:deploy');
      expect(output).not.toContain(PASSWORD);
    } finally {
      await client.query(`DROP DATABASE IF EXISTS ${emptyName}`);
      await client.end();
    }
  });
});

describe('Não existe cadastro público de administradores', () => {
  const paths = ['/api/auth/register', '/api/auth/signup', '/api/register', '/api/signup', '/api/admins', '/api/users', '/api/admin/register', '/api/admin/admins', '/api/admin/users'];
  const body = { email: 'invasor@portal.test', password: 'SenhaDoInvasor123' };

  it.each(paths)('visitante: POST %s não cria nada (404 ou 401)', async (url) => {
    const res = await request(app).post(url).set('X-Requested-With', 'XMLHttpRequest').send(body);
    expect([401, 404]).toContain(res.status);
    expect(await prisma.admin.count()).toBe(0);
  });

  it.each(paths)('até um administrador autenticado não tem rota para criar outro: POST %s → 404', async (url) => {
    await insertAdmin();
    const client = asAdmin(app, await loginCookie(app));
    const res = await client.post(url).send(body);
    expect(res.status).toBe(404);
    expect(await prisma.admin.count()).toBe(1);
  });
});
