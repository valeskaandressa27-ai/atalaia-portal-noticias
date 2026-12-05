/**
 * Proteção do banco de testes.
 *
 * A suíte APAGA o schema do banco em que roda (DROP SCHEMA ... CASCADE). Por isso a segurança não
 * depende só do sufixo "_test": são várias camadas independentes, e as de URL rodam ANTES de qualquer
 * conexão (assertSafeTestDatabaseUrl); as que precisam do banco só fazem SELECT e rodam antes do primeiro
 * comando destrutivo (assertDatabaseIsDisposable).
 *
 * Mensagens de erro NUNCA incluem a URL (ela carrega a senha): apenas host e nome do banco.
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { parse as parseEnvFile } from 'dotenv';

export const DEFAULT_TEST_DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/portal_test';
export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL ?? DEFAULT_TEST_DATABASE_URL;

/** Comentário que o DONO de um banco remoto de testes precisa gravar nele para autorizá-lo (ver README). */
export const REMOTE_TEST_DATABASE_MARKER = 'atalaia-test-database';

/** Tabelas que o projeto cria. Qualquer outra tabela no schema public indica um banco com dados alheios. */
export const KNOWN_TABLES = ['Admin', 'AdminSignupRequest', 'Category', 'News', 'PasswordResetToken', 'RateLimitBucket', '_prisma_migrations'];

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
// Parâmetros que NÃO mudam para onde a conexão vai. Qualquer outro (host, hostaddr, dbname, service, options...) é recusado.
const HARMLESS_PARAMS = new Set(['sslmode', 'connect_timeout', 'application_name']);

export class UnsafeTestDatabaseError extends Error {
  constructor(message: string) {
    super(`Recusando rodar os testes: ${message}`);
    this.name = 'UnsafeTestDatabaseError';
  }
}

interface ParsedTarget {
  host: string;
  port: string;
  database: string;
  params: URLSearchParams;
}

