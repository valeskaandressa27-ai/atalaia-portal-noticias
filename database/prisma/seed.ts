// Cria as categorias iniciais (idempotente: pode rodar várias vezes).
// Uso: npm run db:seed
import 'dotenv/config';
import { PrismaClient } from '../../backend/src/generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

const categories = [
  { name: 'Política', slug: 'politica' },
  { name: 'Economia', slug: 'economia' },
  { name: 'Tecnologia', slug: 'tecnologia' },
  { name: 'Esportes', slug: 'esportes' },
  { name: 'Cultura', slug: 'cultura' },
];

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL não definida (veja .env.example).');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    for (const category of categories) {
      await prisma.category.upsert({
        where: { slug: category.slug },
        update: {},
        create: category,
      });
    }
    console.log(`Categorias garantidas: ${categories.map((c) => c.name).join(', ')}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('Falha ao executar o seed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
