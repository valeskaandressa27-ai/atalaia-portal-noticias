// Configuração do Prisma CLI (Prisma 7). Usada por generate, migrate e seed.
// O cliente em runtime NÃO lê este arquivo: ele conecta por backend/src/lib/prisma.ts com o driver adapter pg.
import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: '../database/prisma/schema.prisma',
  migrations: {
    path: '../database/prisma/migrations',
    seed: 'tsx ../database/prisma/seed.ts',
  },
  datasource: {
    // Migrations usam a conexão direta do Neon (sem pooler). Fora do Neon, cai para DATABASE_URL.
    // Pode ficar indefinido: "prisma generate" não conecta ao banco; "migrate" exige a URL e avisa se faltar.
    url: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL,
  },
});
