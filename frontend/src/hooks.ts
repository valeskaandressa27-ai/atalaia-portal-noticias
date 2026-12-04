import { DependencyList, useCallback, useEffect, useState } from 'react';
import { ApiError } from './services/api';

interface AsyncState<T> {
  data?: T;
  loading: boolean;
  error?: string;
  rawError?: unknown;
}

/** Busca dados da API e expõe estados de carregamento, erro e "tentar novamente". */
export function useApiData<T>(fetcher: () => Promise<T>, deps: DependencyList) {
  const [state, setState] = useState<AsyncState<T>>({ loading: true });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState((current) => ({ data: current.data, loading: true }));
    fetcher()
      .then((data) => {
        if (!cancelled) setState({ data, loading: false });
      })
      .catch((error) => {
        if (cancelled) return;
        const message = error instanceof ApiError ? error.message : 'Ocorreu um erro inesperado.';
        setState({ loading: false, error: message, rawError: error });
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, reloadKey]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);
  return { ...state, reload };
}
