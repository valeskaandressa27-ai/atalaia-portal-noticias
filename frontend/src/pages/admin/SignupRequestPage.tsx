import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { BrandMark } from '../../components/Brand';
import { ApiError, api } from '../../services/api';

export default function SignupRequestPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (password !== confirmation) { setError('As senhas não conferem.'); return; }
    setSubmitting(true);
    try {
      await api.requestSignup({ name, email, password });
      setSent(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível enviar a solicitação. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-card">
        <div className="login-brand"><BrandMark size={36} /><h1>Solicitar acesso</h1></div>
        {sent ? (
          <>
            <p className="hint" role="status">Sua solicitação foi recebida para análise. O acesso só será liberado depois da aprovação de um administrador.</p>
            <Link to="/admin/login" className="btn btn-primary" style={{ display: 'block', textAlign: 'center' }}>Voltar ao login</Link>
          </>
        ) : (
          <form onSubmit={handleSubmit} noValidate>
            <p className="hint">Preencha os dados. Um administrador atual precisará aprovar sua solicitação antes de você entrar no painel.</p>
            <div className="field"><label htmlFor="signup-name">Nome</label><input id="signup-name" value={name} onChange={e => setName(e.target.value)} autoComplete="name" required maxLength={80} /></div>
            <div className="field"><label htmlFor="signup-email">E-mail</label><input id="signup-email" type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" required maxLength={254} /></div>
            <div className="field"><label htmlFor="signup-password">Senha</label><input id="signup-password" type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password" required minLength={12} maxLength={128} /><p className="hint">Mínimo de 12 caracteres, com pelo menos uma letra e um número.</p></div>
            <div className="field"><label htmlFor="signup-confirm">Confirmar senha</label><input id="signup-confirm" type="password" value={confirmation} onChange={e => setConfirmation(e.target.value)} autoComplete="new-password" required /></div>
            {error && <p className="field-error" role="alert">{error}</p>}
            <button type="submit" className="btn btn-primary" disabled={submitting}>{submitting ? 'Enviando…' : 'Enviar solicitação'}</button>
          </form>
        )}
        <Link to="/admin/login" className="login-back">Voltar ao login</Link>
      </section>
    </main>
  );
}
