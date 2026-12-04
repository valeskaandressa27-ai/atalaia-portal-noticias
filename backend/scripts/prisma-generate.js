// Gera o cliente Prisma sem depender de variáveis de ambiente.
// O "generate" só lê o schema; se DATABASE_URL/DIRECT_URL não existirem (ex.: build sem env),
// usamos valores provisórios — eles NÃO são usados para conectar em nenhum banco.
// Escrito em Node (e não em shell) para funcionar igual em Windows, macOS e Linux.
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const placeholder = 'postgresql://placeholder:placeholder@localhost:5432/placeholder';
const env = { ...process.env };
if (!env.DATABASE_URL) env.DATABASE_URL = placeholder;
if (!env.DIRECT_URL) env.DIRECT_URL = env.DATABASE_URL;

const prismaCli = require.resolve('prisma/build/index.js');
const schema = path.resolve(__dirname, '../../database/prisma/schema.prisma');

const result = spawnSync(process.execPath, [prismaCli, 'generate', '--schema', schema], { stdio: 'inherit', env });
process.exit(result.status === null ? 1 : result.status);
