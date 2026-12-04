import { FormEvent, useEffect, useState } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState, ErrorState, Loading } from '../../components/Feedback';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useApiData } from '../../hooks';
import { api, ApiError } from '../../services/api';
import type { Category } from '../../types';

export default function CategoriesPage() {
  const toast = useToast();
  const { handleUnauthorized } = useAuth();
  const { data, loading, error, rawError, reload } = useApiData(() => api.admin.listCategories(), []);

  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [toDelete, setToDelete] = useState<Category | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (rawError) handleUnauthorized(rawError);
  }, [rawError, handleUnauthorized]);

  const fail = (err: unknown, fallback: string) => {
    if (handleUnauthorized(err)) return;
    toast.error(err instanceof ApiError ? err.message : fallback);
  };

  async function create(event: FormEvent) {
    event.preventDefault();
    setCreating(true);
    try {
      await api.admin.createCategory(newName);
      toast.success('Categoria criada.');
      setNewName('');
      reload();
    } catch (err) {
      fail(err, 'Erro ao criar a categoria.');
    } finally {
      setCreating(false);
    }
  }

  async function rename(category: Category) {
    try {
      await api.admin.updateCategory(category.id, editName);
      toast.success('Categoria renomeada.');
      setEditingId(null);
      reload();
    } catch (err) {
      fail(err, 'Erro ao renomear a categoria.');
    }
  }

  async function confirmDelete() {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await api.admin.deleteCategory(toDelete.id);
      toast.success('Categoria excluída.');
      setToDelete(null);
      reload();
    } catch (err) {
      setToDelete(null);
      fail(err, 'Erro ao excluir a categoria.');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <div className="page-head">
        <h1>Categorias</h1>
      </div>

      <form className="inline-form" onSubmit={create}>
        <label htmlFor="new-category" className="visually-hidden">
          Nome da nova categoria
        </label>
        <input id="new-category" value={newName} maxLength={50} placeholder="Nome da nova categoria" onChange={(e) => setNewName(e.target.value)} />
        <button type="submit" className="btn btn-primary" disabled={creating || !newName.trim()}>
          {creating ? 'Criando…' : 'Adicionar categoria'}
        </button>
      </form>

      {loading && !data && <Loading label="Carregando categorias…" />}
      {error && <ErrorState message={error} onRetry={reload} />}
      {data && data.data.length === 0 && (
        <EmptyState>
          <p>Nenhuma categoria cadastrada. Adicione a primeira acima.</p>
        </EmptyState>
      )}

      {data && data.data.length > 0 && (
        <ul className="list">
          {data.data.map((category) => (
            <li key={category.id} className="list-row">
              {editingId === category.id ? (
                <>
                  <input aria-label={`Novo nome para ${category.name}`} value={editName} maxLength={50} onChange={(e) => setEditName(e.target.value)} />
                  <div className="row-actions">
                    <button type="button" className="btn btn-small btn-primary" onClick={() => rename(category)} disabled={!editName.trim()}>
                      Salvar
                    </button>
                    <button type="button" className="btn btn-small" onClick={() => setEditingId(null)}>
                      Cancelar
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <strong>{category.name}</strong>
                    <span className="muted"> {category.newsCount ?? 0} {category.newsCount === 1 ? 'notícia' : 'notícias'}</span>
                  </div>
                  <div className="row-actions">
                    <button
                      type="button"
                      className="btn btn-small"
                      onClick={() => {
                        setEditingId(category.id);
                        setEditName(category.name);
                      }}
                    >
                      Renomear
                    </button>
                    <button type="button" className="btn btn-small btn-danger-ghost" onClick={() => setToDelete(category)}>
                      Excluir
                    </button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={toDelete !== null}
        title="Excluir categoria?"
        message={toDelete ? `A categoria “${toDelete.name}” será removida. Categorias com notícias não podem ser excluídas.` : ''}
        confirmLabel="Excluir categoria"
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => !deleting && setToDelete(null)}
      />
    </>
  );
}