function parseTarget(rawUrl: string): ParsedTarget {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new UnsafeTestDatabaseError('TEST_DATABASE_URL não é uma URL válida.');
  }
  if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') {
    throw new UnsafeTestDatabaseError('TEST_DATABASE_URL precisa começar com postgresql://');
  }
  return {
    host: url.hostname.toLowerCase(),
    port: url.port || '5432',
    database: decodeURIComponent(url.pathname.replace(/^\//, '')),
    params: url.searchParams,
  };
}

/** "ep-abc-pooler.regiao.neon.tech:5432/db" e "ep-abc.regiao.neon.tech:5432/db" são o MESMO banco. */
function identity(target: ParsedTarget): string {
  return `${target.host.replace(/-pooler(?=\.)/, '')}:${target.port}/${target.database}`;
}

function identityOf(rawUrl: string): string | undefined {
  try {
    return identity(parseTarget(rawUrl));
  } catch {
    return undefined; // URL de produção inválida não impede os testes; só não serve para comparação
  }
}

/** URLs que apontam para o banco "de verdade" (DATABASE_URL, DATABASE_URL_UNPOOLED e DIRECT_URL do ambiente e do arquivo backend/.env). */
export function productionDatabaseUrls(testUrl: string, env: NodeJS.ProcessEnv = process.env): string[] {
  let fromFile: Record<string, string> = {};
  try {
    fromFile = parseEnvFile(fs.readFileSync(path.resolve(__dirname, '../.env')));
  } catch {
    // sem backend/.env
  }
  const names = ['DATABASE_URL', 'DATABASE_URL_UNPOOLED', 'DIRECT_URL'] as const;
  return [...names.map((name) => env[name]), ...names.map((name) => fromFile[name])].filter(
    (value): value is string => Boolean(value) && value !== testUrl,
  );
}

/**
 * Validação PURA da URL (nenhuma conexão é aberta aqui). Lança UnsafeTestDatabaseError se algo não bater.
 */
export function assertSafeTestDatabaseUrl(
  rawUrl: string,
  options: { env?: NodeJS.ProcessEnv; productionUrls?: string[] } = {},
): void {
  const env = options.env ?? process.env;
  const target = parseTarget(rawUrl);

  if (!target.database) {
    throw new UnsafeTestDatabaseError('a URL não informa o nome do banco.');
  }
  if (!target.database.endsWith('_test')) {
    throw new UnsafeTestDatabaseError(`o banco "${target.database}" não termina com "_test".`);
  }

  for (const name of target.params.keys()) {
    if (!HARMLESS_PARAMS.has(name)) {
      throw new UnsafeTestDatabaseError(
        `o parâmetro "${name}" na URL pode redirecionar a conexão para outro lugar. Parâmetros permitidos: ${[...HARMLESS_PARAMS].join(', ')}.`,
      );
    }
  }

  if (!target.host) {
    throw new UnsafeTestDatabaseError('a URL não informa o host do banco.');
  }

  if (!LOCAL_HOSTS.has(target.host)) {
    // Banco remoto: só com autorização EXPLÍCITA que cite o host, conexão criptografada e (depois, no banco) o marcador.
    if ((env.ALLOW_REMOTE_TEST_DATABASE ?? '').trim().toLowerCase() !== target.host) {
      throw new UnsafeTestDatabaseError(
        `o host "${target.host}" é remoto. Bancos remotos de teste só são permitidos com ALLOW_REMOTE_TEST_DATABASE="${target.host}" (o valor precisa ser exatamente esse host) e o marcador no banco. Veja o README.`,
      );
    }
    const sslmode = target.params.get('sslmode');
    if (sslmode !== 'require' && sslmode !== 'verify-ca' && sslmode !== 'verify-full') {
      throw new UnsafeTestDatabaseError('banco remoto de teste exige sslmode=require (ou verify-ca/verify-full) na URL.');
    }
  }

  const production = (options.productionUrls ?? productionDatabaseUrls(rawUrl, env)).map(identityOf);
  if (production.includes(identity(target))) {
    throw new UnsafeTestDatabaseError(
      `o banco de teste "${target.database}" em "${target.host}" é o mesmo apontado por DATABASE_URL/DIRECT_URL. Use um banco separado.`,
    );
  }
}

/** Subconjunto do cliente `pg` usado aqui (facilita testar sem banco real). */
export interface Queryable {
  query(sql: string): Promise<{ rows: Record<string, unknown>[] }>;
}

/**
 * Validação com o banco já conectado, usando APENAS consultas de leitura. Rodar antes do primeiro DROP.
 * 1) o nome real do banco (current_database) também termina com _test;
 * 2) o schema public só contém tabelas do próprio projeto (nenhum dado alheio);
 * 3) bancos remotos precisam do marcador gravado pelo dono do banco.
 */
export async function assertDatabaseIsDisposable(client: Queryable, options: { remote: boolean }): Promise<void> {
  const current = await client.query('SELECT current_database() AS name');
  const name = String(current.rows[0]?.name ?? '');
  if (!name.endsWith('_test')) {
    throw new UnsafeTestDatabaseError(`o banco conectado ("${name}") não termina com "_test".`);
  }

  const tables = await client.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'");
  const foreign = tables.rows.map((row) => String(row.table_name)).filter((table) => !KNOWN_TABLES.includes(table));
  if (foreign.length > 0) {
    throw new UnsafeTestDatabaseError(
      `o banco "${name}" contém tabelas que não são do projeto (${foreign.slice(0, 5).join(', ')}). Os testes apagariam esses dados.`,
    );
  }

  if (options.remote) {
    const comment = await client.query("SELECT shobj_description(oid, 'pg_database') AS comment FROM pg_database WHERE datname = current_database()");
    if (comment.rows[0]?.comment !== REMOTE_TEST_DATABASE_MARKER) {
      throw new UnsafeTestDatabaseError(
        `o banco remoto "${name}" não está autorizado. O dono do banco precisa executar: COMMENT ON DATABASE "${name}" IS '${REMOTE_TEST_DATABASE_MARKER}';`,
      );
    }
  }
}

export function isLocalHost(rawUrl: string): boolean {
  return LOCAL_HOSTS.has(parseTarget(rawUrl).host);
}
