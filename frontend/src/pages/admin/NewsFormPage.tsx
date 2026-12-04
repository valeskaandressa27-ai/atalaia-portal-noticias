import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { EmptyState, ErrorState, Loading } from '../../components/Feedback';
import { ImageUpload } from '../../components/ImageUpload';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useApiData } from '../../hooks';
import { api, ApiError } from '../../services/api';
import type { AdminNews } from '../../types';

interface FormState {
  title: string;
  summary: string;
  content: string;
  imageUrl: string;
  categoryId: string;
}

const empty: FormState = { title: '', summary: '', content: '', imageUrl: '', categoryId: '' };

export default function NewsFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const toast = useToast();
  const { handleUnauthorized } = useAuth();

  const [form, setForm] = useState<FormState>(empty);
  const [original, setOriginal] = useState<AdminNews | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const categories = useApiData(() => api.admin.listCategories(), []);
  const loaded = useApiData(async () => (id ? (await api.admin.getNews(id)).data : null), [id]);

  useEffect(() => {
    if (loaded.data) {
      setOriginal(loaded.data);
      setForm({
        title: loaded.data.title,
        summary: loaded.data.summary,
        content: loaded.data.content,
        imageUrl: loaded.data.imageUrl,
        categoryId: String(loaded.data.categoryId),
      });
    }
  }, [loaded.data]);

  useEffect(() => {
    if (categories.rawError) handleUnauthorized(categories.rawError);
    if (loaded.rawError) handleUnauthorized(loaded.rawError);
  }, [categories.rawError, loaded.rawError, handleUnauthorized]);

  const set = (field: keyof FormState) => (value: string) => setForm((current) => ({ ...current, [field]: value }));

  async function save(event: FormEvent | null, publishAfter: boolean) {
    event?.preventDefault();
    setFieldErrors({});

    const clientErrors: Record<string, string> = {};
    if (!form.imageUrl) clientErrors.imageUrl = 'Envie uma imagem de capa.';
    if (!form.categoryId) clientErrors.categoryId = 'Selecione uma categoria.';
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      return;
    }

    setSaving(true);
    try {
      const input = { ...form, categoryId: Number(form.categoryId) };
      let saved = original ? (await api.admin.updateNews(original.id, input)).data : (await api.admin.createNews(input)).data;
      if (publishAfter) saved = (await api.admin.publish(saved.id)).data;
      toast.success(publishAfter ? 'Notícia salva e publicada.' : 'Notícia salva.');
      navigate('/admin');
    } catch (err) {
      if (handleUnauthorized(err)) return;
      if (err instanceof ApiError && err.details?.length) {
        setFieldErrors(Object.fromEntries(err.details.map((d) => [d.field, d.message])));
      }
      toast.error(err instanceof ApiError ? err.message : 'Erro ao salvar a notícia.');
    } finally {
      setSaving(false);
    }
  }

  if (isEdit && loaded.loading && !loaded.data) return <Loading label="Carregando notícia…" />;
  if (isEdit && loaded.rawError instanceof ApiError && (loaded.rawError.status === 404 || loaded.rawError.status === 400)) {
    return (
      <EmptyState>
        <p>Notícia não encontrada.</p>
        <Link to="/admin" className="btn">
          Voltar à lista
        </Link>
      </EmptyState>
    );
  }
  if (loaded.error) return <ErrorState message={loaded.error} onRetry={loaded.reload} />;
  if (categories.error) return <ErrorState message={categories.error} onRetry={categories.reload} />;

  const categoryList = categories.data?.data ?? [];
  const isPublished = original?.status === 'PUBLISHED';

  return (
    <>
      <div className="page-head">
        <h1>{isEdit ? 'Editar notícia' : 'Nova notícia'}</h1>
        {isPublished && <span className="badge badge-published">Publicada</span>}
      </div>

      <form className="form" onSubmit={(e) => save(e, false)} noValidate>
        <div className="field">
          <label htmlFor="title">Título</label>
          <input id="title" value={form.title} maxLength={150} onChange={(e) => set('title')(e.target.value)} aria-invalid={Boolean(fieldErrors.title)} aria-describedby={fieldErrors.title ? 'title-error' : undefined} />
          {fieldErrors.title && <p id="title-error" className="field-error" role="alert">{fieldErrors.title}</p>}
        </div>

        <div className="field">
          <label htmlFor="summary">Resumo</label>
          <textarea id="summary" rows={3} value={form.summary} maxLength={300} onChange={(e) => set('summary')(e.target.value)} aria-invalid={Boolean(fieldErrors.summary)} aria-describedby={fieldErrors.summary ? 'summary-hint summary-error' : 'summary-hint'} />
          <p id="summary-hint" className="hint">Aparece na listagem. Até 300 caracteres ({form.summary.length}/300).</p>
          {fieldErrors.summary && <p id="summary-error" className="field-error" role="alert">{fieldErrors.summary}</p>}
        </div>

        <div className="field">
          <label htmlFor="category">Categoria</label>
          <select id="category" value={form.categoryId} onChange={(e) => set('categoryId')(e.target.value)} aria-invalid={Boolean(fieldErrors.categoryId)} aria-describedby={fieldErrors.categoryId ? 'category-error' : undefined}>
            <option value="">Selecione…</option>
            {categoryList.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
          {categoryList.length === 0 && !categories.loading && (
            <p className="hint">
              Nenhuma categoria cadastrada. <Link to="/admin/categorias">Crie uma categoria</Link> primeiro.
            </p>
          )}
          {fieldErrors.categoryId && <p id="category-error" className="field-error" role="alert">{fieldErrors.categoryId}</p>}
        </div>

        <ImageUpload value={form.imageUrl} onChange={set('imageUrl')} error={fieldErrors.imageUrl} />

        <div className="field">
          <label htmlFor="content">Conteúdo</label>
          <textarea id="content" rows={14} value={form.content} onChange={(e) => set('content')(e.target.value)} aria-invalid={Boolean(fieldErrors.content)} aria-describedby={fieldErrors.content ? 'content-hint content-error' : 'content-hint'} />
          <p id="content-hint" className="hint">Texto simples. Separe os parágrafos com uma linha em branco. HTML é removido automaticamente.</p>
          {fieldErrors.content && <p id="content-error" className="field-error" role="alert">{fieldErrors.content}</p>}
        </div>

        <div className="form-actions">
          <Link to="/admin" className="btn">
            Cancelar
          </Link>
          <button type="submit" className="btn" disabled={saving}>
            {saving ? 'Salvando…' : 'Salvar'}
          </button>
          {!isPublished && (
            <button type="button" className="btn btn-primary" disabled={saving} onClick={() => save(null, true)}>
              Salvar e publicar
            </button>
          )}
        </div>
      </form>
    </>
  );
}
