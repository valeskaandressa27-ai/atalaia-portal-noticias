import { Navigate, Outlet } from 'react-router-dom';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { AdminLayout } from './AdminLayout';
import { ErrorState, Loading } from './Feedback';

/** Envolve toda a área /admin com o contexto de autenticação (a área pública nem consulta a sessão). */
export function AdminArea() {
  return (
    <AuthProvider>
      <Outlet />
    </AuthProvider>
  );
}

/** Rota protegida (apenas conveniência de interface — o backend é quem realmente barra o acesso). */
export function RequireAuth() {
  const { status, error, retry } = useAuth();
  if (status === 'loading') return <Loading label="Verificando sessão…" />;
  if (status === 'error') return <ErrorState message={error} onRetry={retry} />;
  if (status === 'anonymous') return <Navigate to="/admin/login" replace />;
  return <AdminLayout />;
}
