// Prova que a suíte NÃO consegue apagar um banco que não seja descartável.
// O módulo "pg" é substituído por um cliente falso SÓ neste arquivo, para registrar se alguma conexão
// foi aberta e quais comandos seriam executados. Nenhum banco real é tocado aqui.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prepareTestDatabase } from './prepareTestDatabase';
import {
  assertDatabaseIsDisposable,
  assertSafeTestDatabaseUrl,
  DEFAULT_TEST_DATABASE_URL,
  productionDatabaseUrls,
  REMOTE_TEST_DATABASE_MARKER,
  UnsafeTestDatabaseError,
  type Queryable,
} from './testEnv';

const fake = vi.hoisted(() => ({
  constructed: 0,
  connected: 0,
  queries: [] as string[],
  database: 'portal_test',
  tables: ['Admin', 'Category', 'News'] as string[],
  comment: null as string | null,
}));

vi.mock('pg', () => ({
  Client: class {
    constructor() {
      fake.constructed++;
    }
    async connect() {
      fake.connected++;
    }
    async query(sql: string) {
      fake.queries.push(sql);
      if (sql.includes('current_database() AS name')) return { rows: [{ name: fake.database }] };
      if (sql.includes('information_schema.tables')) return { rows: fake.tables.map((table_name) => ({ table_name })) };
      if (sql.includes('shobj_description')) return { rows: [{ comment: fake.comment }] };
      return { rows: [] };
    }
    async end() {}
  },
}));

const PASSWORD = 'SENHA-SECRETA-123';
const url = (rest: string) => `postgresql://usuario:${PASSWORD}@${rest}`;
const destructive = (queries: string[]) => queries.filter((sql) => /DROP|TRUNCATE|DELETE|CREATE/i.test(sql));
const lastIndexWhere = (queries: string[], test: RegExp) => queries.reduce((last, sql, index) => (test.test(sql) ? index : last), -1);
const NO_ENV: NodeJS.ProcessEnv = {};

beforeEach(() => {
  fake.constructed = 0;
  fake.connected = 0;
  fake.queries = [];
  fake.database = 'portal_test';
  fake.tables = ['Admin', 'Category', 'News'];
  fake.comment = null;
});

