import type { Admin, AdminUser, AdminNews, Category, NewsDetail, NewsInput, NewsListItem, NewsStatus, Paginated } from '../types';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: { field: string; message: string }[],
  ) {
    super(message);
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  json?: unknown;
  formData?: FormData;
}

/**
 * Único ponto de comunicação com a API REST.
 * - credentials 'same-origin': o navegador envia o cookie HttpOnly de sessão automaticamente;
 *   o JavaScript nunca vê nem guarda o token.
 * - X-Requested-With: cabeçalho exigido pelo backend nas requisições que alteram dados (proteção CSRF).
 */
async function request<T>(path: string, { method = 'GET', json, formData }: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  let body: BodyInit | undefined;
  if (method !== 'GET') headers['X-Requested-With'] = 'XMLHttpRequest';
  if (json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (formData) {
    body = formData;
  }

  let response: Response;
  try {
    response = await fetch(`/api${path}`, { method, headers, body, credentials: 'same-origin' });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Não foi possível se comunicar com a API. Verifique sua conexão e tente novamente.');
  }

  if (response.status === 204) return undefined as T;

  let payload: { error?: { code?: string; message?: string; details?: { field: string; message: string }[] } } | null = null;
  try {
    payload = await response.json();
  } catch {
    // resposta sem JSON
  }

  if (!response.ok) {
    throw new ApiError(
      response.status,
      payload?.error?.code ?? 'UNKNOWN',
      payload?.error?.message ?? 'Erro inesperado ao comunicar com a API.',
      payload?.error?.details,
    );
  }
  return payload as T;
}

const query = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== '') search.set(key, String(value));
  });
  const text = search.toString();
  return text ? `?${text}` : '';
};

export const api = {
  // ---------- público ----------
  listNews: (params: { page: number; category?: string }) =>
    request<Paginated<NewsListItem>>(`/news${query({ page: params.page, pageSize: 9, category: params.category })}`),
  getNews: (id: string) => request<{ data: NewsDetail }>(`/news/${encodeURIComponent(id)}`),
  listCategories: () => request<{ data: Category[] }>('/categories'),

  // ---------- autenticação ----------
  setupStatus: () => request<{ needsSetup: boolean }>('/auth/setup-status'),
  setupAdmin: (email: string, password: string) => request<{ admin: Admin }>('/auth/setup', { method: 'POST', json: { email, password } }),
  login: (email: string, password: string) => request<{ admin: Admin }>('/auth/login', { method: 'POST', json: { email, password } }),
  requestSignup: (input: { name: string; email: string; password: string }) => request<{ message: string }>('/auth/signup-request', { method: 'POST', json: input }),
  requestPasswordReset: (email: string) => request<{ message: string }>('/auth/password/forgot', { method: 'POST', json: { email } }),
  validatePasswordReset: (token: string) => request<{ valid: boolean }>('/auth/password/validate', { method: 'POST', json: { token } }),
  resetPassword: (token: string, password: string) => request<{ message: string }>('/auth/password/reset', { method: 'POST', json: { token, password } }),
  logout: () => request<void>('/auth/logout', { method: 'POST' }),
  me: () => request<{ admin: Admin }>('/auth/me'),

  // ---------- administrativo ----------
  admin: {
    listAdmins: () => request<{ data: AdminUser[] }>('/admin/admins'),
    listSignupRequests: () => request<{ data: { id: number; name: string; email: string; createdAt: string }[] }>('/admin/signup-requests'),
    approveSignupRequest: (id: number) => request<{ data: AdminUser }>(`/admin/signup-requests/${id}/approve`, { method: 'POST', json: {} }),
    rejectSignupRequest: (id: number) => request<void>(`/admin/signup-requests/${id}`, { method: 'DELETE' }),
    createAdmin: (input: { name: string; email: string; password: string }) => request<{ data: AdminUser }>('/admin/admins', { method: 'POST', json: input }),
    removeAdmin: (id: number) => request<void>(`/admin/admins/${id}`, { method: 'DELETE' }),
    listNews: (params: { page: number; status?: NewsStatus }) =>
      request<Paginated<AdminNews>>(`/admin/news${query({ page: params.page, pageSize: 10, status: params.status })}`),
    getNews: (id: string) => request<{ data: AdminNews }>(`/admin/news/${encodeURIComponent(id)}`),
    createNews: (input: NewsInput) => request<{ data: AdminNews }>('/admin/news', { method: 'POST', json: input }),
    updateNews: (id: number, input: NewsInput) => request<{ data: AdminNews }>(`/admin/news/${id}`, { method: 'PUT', json: input }),
    deleteNews: (id: number) => request<void>(`/admin/news/${id}`, { method: 'DELETE' }),
    publish: (id: number) => request<{ data: AdminNews }>(`/admin/news/${id}/publish`, { method: 'PATCH' }),
    unpublish: (id: number) => request<{ data: AdminNews }>(`/admin/news/${id}/unpublish`, { method: 'PATCH' }),
    listCategories: () => request<{ data: Category[] }>('/admin/categories'),
    createCategory: (name: string) => request<{ data: Category }>('/admin/categories', { method: 'POST', json: { name } }),
    updateCategory: (id: number, name: string) => request<{ data: Category }>(`/admin/categories/${id}`, { method: 'PUT', json: { name } }),
    deleteCategory: (id: number) => request<void>(`/admin/categories/${id}`, { method: 'DELETE' }),
    uploadImage: (file: File) => {
      const formData = new FormData();
      formData.append('image', file);
      return request<{ data: { url: string } }>('/admin/uploads', { method: 'POST', formData });
    },
  },
};
