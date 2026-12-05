/**
 * Etapa de banco do build: decide se o build pode aplicar migrations e seed.
 *
 * Problema que resolve: na Vercel, os Preview Deployments usam as mesmas
 * DATABASE_URL / DATABASE_URL_UNPOOLED da produção enquanto a integração Neon
 * não cria uma branch de banco por Preview. Se o build de um Preview rodasse
 * "prisma migrate deploy", as migrations de uma branch ainda não aprovada
 * seriam aplicadas no banco de produção antes do merge.
 *
 * Regra:
 *  - Na Vercel (VERCEL=1), migrations e seed rodam SOMENTE quando
 *    VERCEL_ENV=production. Preview e Development nunca alteram o banco.
 *  - Fora da Vercel (CI, máquina local) o comportamento continua o mesmo:
 *    migrations e seed rodam normalmente, contra o banco configurado ali.
 *
 * Não lê nem imprime URLs de conexão.
 */
import { spawnSync } from 'node:child_process';

export type DbBuildDecision = { run: true; reason: string } | { run: false; reason: string };

export function decideDbBuildStep(env: NodeJS.ProcessEnv): DbBuildDecision {
  if (env.VERCEL !== '1') {
    return { run: true, reason: 'fora da Vercel (CI ou local): migrations e seed habilitados' };
  }
  if (env.VERCEL_ENV === 'production') {
    return { run: true, reason: 'Vercel Production: aplicando migrations e seed' };
  }
  const target = env.VERCEL_ENV || 'desconhecido';
  return {
    run: false,
    reason:
      `Vercel ${target}: migrations e seed IGNORADOS. ` +
      'Deploys que não são de produção não alteram o banco (proteção contra Previews no banco de produção).',
  };
}

function runNpmScript(script: string): number {
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const result = spawnSync(npm, ['run', script], { stdio: 'inherit', shell: process.platform === 'win32' });
  return result.status === null ? 1 : result.status;
}

if (require.main === module) {
  const decision = decideDbBuildStep(process.env);
  console.log(`[db-build-step] ${decision.reason}`);
  if (decision.run) {
    const migrate = runNpmScript('db:migrate:deploy');
    if (migrate !== 0) process.exit(migrate);
    process.exit(runNpmScript('db:seed'));
  }
}
