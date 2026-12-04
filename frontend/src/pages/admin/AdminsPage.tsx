import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ApiError, api } from '../../services/api';
import type { AdminUser } from '../../types';

export default function AdminsPage() {
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const loadAdmins = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api.admin.listAdmins();
      setAdmins(result.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível carregar os administradores.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadAdmins(); }, [loadAdmins]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setMessage('');
    if (password !== confirmation) {
      setError('As senhas não conferem.');
      return;
    }
    setSubmitting(true);
    try {
      await api.admin.createAdmin({ name, email, password });
      setName('');
      setEmail('');
      setPassword('');
      setConfirmation('');
      setMessage('Novo administrador cadastrado com sucesso.');
      await loadAdmins();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível cadastrar. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Administradores</h1>
          <p className="muted">Cadastre pessoas autorizadas a gerenciar o portal.</p>
        </div>
      </div>

      <form className="form" onSubmit={handleSubmit} noValidate>
        <h2 style={{ marginBottom: '1rem' }}>Novo administrador</h2>
        <div className="field">
          <label htmlFor="admin-name">Nome</label>
          <input id="admin-name" value={name} onChange={e => setName(e.target.value)} autoComplete="name" required maxLength={80} />
        </div>
        <div className="field">
          <label htmlFor="admin-email">E-mail</label>
          <input id="admin-email" type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" required maxLength={254} />
        </div>
        <div className="field">
          <label htmlFor="admin-password">Senha inicial</label>
          <input id="admin-password" type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password" required minLength={12} maxLength={128} />
          <p className="hint">Mínimo de 12 caracteres, incluindo pelo menos uma letra e um número.</p>
        </div>
        <div className="field">
          <label htmlFor="admin-confirmation">Confirmar senha</label>
          <input id="admin-confirmation" type="password" value={confirmation} onChange={e => setConfirmation(e.target.value)} autoComplete="new-password" required />
        </div>
        {error && <p className="field-error" role="alert" style={{ marginBottom: '1rem' }}>{error}</p>}
        {message && <p className="hint" role="status" style={{ marginBottom: '1rem' }}>{message}</p>}
        <div className="form-actions">
          <button className="btn btn-primary" type="submit" disabled={submitting}>
            {submitting ? 'Cadastrando…' : 'Cadastrar administrador'}
          </button>
        </div>
      </form>

      <section style={{ marginTop: '2rem' }}>
        <h2 style={{ marginBottom: '1rem' }}>Contas com acesso ao painel</h2>
        {loading ? <p className="muted">Carregando…</p> : admins.length === 0 ? <p className="muted">Nenhum administrador encontrado.</p> : (
          <ul className="list">
            {admins.map(admin => (
              <li className="list-row" key={admin.id}>
                <div>
                  <strong>{admin.name}</strong>
                  <p className="hint">{admin.email}</p>
                </div>
                <span className="hint">{new Date(admin.createdAt).toLocaleDateString('pt-BR')}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
