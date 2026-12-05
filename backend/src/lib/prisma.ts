// Cliente Prisma único. Usa o driver adapter "pg" (sem binário nativo), adequado ao ambiente serverless.
// Em runtime a conexão usa DATABASE_URL (no Neon: a URL com pooler).
import { PrismaClient } from '../generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { config } from '../config';

export const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: config.DATABASE_URL, max: 5 }),
});
