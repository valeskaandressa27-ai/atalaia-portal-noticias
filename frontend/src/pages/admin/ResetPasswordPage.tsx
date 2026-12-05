import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { BrandMark } from '../../components/Brand';
import { ApiError, api } from '../../services/api';

export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') ?? '';
  const [valid, setValid] = useState<boolean | null>(null);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    if (!token) { setValid(false); return; }
    api.validatePasswordReset(token)
      .then(result => { if (active) setValid(result.valid); })
      .catch(() => { if (active) setValid(false); });
    return () => { active = false; };
  }, [token]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (password !== confirmation) { setError('As senhas não conferem.'); return; }
    setSubmitting(true);
    try {
      await api.resetPassword(token, password);
      navigate('/admin/login', { replace: true, state: { message: 'Senha redefinida. Entre com sua nova senha.' } });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível redefinir a senha. Solicite um novo link.');
      setValid(false);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <form className="login-card" onSubmit={handleSubmit} noValidate>
        <div className="login-brand"><BrandMark size={36} /><h1>Nova senha</h1></div>
        {valid === null && <p className="hint">Verificando link de recuperação…</p>}
        {valid === false && <><p className="field-error" role="alert">Este link expirou, já foi utilizado ou é inválido.</p><Link to="/admin/forgot-password" className="login-back">Solicitar novo link</Link></>}
        {valid && <>
          <div className="field">
            <label htmlFor="password">Nova senha</label>
            <input id="password" type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} required minLength={12} />
            <p className="hint">Mínimo de 12 caracteres, incluindo letras e números.</p>
          </div>
          <div className="field">
            <label htmlFor="confirmation">Confirmar nova senha</label>
            <input id="confirmation" type="password" autoComplete="new-password" value={confirmation} onChange={e => setConfirmation(e.target.value)} required />
          </div>
          {error && <p className="field-error" role="alert">{error}</p>}
          <button type="submit" className="btn btn-primary" disabled={submitting}>{submitting ? 'Salvando…' : 'Salvar nova senha'}</button>
        </>}
        <Link to="/admin/login" className="login-back">Voltar ao login</Link>
      </form>
    </main>
  );
}
