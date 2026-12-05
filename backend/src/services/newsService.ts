import type { NewsStatus } from '../generated/prisma/client';
import { AppError } from '../lib/errors';
import { categoryRepository } from '../repositories/categoryRepository';
import { NewsData, newsRepository } from '../repositories/newsRepository';

const notFound = () => new AppError(404, 'NEWS_NOT_FOUND', 'Notícia não encontrada.');

function paginated<T>(items: T[], total: number, page: number, pageSize: number) {
  return { data: items, meta: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) } };
}

async function assertCategoryExists(categoryId: number) {
  if (!(await categoryRepository.findById(categoryId))) {
    throw new AppError(400, 'INVALID_CATEGORY', 'A categoria selecionada não existe.', [
      { field: 'categoryId', message: 'Selecione uma categoria existente.' },
    ]);
  }
}

export const newsService = {
  // ---------- público ----------
  async listPublished(opts: { page: number; pageSize: number; categorySlug?: string }) {
    const { items, total } = await newsRepository.listPublished(opts);
    return paginated(items, total, opts.page, opts.pageSize);
  },

  async getPublished(id: number) {
    const news = await newsRepository.findPublishedById(id);
    if (!news) throw notFound(); // rascunho também responde 404: visitante não descobre que ele existe
    return news;
  },

  // ---------- administrativo ----------
  async listAll(opts: { page: number; pageSize: number; status?: NewsStatus }) {
    const { items, total } = await newsRepository.listAll(opts);
    return paginated(items, total, opts.page, opts.pageSize);
  },

  async getById(id: number) {
    const news = await newsRepository.findById(id);
    if (!news) throw notFound();
    return news;
  },

  async create(data: NewsData) {
    await assertCategoryExists(data.categoryId);
    return newsRepository.create(data); // sempre nasce como rascunho (default do banco)
  },

  async update(id: number, data: NewsData) {
    await this.getById(id);
    await assertCategoryExists(data.categoryId);
    return newsRepository.update(id, data);
  },

  async remove(id: number) {
    await this.getById(id);
    await newsRepository.remove(id);
  },

  async publish(id: number) {
    const current = await this.getById(id);
    if (current.status === 'PUBLISHED') return current; // idempotente
    return newsRepository.setStatus(id, 'PUBLISHED', new Date());
  },

  async unpublish(id: number) {
    const current = await this.getById(id);
    if (current.status === 'DRAFT') return current;
    return newsRepository.setStatus(id, 'DRAFT', null);
  },
};
