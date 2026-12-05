import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useAuth } from '../../context/AuthContext';
import { ApiError, api } from '../../services/api';
import type { AdminUser } from '../../types';

type SignupRequest = { id: number; name: string; email: string; createdAt: string };

export default function AdminsPage() {
  const { admin: currentAdmin } = useAuth();
  const [toRemove, setToRemove] = useState<AdminUser | null>(null);
  const [removing, setRemoving] = useState(false);
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [requests, setRequests] = useState<SignupRequest[]>([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [adminResult, requestResult] = await Promise.all([api.admin.listAdmins(), api.admin.listSignupRequests()]);
      setAdmins(adminResult.data);
      setRequests(requestResult.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível carregar os administradores.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadData(); }, [loadData]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setMessage('');
    if (password !== confirmation) { setError('As senhas não conferem.'); return; }
    setSubmitting(true);
    try {
      await api.admin.createAdmin({ name, email, password });
      setName(''); setEmail(''); setPassword(''); setConfirmation('');
      setMessage('Novo administrador cadastrado com sucesso.');
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível cadastrar. Tente novamente.');
    } finally { setSubmitting(false); }
  }

  async function approve(id: number) {
    setError(''); setMessage('');
    try {
      await api.admin.approveSignupRequest(id);
      setMessage('Solicitação aprovada. A pessoa já pode entrar com a senha escolhida no cadastro.');
      await loadData();
    } catch (err) { setError(err instanceof ApiError ? err.message : 'Não foi possível aprovar a solicitação.'); }
  }

  async function reject(id: number) {
    setError(''); setMessage('');
    try {
      await api.admin.rejectSignupRequest(id);
      setMessage('Solicitação recusada.');
      await loadData();
    } catch (err) { setError(err instanceof ApiError ? err.message : 'Não foi possível recusar a solicitação.'); }
  }

  async function confirmRemove() {
    if (!toRemove) return;
    setError(''); setMessage('');
    setRemoving(true);
    try {
      await api.admin.removeAdmin(toRemove.id);
      setMessage(`Acesso de ${toRemove.name} removido. As sessões abertas dessa conta foram encerradas.`);
      setToRemove(null);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível remover o administrador.');
      setToRemove(null);
    } finally { setRemoving(false); }
  }

  return (
    <>
      <div className="page-head"><div><h1>Administradores</h1><p className="muted">Gerencie quem pode acessar o painel do Atalaia.</p></div></div>
      {error && <p className="field-error" role="alert" style={{ marginBottom: '1rem' }}>{error}</p>}
      {message && <p className="hint" role="status" style={{ marginBottom: '1rem' }}>{message}</p>}

      <section className="form">
        <h2 style={{ marginBottom: '1rem' }}>Solicitações de cadastro</h2>
        {loading ? <p className="muted">Carregando…</p> : requests.length === 0 ? <p className="muted">Nenhuma solicitação pendente.</p> : (
          <ul className="list">{requests.map(request => (
            <li className="list-row" key={request.id}>
              <div><strong>{request.name}</strong><p className="hint">{request.email} · {new Date(request.createdAt).toLocaleDateString('pt-BR')}</p></div>
              <div className="form-actions">
                <button className="btn btn-primary" type="button" onClick={() => void approve(request.id)}>Aprovar</button>
                <button className="btn" type="button" onClick={() => void reject(request.id)}>Recusar</button>
              </div>
            </li>
          ))}</ul>
        )}
      </section>

      <form className="form" onSubmit={handleSubmit} noValidate style={{ marginTop: '2rem' }}>
        <h2 style={{ marginBottom: '1rem' }}>Cadastrar administrador diretamente</h2>
        <div className="field"><label htmlFor="admin-name">Nome</label><input id="admin-name" value={name} onChange={e => setName(e.target.value)} autoComplete="name" required maxLength={80} /></div>
        <div className="field"><label htmlFor="admin-email">E-mail</label><input id="admin-email" type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" required maxLength={254} /></div>
        <div className="field"><label htmlFor="admin-password">Senha inicial</label><input id="admin-password" type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password" required minLength={12} maxLength={128} /><p className="hint">Mínimo de 12 caracteres, incluindo pelo menos uma letra e um número.</p></div>
        <div className="field"><label htmlFor="admin-confirmation">Confirmar senha</label><input id="admin-confirmation" type="password" value={confirmation} onChange={e => setConfirmation(e.target.value)} autoComplete="new-password" required /></div>
        <div className="form-actions"><button className="btn btn-primary" type="submit" disabled={submitting}>{submitting ? 'Cadastrando…' : 'Cadastrar administrador'}</button></div>
      </form>

      <section style={{ marginTop: '2rem' }}>
        <h2 style={{ marginBottom: '1rem' }}>Contas com acesso ao painel</h2>
        {loading ? <p className="muted">Carregando…</p> : admins.length === 0 ? <p className="muted">Nenhum administrador encontrado.</p> : (
          <ul className="list">{admins.map(admin => (
            <li className="list-row" key={admin.id}>
              <div><strong>{admin.name}</strong><p className="hint">{admin.isOwner ? 'Primeiro administrador · ' : ''}{admin.email} · desde {new Date(admin.createdAt).toLocaleDateString('pt-BR')}</p></div>
              {admin.id === currentAdmin?.id ? <span className="hint">Você</span>
                : admin.isOwner ? <span className="hint">Protegido</span>
                : admins.length > 1 && (
                  <button type="button" className="btn btn-small btn-danger-ghost" onClick={() => setToRemove(admin)}>Remover acesso</button>
                )}
            </li>
          ))}</ul>
        )}
      </section>

      <ConfirmDialog
        open={toRemove !== null}
        title="Remover administrador?"
        message={toRemove ? `${toRemove.name} (${toRemove.email}) perderá o acesso ao painel imediatamente, inclusive em sessões já abertas. As notícias e categorias não são alteradas.` : ''}
        confirmLabel="Remover acesso"
        busy={removing}
        onConfirm={confirmRemove}
        onCancel={() => !removing && setToRemove(null)}
      />
    </>
  );
}
