import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../services/api';
import type { Admin } from '../types';

// 'error' = não foi possível VERIFICAR a sessão (rede/servidor fora do ar). Diferente de 'anonymous' (o servidor respondeu 401).
type Status = 'loading' | 'authenticated' | 'anonymous' | 'error';

interface AuthApi {
  status: Status;
  error: string;
  admin: Admin | null;
  /** Tenta verificar a sessão de novo (usado pelo botão "Tentar novamente"). */
  retry: () => void;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  /** Devolve true se o erro era 401 (sessão expirada) e já encaminha o usuário ao login. */
  handleUnauthorized: (error: unknown) => boolean;
}

const AuthContext = createContext<AuthApi | null>(null);

/**
 * Guarda apenas "quem está logado" para a interface. A segurança real NÃO está aqui:
 * cada requisição administrativa é verificada novamente pelo backend (cookie + JWT + banco).
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [admin, setAdmin] = useState<Admin | null>(null);
  const [error, setError] = useState('');

  const checkSession = useCallback(() => {
    setStatus('loading');
    api
      .me()
      .then(({ admin: current }) => {
        setAdmin(current);
        setStatus('authenticated');
      })
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          setStatus('anonymous'); // o servidor respondeu: não há sessão válida
        } else {
          setError(err instanceof ApiError ? err.message : 'Não foi possível verificar a sessão.');
          setStatus('error'); // rede/servidor indisponível: NÃO tratamos como deslogado
        }
      });
  }, []);

  useEffect(checkSession, [checkSession]);

  const login = useCallback(async (email: string, password: string) => {
    const { admin: current } = await api.login(email, password);
    setAdmin(current);
    setStatus('authenticated');
  }, []);

  // Se o servidor não confirmar o encerramento, a exceção sobe e o estado NÃO muda: a interface continua
  // autenticada (como o servidor) e o usuário pode tentar de novo.
  const logout = useCallback(async () => {
    await api.logout();
    setAdmin(null);
    setStatus('anonymous');
  }, []);

  const handleUnauthorized = useCallback((error: unknown) => {
    if (error instanceof ApiError && error.status === 401) {
      setAdmin(null);
      setStatus('anonymous');
      return true;
    }
    return false;
  }, []);

  const value = useMemo(
    () => ({ status, error, admin, retry: checkSession, login, logout, handleUnauthorized }),
    [status, error, admin, checkSession, login, logout, handleUnauthorized],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthApi {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth precisa estar dentro de AuthProvider');
  return value;
}