describe('Banco de testes: validação da URL (feita antes de qualquer conexão)', () => {
  it.each([
    ['URL local padrão do projeto', DEFAULT_TEST_DATABASE_URL],
    ['local com sslmode', url('localhost:5432/portal_test?sslmode=disable')],
    ['127.0.0.1', url('127.0.0.1:5433/outro_test')],
    ['IPv6 local', url('[::1]:5432/portal_test')],
  ])('aceita: %s', (_name, value) => {
    expect(() => assertSafeTestDatabaseUrl(value, { env: {}, productionUrls: [] })).not.toThrow();
  });

  it.each([
    ['nome sem o sufixo _test', url('localhost:5432/portal'), /não termina com "_test"/],
    ['banco "postgres" padrão', url('localhost:5432/postgres'), /não termina com "_test"/],
    ['sem nome de banco', url('localhost:5432/'), /não informa o nome do banco/],
    ['sem host', `postgresql://usuario:${PASSWORD}@/portal_test`, /não é uma URL válida/],
    ['?host= que redirecionaria a conexão para outro servidor', url('localhost:5432/portal_test?host=banco-remoto.exemplo.com'), /parâmetro "host"/],
    ['?hostaddr=', url('localhost:5432/portal_test?hostaddr=10.1.2.3'), /parâmetro "hostaddr"/],
    ['?dbname= que trocaria o banco', url('localhost:5432/portal_test?dbname=producao'), /parâmetro "dbname"/],
    ['?options=', url('localhost:5432/portal_test?options=-c%20search_path%3Dx'), /parâmetro "options"/],
    ['protocolo que não é PostgreSQL', `mysql://usuario:${PASSWORD}@localhost/portal_test`, /precisa começar com postgresql/],
    ['texto que não é URL', 'isto não é uma url', /não é uma URL válida/],
  ])('recusa: %s', (_name, value, message) => {
    expect(() => assertSafeTestDatabaseUrl(value, { env: {}, productionUrls: [] })).toThrow(UnsafeTestDatabaseError);
    expect(() => assertSafeTestDatabaseUrl(value, { env: {}, productionUrls: [] })).toThrow(message);
  });

  it('as mensagens de erro nunca contêm a senha da URL', () => {
    const urls = [url('localhost:5432/portal'), url('localhost:5432/portal_test?host=x.com'), url('ep-x.neon.tech/app_test?sslmode=require')];
    for (const value of urls) {
      try {
        assertSafeTestDatabaseUrl(value, { env: {}, productionUrls: [] });
        throw new Error('deveria ter recusado');
      } catch (error) {
        expect((error as Error).message).not.toContain(PASSWORD);
      }
    }
  });

  describe('bancos remotos', () => {
    const remote = url('ep-abc.regiao.neon.tech/app_test?sslmode=require');

    it('são recusados por padrão, com instrução de como autorizar', () => {
      expect(() => assertSafeTestDatabaseUrl(remote, { env: {}, productionUrls: [] })).toThrow(/ALLOW_REMOTE_TEST_DATABASE="ep-abc\.regiao\.neon\.tech"/);
    });

    it('a autorização precisa citar exatamente o host (outro host não vale)', () => {
      const env = { ALLOW_REMOTE_TEST_DATABASE: 'ep-outro.regiao.neon.tech' };
      expect(() => assertSafeTestDatabaseUrl(remote, { env, productionUrls: [] })).toThrow(/é remoto/);
      expect(() => assertSafeTestDatabaseUrl(remote, { env: { ALLOW_REMOTE_TEST_DATABASE: 'true' }, productionUrls: [] })).toThrow(/é remoto/);
    });

    it('com autorização, exige conexão criptografada', () => {
      const env = { ALLOW_REMOTE_TEST_DATABASE: 'ep-abc.regiao.neon.tech' };
      expect(() => assertSafeTestDatabaseUrl(url('ep-abc.regiao.neon.tech/app_test'), { env, productionUrls: [] })).toThrow(/sslmode/);
      expect(() => assertSafeTestDatabaseUrl(url('ep-abc.regiao.neon.tech/app_test?sslmode=disable'), { env, productionUrls: [] })).toThrow(/sslmode/);
    });

    it('com autorização do host e sslmode=require, a URL passa (o marcador ainda é exigido no banco)', () => {
      const env = { ALLOW_REMOTE_TEST_DATABASE: 'EP-ABC.regiao.neon.tech' };
      expect(() => assertSafeTestDatabaseUrl(remote, { env, productionUrls: [] })).not.toThrow();
    });
  });

  describe('banco de produção', () => {
    it('recusa quando o banco de teste é o mesmo de DATABASE_URL/DIRECT_URL (mesmo host, porta e nome)', () => {
      const same = url('localhost:5432/portal_test');
      expect(() => assertSafeTestDatabaseUrl(same, { env: {}, productionUrls: ['postgresql://outro:outra-senha@localhost:5432/portal_test'] })).toThrow(/mesmo apontado/);
    });

    it('reconhece o mesmo banco do Neon pela URL pooled e pela direta', () => {
      const env = { ALLOW_REMOTE_TEST_DATABASE: 'ep-abc.regiao.neon.tech' };
      const direct = url('ep-abc.regiao.neon.tech/app_test?sslmode=require');
      const pooledProduction = 'postgresql://u:p@ep-abc-pooler.regiao.neon.tech/app_test?sslmode=require';
      expect(() => assertSafeTestDatabaseUrl(direct, { env, productionUrls: [pooledProduction] })).toThrow(/mesmo apontado/);
    });

    it('aceita quando o banco de produção é outro (nome diferente)', () => {
      expect(() => assertSafeTestDatabaseUrl(DEFAULT_TEST_DATABASE_URL, { env: {}, productionUrls: ['postgresql://u:p@localhost:5432/portal_dev'] })).not.toThrow();
    });

    it('productionDatabaseUrls coleta DATABASE_URL e DIRECT_URL, sem incluir a própria URL de teste', () => {
      const testUrl = 'postgresql://u:p@localhost:5432/portal_test';
      const urls = productionDatabaseUrls(testUrl, { DATABASE_URL: testUrl, DIRECT_URL: 'postgresql://u:p@h:5432/prod' });
      expect(urls).toContain('postgresql://u:p@h:5432/prod');
      expect(urls).not.toContain(testUrl);
    });

    it('productionDatabaseUrls também coleta DATABASE_URL_UNPOOLED (conexão direta da integração Neon)', () => {
      const testUrl = 'postgresql://u:p@localhost:5432/portal_test';
      const urls = productionDatabaseUrls(testUrl, { DATABASE_URL_UNPOOLED: 'postgresql://u:p@ep-x.neon.tech:5432/prod' });
      expect(urls).toContain('postgresql://u:p@ep-x.neon.tech:5432/prod');
    });

    it('recusa quando o banco de teste é o mesmo de DATABASE_URL_UNPOOLED', () => {
      const same = url('localhost:5432/portal_test');
      const productionUrls = productionDatabaseUrls(same, { DATABASE_URL_UNPOOLED: 'postgresql://outro:outra@localhost:5432/portal_test' });
      expect(() => assertSafeTestDatabaseUrl(same, { env: {}, productionUrls })).toThrow(/mesmo apontado/);
    });
  });
});

