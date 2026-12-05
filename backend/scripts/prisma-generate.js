// Gera o Prisma Client (Prisma 7) a partir de backend/prisma.config.ts.
// "prisma generate" não conecta ao banco e não precisa de variáveis de ambiente.
// Escrito em Node para funcionar igual em Windows, macOS e Linux.
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const prismaCli = require.resolve('prisma/build/index.js');
const configPath = path.resolve(__dirname, '../prisma.config.ts');

const result = spawnSync(process.execPath, [prismaCli, 'generate', '--config', configPath], {
  stdio: 'inherit',
  cwd: path.resolve(__dirname, '..'),
});
process.exit(result.status === null ? 1 : result.status);
