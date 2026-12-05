export interface Category {
  id: number;
  name: string;
  slug: string;
  newsCount?: number;
}

export interface NewsListItem {
  id: number;
  title: string;
  summary: string;
  imageUrl: string;
  publishedAt: string | null;
  category: Category;
}

export interface NewsDetail extends NewsListItem {
  content: string;
}

export type NewsStatus = 'DRAFT' | 'PUBLISHED';

export interface AdminNews extends NewsDetail {
  status: NewsStatus;
  categoryId: number;
  createdAt: string;
  updatedAt: string;
}

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface Paginated<T> {
  data: T[];
  meta: PageMeta;
}

export interface NewsInput {
  title: string;
  summary: string;
  content: string;
  imageUrl: string;
  categoryId: number;
}

export interface Admin {
  id: number;
  name: string;
  email: string;
}

export interface AdminUser extends Admin {
  createdAt: string;
  /** Primeiro administrador (configuração inicial): não pode ser removido. */
  isOwner?: boolean;
}
