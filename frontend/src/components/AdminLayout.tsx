import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Brand } from './Brand';

export function AdminLayout() {
  const { admin, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await logout();
      toast.success('Sessão encerrada.');
      navigate('/admin/login');
    } catch {
      // A sessão continua ativa no servidor; a interface também continua autenticada.
      toast.error('Não foi possível encerrar a sessão no servidor. Sua sessão continua ativa; tente novamente.');
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <>
      <header className="site-header admin-header">
        <div className="container header-row">
          <Brand to="/admin" suffix="Painel" />
          <nav className="main-nav" aria-label="Painel">
            <NavLink to="/admin" end className={({ isActive }) => (isActive ? 'nav-link is-active' : 'nav-link')}>
              Notícias
            </NavLink>
            <NavLink to="/admin/categorias" className={({ isActive }) => (isActive ? 'nav-link is-active' : 'nav-link')}>
              Categorias
            </NavLink>
            <NavLink to="/admin/administradores" className={({ isActive }) => (isActive ? 'nav-link is-active' : 'nav-link')}>
              Administradores
            </NavLink>
            <a href="/" className="nav-link" target="_blank" rel="noreferrer">
              Ver portal
            </a>
          </nav>
          <div className="admin-user">
            <span className="admin-email">{admin?.email}</span>
            <button type="button" className="btn btn-small" onClick={handleLogout} disabled={loggingOut}>
              {loggingOut ? 'Saindo…' : 'Sair'}
            </button>
          </div>
        </div>
      </header>
      <main className="container page">
        <Outlet />
      </main>
    </>
  );
}
