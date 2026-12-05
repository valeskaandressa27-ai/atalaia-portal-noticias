import type { NewsStatus, Prisma } from '../generated/prisma/client';
import { prisma } from '../lib/prisma';

const category = { select: { id: true, name: true, slug: true } } as const;

// Campos que o público pode ver (nunca expõe status de rascunho, datas internas etc.).
const listSelect = {
  id: true,
  title: true,
  summary: true,
  imageUrl: true,
  publishedAt: true,
  category,
} satisfies Prisma.NewsSelect;

const detailSelect = { ...listSelect, content: true } satisfies Prisma.NewsSelect;

const adminSelect = {
  ...detailSelect,
  status: true,
  categoryId: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.NewsSelect;

export interface NewsData {
  title: string;
  summary: string;
  content: string;
  imageUrl: string;
  categoryId: number;
}

export const newsRepository = {
  async listPublished(opts: { page: number; pageSize: number; categorySlug?: string }) {
    const where: Prisma.NewsWhereInput = {
      status: 'PUBLISHED',
      ...(opts.categorySlug ? { category: { slug: opts.categorySlug } } : {}),
    };
    const [items, total] = await prisma.$transaction([
      prisma.news.findMany({
        where,
        select: listSelect,
        orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
        skip: (opts.page - 1) * opts.pageSize,
        take: opts.pageSize,
      }),
      prisma.news.count({ where }),
    ]);
    return { items, total };
  },

  findPublishedById: (id: number) =>
    prisma.news.findFirst({ where: { id, status: 'PUBLISHED' }, select: detailSelect }),

  async listAll(opts: { page: number; pageSize: number; status?: NewsStatus }) {
    const where: Prisma.NewsWhereInput = opts.status ? { status: opts.status } : {};
    const [items, total] = await prisma.$transaction([
      prisma.news.findMany({
        where,
        select: adminSelect,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        skip: (opts.page - 1) * opts.pageSize,
        take: opts.pageSize,
      }),
      prisma.news.count({ where }),
    ]);
    return { items, total };
  },

  findById: (id: number) => prisma.news.findUnique({ where: { id }, select: adminSelect }),

  create: (data: NewsData) => prisma.news.create({ data, select: adminSelect }),

  update: (id: number, data: NewsData) => prisma.news.update({ where: { id }, data, select: adminSelect }),

  setStatus: (id: number, status: NewsStatus, publishedAt: Date | null) =>
    prisma.news.update({ where: { id }, data: { status, publishedAt }, select: adminSelect }),

  remove: (id: number) => prisma.news.delete({ where: { id } }),
};