describe('Banco de testes: validação com o banco conectado (somente leitura)', () => {
  const queryable = (database: string, tables: string[], comment: string | null = null): Queryable => ({
    async query(sql: string) {
      if (sql.includes('current_database() AS name')) return { rows: [{ name: database }] };
      if (sql.includes('information_schema.tables')) return { rows: tables.map((table_name) => ({ table_name })) };
      return { rows: [{ comment }] };
    },
  });

  it('aceita um banco local de teste vazio ou só com as tabelas do projeto', async () => {
    await expect(assertDatabaseIsDisposable(queryable('portal_test', []), { remote: false })).resolves.toBeUndefined();
    await expect(assertDatabaseIsDisposable(queryable('portal_test', ['Admin', 'Category', 'News', '_prisma_migrations']), { remote: false })).resolves.toBeUndefined();
  });

  it('recusa se o banco realmente conectado não termina com _test (mesmo que a URL dissesse que sim)', async () => {
    await expect(assertDatabaseIsDisposable(queryable('producao', []), { remote: false })).rejects.toThrow(/não termina com "_test"/);
  });

  it('recusa banco com tabelas que não são do projeto (dados alheios seriam apagados)', async () => {
    await expect(assertDatabaseIsDisposable(queryable('portal_test', ['Admin', 'clientes', 'pedidos']), { remote: false })).rejects.toThrow(/clientes, pedidos/);
  });

  it('banco remoto exige o marcador gravado pelo dono do banco', async () => {
    await expect(assertDatabaseIsDisposable(queryable('app_test', ['News']), { remote: true })).rejects.toThrow(/COMMENT ON DATABASE "app_test"/);
    await expect(assertDatabaseIsDisposable(queryable('app_test', ['News'], 'qualquer outro comentário'), { remote: true })).rejects.toThrow(/COMMENT ON DATABASE/);
    await expect(assertDatabaseIsDisposable(queryable('app_test', ['News'], REMOTE_TEST_DATABASE_MARKER), { remote: true })).resolves.toBeUndefined();
  });

  it('banco local não exige o marcador', async () => {
    await expect(assertDatabaseIsDisposable(queryable('portal_test', ['News'], null), { remote: false })).resolves.toBeUndefined();
  });
});

