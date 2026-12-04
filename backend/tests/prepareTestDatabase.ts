// Prepara o banco de testes: recria o schema e aplica as migrations SQL reais do projeto.
// Ordem deliberada: (1) valida a URL, sem conexão; (2) conecta; (3) valida o banco, só com SELECT; (4) só então destrói.
import fs from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';
import { assertDatabaseIsDisposable, assertSafeTestDatabaseUrl, isLocalHost, productionDatabaseUrls } from './testEnv';

/** `env` existe para os testes poderem injetar o ambiente; no uso real vale process.env. */
export async function prepareTestDatabase(url: string, options: { env?: NodeJS.ProcessEnv } = {}): Promise<void> {
  const env = options.env ?? process.env;
  assertSafeTestDatabaseUrl(url, { env, productionUrls: productionDatabaseUrls(url, env) });

  const migrationsDir = path.resolve(__dirname, '../../database/prisma/migrations');
  const folders = fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await assertDatabaseIsDisposable(client, { remote: !isLocalHost(url) });

    await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    for (const folder of folders) {
      const sql = fs.readFileSync(path.join(migrationsDir, folder, 'migration.sql'), 'utf8');
      await client.query(sql);
    }
  } finally {
    await client.end();
  }
}
