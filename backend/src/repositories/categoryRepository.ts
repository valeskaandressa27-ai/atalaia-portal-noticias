import { prisma } from '../lib/prisma';

export const categoryRepository = {
  list: () =>
    prisma.category.findMany({
      orderBy: { name: 'asc' },
      select: { id: true, name: true, slug: true, _count: { select: { news: true } } },
    }),

  findById: (id: number) => prisma.category.findUnique({ where: { id } }),

  create: (name: string, slug: string) =>
    prisma.category.create({ data: { name, slug }, select: { id: true, name: true, slug: true } }),

  update: (id: number, name: string, slug: string) =>
    prisma.category.update({ where: { id }, data: { name, slug }, select: { id: true, name: true, slug: true } }),

  countNews: (id: number) => prisma.news.count({ where: { categoryId: id } }),

  remove: (id: number) => prisma.category.delete({ where: { id } }),
};
