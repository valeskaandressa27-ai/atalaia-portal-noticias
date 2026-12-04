/**
 * Compara o banco REAL (DIRECT_URL) com o schema esperado (database/prisma/schema.prisma).
 *
 *   FROM  = o banco conectado, via --from-schema-datasource (usa a "datasource url" do schema)
 *   TO    = o modelo do schema.prisma,   via --to-schema-datamodel
 *
 * Ou seja: NÃO compara dois arquivos entre si; compara o que existe no banco com o que o código espera.
 * O comando é somente leitura (apenas introspecção). Saída: 0 = iguais, 2 = há diferenças, 1 = erro.
 *
 * Por que um wrapper: (1) a introspecção deve usar a conexão DIRETA do Neon, nunca a URL pooled (PgBouncer);
 * (2) a URL (com senha) não deve aparecer na linha de comando do processo; (3) funciona igual em Windows/macOS/Linux.
 *
 * LIMITES: vale para Prisma 6 (no Prisma 7 essas opções foram removidas). O Prisma não modela CHECK, então
 * a restrição News_publication_consistency_chk NÃO é verificada aqui (veja database/README.md para conferi-la via SQL).
 */
import 'dotenv/config';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

export const SCHEMA_PATH = path.resolve(__dirname, '../../database/prisma/schema.prisma');

export type DriftCommand =
  | { ok: true; args: string[]; env: NodeJS.ProcessEnv; target: string }
  | { ok: false; error: string };

/** "host:porta/banco" — nunca inclui usuário nem senha. */
export function describeTarget(rawUrl: string): string {
  const url = new URL(rawUrl);
  return `${url.hostname}:${url.port || '5432'}${url.pathname}`;
}

export function buildDriftCommand(env: NodeJS.ProcessEnv, prismaCli: string): DriftCommand {
  const direct = env.DIRECT_URL?.trim();
  if (!direct) {
    return { ok: false, error: 'DIRECT_URL não está definida (veja .env.example). Ela precisa ser a conexão DIRETA do Neon.' };
  }

  let url: URL;
  try {
    url = new URL(direct);
  } catch {
    return { ok: false, error: 'DIRECT_URL não é uma URL válida.' };
  }
  if (url.protocol !== 'postgresql:' && url.protocol !== 'postgres:') {
    return { ok: false, error: 'DIRECT_URL precisa começar com postgresql://' };
  }
  if (/-pooler(\.|$)/.test(url.hostname)) {
    return {
      ok: false,
      error: 'DIRECT_URL aponta para o endereço pooled ("-pooler"). Use a conexão direta (sem "-pooler") para comparar o schema.',
    };
  }

  return {
    ok: true,
    target: describeTarget(direct),
    // A "datasource url" do schema é DATABASE_URL; apontamos as duas para a conexão direta SÓ no processo filho.
    env: { ...env, DATABASE_URL: direct, DIRECT_URL: direct },
    args: [prismaCli, 'migrate', 'diff', '--from-schema-datasource', SCHEMA_PATH, '--to-schema-datamodel', SCHEMA_PATH, '--exit-code'],
  };
}

function main(): number {
  const command = buildDriftCommand(process.env, require.resolve('prisma/build/index.js'));
  if (!command.ok) {
    console.error(`Erro: ${command.error}`);
    return 1;
  }

  console.log(`Comparando o banco em ${command.target} com database/prisma/schema.prisma (somente leitura)...`);
  const result = spawnSync(process.execPath, command.args, { stdio: 'inherit', env: command.env });

  if (result.status === 0) {
    console.log('\nSem diferenças: o banco está de acordo com o schema.');
    return 0;
  }
  if (result.status === 2) {
    console.error('\nDIFERENÇAS encontradas entre o banco e o schema (veja acima). Não aplique nada às cegas: revise o que mudou.');
    return 2;
  }
  console.error('\nNão foi possível concluir a comparação (veja a mensagem acima).');
  return 1;
}

if (require.main === module) {
  process.exitCode = main();
}