describe('prepareTestDatabase: a validação vem ANTES de qualquer conexão ou comando destrutivo', () => {
  it.each([
    ['banco sem o sufixo _test', url('localhost:5432/producao')],
    ['?host= apontando para outro servidor', url('localhost:5432/portal_test?host=banco-remoto.exemplo.com')],
    ['host remoto sem autorização', url('ep-abc.regiao.neon.tech/app_test?sslmode=require')],
  ])('%s: lança erro SEM abrir conexão', async (_name, value) => {
    await expect(prepareTestDatabase(value, { env: NO_ENV })).rejects.toBeInstanceOf(UnsafeTestDatabaseError);
    expect(fake.constructed).toBe(0);
    expect(fake.connected).toBe(0);
    expect(fake.queries).toEqual([]);
  });

  it('recusa o mesmo banco de DIRECT_URL sem abrir conexão', async () => {
    const env = { DIRECT_URL: 'postgresql://u:p@localhost:5432/portal_test' };
    await expect(prepareTestDatabase(url('localhost:5432/portal_test'), { env })).rejects.toThrow(/mesmo apontado/);
    expect(fake.constructed).toBe(0);
  });

  it('banco com tabelas alheias: conecta, só lê e recusa — nenhum comando destrutivo é executado', async () => {
    fake.tables = ['Admin', 'clientes'];
    await expect(prepareTestDatabase(url('localhost:5432/portal_test'), { env: NO_ENV })).rejects.toThrow(/clientes/);
    expect(fake.connected).toBe(1);
    expect(destructive(fake.queries)).toEqual([]);
  });

  it('banco conectado com nome diferente do esperado: recusa sem executar comandos destrutivos', async () => {
    fake.database = 'producao';
    await expect(prepareTestDatabase(url('localhost:5432/portal_test'), { env: NO_ENV })).rejects.toThrow(/não termina com "_test"/);
    expect(destructive(fake.queries)).toEqual([]);
  });

  it('banco remoto autorizado mas sem o marcador: recusa antes de destruir', async () => {
    fake.database = 'app_test';
    const env = { ALLOW_REMOTE_TEST_DATABASE: 'ep-abc.regiao.neon.tech' };
    await expect(prepareTestDatabase(url('ep-abc.regiao.neon.tech/app_test?sslmode=require'), { env })).rejects.toThrow(/COMMENT ON DATABASE/);
    expect(destructive(fake.queries)).toEqual([]);
  });

  it('caminho feliz (banco local descartável): as leituras acontecem ANTES do DROP, e só então as migrations rodam', async () => {
    await prepareTestDatabase(url('localhost:5432/portal_test'), { env: NO_ENV });
    const firstDrop = fake.queries.findIndex((sql) => /DROP SCHEMA/.test(sql));
    const lastCheck = lastIndexWhere(fake.queries, /information_schema|current_database/);
    expect(firstDrop).toBeGreaterThan(lastCheck);
    expect(fake.queries.some((sql) => sql.includes('CREATE TYPE "NewsStatus"'))).toBe(true);
    expect(fake.queries.some((sql) => sql.includes('News_publication_consistency_chk'))).toBe(true);
  });

  it('caminho feliz em banco remoto autorizado e marcado também funciona', async () => {
    fake.database = 'app_test';
    fake.comment = REMOTE_TEST_DATABASE_MARKER;
    const env = { ALLOW_REMOTE_TEST_DATABASE: 'ep-abc.regiao.neon.tech' };
    await prepareTestDatabase(url('ep-abc.regiao.neon.tech/app_test?sslmode=require'), { env });
    expect(fake.queries.some((sql) => /DROP SCHEMA/.test(sql))).toBe(true);
  });
});
