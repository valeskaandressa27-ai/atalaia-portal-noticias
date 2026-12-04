import { AppError } from '../lib/errors';
import { slugify } from '../lib/text';
import { categoryRepository } from '../repositories/categoryRepository';

function toSlug(name: string): string {
  const slug = slugify(name);
  if (!slug) throw new AppError(400, 'VALIDATION_ERROR', 'Nome de categoria inválido.', [{ field: 'name', message: 'Use letras ou números no nome.' }]);
  return slug;
}

export const categoryService = {
  async list() {
    const categories = await categoryRepository.list();
    return categories.map(({ _count, ...category }) => ({ ...category, newsCount: _count.news }));
  },

  create: (name: string) => categoryRepository.create(name, toSlug(name)),

  async update(id: number, name: string) {
    if (!(await categoryRepository.findById(id))) {
      throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Categoria não encontrada.');
    }
    return categoryRepository.update(id, name, toSlug(name));
  },

  async remove(id: number) {
    if (!(await categoryRepository.findById(id))) {
      throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Categoria não encontrada.');
    }
    if ((await categoryRepository.countNews(id)) > 0) {
      throw new AppError(409, 'CATEGORY_IN_USE', 'Não é possível excluir: existem notícias nesta categoria.');
    }
    await categoryRepository.remove(id);
  },
};
