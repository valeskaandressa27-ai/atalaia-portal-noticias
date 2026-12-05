import { FormEvent, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { BrandMark } from '../../components/Brand';
import { Loading } from '../../components/Feedback';
import { useAuth } from '../../context/AuthContext';
import { api, ApiError } from '../../services/api';

export default function LoginPage() {
  const { status, login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [checkingSetup, setCheckingSetup] = useState(true);
  const [setupMode, setSetupMode] = useState(false);

  useEffect(() => {
    let active = true;
    api.setupStatus()
      .then(({ needsSetup: value }) => { if (active) setNeedsSetup(value); })
      .catch(() => { if (active) setError('Não foi possível verificar a configuração inicial. Atualize a página e tente novamente.'); })
      .finally(() => { if (active) setCheckingSetup(false); });
    return () => { active = false; };
  }, []);

  if (status === 'loading' || checkingSetup) return <Loading label="Verificando acesso…" />;
  if (status === 'authenticated') return <Navigate to="/admin" replace />;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Informe o e-mail e a senha.');
      return;
    }
    if (setupMode && password !== confirmation) {
      setError('As senhas não conferem.');
      return;
    }
    setSubmitting(true);
    try {
      if (setupMode) {
        await api.setupAdmin(email, password);
        await login(email, password);
      } else {
        await login(email, password);
      }
      navigate('/admin', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível concluir. Tente novamente.');
      if (err instanceof ApiError && err.code === 'SETUP_ALREADY_COMPLETED') {
        setNeedsSetup(false);
        setSetupMode(false);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <form className="login-card" onSubmit={handleSubmit} noValidate>
        <div className="login-brand">
          <BrandMark size={36} />
          <h1>{setupMode ? 'Criar administrador' : 'Entrar no painel'}</h1>
        </div>
        {setupMode && <p className="hint">Crie o primeiro acesso administrativo do Atalaia. Esta opção será bloqueada após a criação da conta.</p>}
        <div className="field">
          <label htmlFor="email">E-mail</label>
          <input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={Boolean(error)} aria-describedby={error ? 'login-error' : undefined} />
        </div>
        <div className="field">
          <label htmlFor="password">Senha</label>
          <input id="password" type="password" autoComplete={setupMode ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={Boolean(error)} aria-describedby={error ? 'login-error' : setupMode ? 'password-hint' : undefined} />
          {setupMode && <p id="password-hint" className="hint">Mínimo de 12 caracteres, com pelo menos uma letra e um número.</p>}
        </div>
        {setupMode && (
          <div className="field">
            <label htmlFor="confirmation">Confirmar senha</label>
            <input id="confirmation" type="password" autoComplete="new-password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} aria-invalid={Boolean(error)} />
          </div>
        )}
        {error && <p id="login-error" className="field-error" role="alert">{error}</p>}
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? 'Aguarde…' : setupMode ? 'Criar conta administrativa' : 'Entrar'}
        </button>
        {!setupMode && <Link to="/admin/forgot-password" className="login-toggle">Esqueci minha senha</Link>}
        {!setupMode && <Link to="/admin/cadastro" className="login-toggle">Solicitar cadastro</Link>}
        {needsSetup && (
          <button type="button" className="login-toggle" onClick={() => { setSetupMode((value) => !value); setError(''); }}>
            {setupMode ? 'Já tenho uma conta' : 'Criar primeiro administrador'}
          </button>
        )}
        <Link to="/" className="login-back">Voltar ao portal</Link>
      </form>
    </main>
  );
}
