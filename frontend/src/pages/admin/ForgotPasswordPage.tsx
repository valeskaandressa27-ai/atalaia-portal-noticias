import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { BrandMark } from '../../components/Brand';
import { ApiError, api } from '../../services/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setMessage('');
    setSubmitting(true);
    try {
      const result = await api.requestPasswordReset(email);
      setMessage(result.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível solicitar a recuperação. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <form className="login-card" onSubmit={handleSubmit} noValidate>
        <div className="login-brand"><BrandMark size={36} /><h1>Esqueci minha senha</h1></div>
        <p className="hint">Informe o e-mail da sua conta administrativa. Se estiver cadastrado, enviaremos um link de recuperação.</p>
        <div className="field">
          <label htmlFor="email">E-mail</label>
          <input id="email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required />
        </div>
        {error && <p className="field-error" role="alert">{error}</p>}
        {message && <p className="hint" role="status">{message}</p>}
        <button type="submit" className="btn btn-primary" disabled={submitting}>{submitting ? 'Enviando…' : 'Enviar link de recuperação'}</button>
        <Link to="/admin/login" className="login-back">Voltar ao login</Link>
      </form>
    </main>
  );
}
