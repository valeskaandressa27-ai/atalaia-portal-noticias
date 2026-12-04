import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState, ErrorState, Loading } from '../../components/Feedback';
import { Pagination } from '../../components/Pagination';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatDateTime } from '../../format';
import { useApiData } from '../../hooks';
import { api, ApiError } from '../../services/api';
import type { AdminNews, NewsStatus } from '../../types';

export default function NewsListPage() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<NewsStatus | ''>('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [toDelete, setToDelete] = useState<AdminNews | null>(null);
  const [deleting, setDeleting] = useState(false);
  const toast = useToast();
  const { handleUnauthorized } = useAuth();

  const { data, loading, error, rawError, reload } = useApiData(
    () => api.admin.listNews({ page, status: status || undefined }),
    [page, status],
  );

  useEffect(() => {
    if (rawError) handleUnauthorized(rawError);
  }, [rawError, handleUnauthorized]);

  const fail = (err: unknown, fallback: string) => {
    if (handleUnauthorized(err)) return;
    toast.error(err instanceof ApiError ? err.message : fallback);
  };

  async function togglePublish(news: AdminNews) {
    setBusyId(news.id);
    try {
      if (news.status === 'PUBLISHED') {
        await api.admin.unpublish(news.id);
        toast.success('Notícia despublicada.');
      } else {
        await api.admin.publish(news.id);
        toast.success('Notícia publicada.');
      }
      reload();
    } catch (err) {
      fail(err, 'Não foi possível alterar a publicação.');
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDelete() {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await api.admin.deleteNews(toDelete.id);
      toast.success('Notícia excluída.');
      setToDelete(null);
      if (data && data.data.length === 1 && page > 1) setPage(page - 1);
      else reload();
    } catch (err) {
      fail(err, 'Erro ao excluir a notícia.');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <div className="page-head">
        <h1>Notícias</h1>
        <div className="page-head-actions">
          <label className="inline-field">
            <span>Status</span>
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as NewsStatus | '');
                setPage(1);
              }}
            >
              <option value="">Todas</option>
              <option value="PUBLISHED">Publicadas</option>
              <option value="DRAFT">Rascunhos</option>
            </select>
          </label>
          <Link to="/admin/noticias/nova" className="btn btn-primary">
            Nova notícia
          </Link>
        </div>
      </div>

      {loading && !data && <Loading label="Carregando notícias…" />}
      {error && <ErrorState message={error} onRetry={reload} />}

      {data && data.data.length === 0 && (
        <EmptyState>
          <p>Nenhuma notícia por aqui ainda.</p>
          <Link to="/admin/noticias/nova" className="btn btn-primary">
            Escrever a primeira notícia
          </Link>
        </EmptyState>
      )}

      {data && data.data.length > 0 && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Título</th>
                <th>Categoria</th>
                <th>Status</th>
                <th>Atualizada em</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {data.data.map((news) => (
                <tr key={news.id}>
                  <td className="cell-title">{news.title}</td>
                  <td>{news.category.name}</td>
                  <td>
                    <span className={news.status === 'PUBLISHED' ? 'badge badge-published' : 'badge badge-draft'}>
                      {news.status === 'PUBLISHED' ? 'Publicada' : 'Rascunho'}
                    </span>
                  </td>
                  <td>{formatDateTime(news.updatedAt)}</td>
                  <td>
                    <div className="row-actions">
                      <Link to={`/admin/noticias/${news.id}`} className="btn btn-small">
                        Editar
                      </Link>
                      <button type="button" className="btn btn-small" disabled={busyId === news.id} onClick={() => togglePublish(news)}>
                        {news.status === 'PUBLISHED' ? 'Despublicar' : 'Publicar'}
                      </button>
                      <button type="button" className="btn btn-small btn-danger-ghost" onClick={() => setToDelete(news)}>
                        Excluir
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data && <Pagination page={data.meta.page} totalPages={data.meta.totalPages} onChange={setPage} />}

      <ConfirmDialog
        open={toDelete !== null}
        title="Excluir notícia?"
        message={toDelete ? `“${toDelete.title}” será removida de forma permanente.` : ''}
        confirmLabel="Excluir notícia"
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => !deleting && setToDelete(null)}
      />
    </>
  );
}
