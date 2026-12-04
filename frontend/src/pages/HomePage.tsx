import { Link, useSearchParams } from 'react-router-dom';
import { EmptyState, ErrorState, Loading } from '../components/Feedback';
import { NewsCard } from '../components/NewsCard';
import { Pagination } from '../components/Pagination';
import { useApiData } from '../hooks';
import { api } from '../services/api';

export default function HomePage() {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('pagina')) || 1);
  const category = params.get('categoria') ?? undefined;

  const { data, loading, error, reload } = useApiData(() => api.listNews({ page, category }), [page, category]);

  function goToPage(next: number) {
    const search = new URLSearchParams(params);
    search.set('pagina', String(next));
    setParams(search);
    window.scrollTo({ top: 0 });
  }

  if (loading && !data) return <Loading label="Carregando notícias…" />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return null;

  if (data.data.length === 0) {
    return (
      <EmptyState>
        <h1 className="visually-hidden">Últimas notícias</h1>
        <p>{category ? 'Ainda não há notícias publicadas nesta seção.' : 'Ainda não há notícias publicadas.'}</p>
        {category && (
          <Link to="/" className="btn">
            Ver todas as notícias
          </Link>
        )}
      </EmptyState>
    );
  }

  const [first, ...rest] = data.data;
  const showFeatured = data.meta.page === 1;

  return (
    <>
      <h1 className="visually-hidden">Últimas notícias</h1>
      <div className={loading ? 'is-refreshing' : undefined}>
        {showFeatured && <NewsCard news={first} featured />}
        <div className="grid">
          {(showFeatured ? rest : data.data).map((item) => (
            <NewsCard key={item.id} news={item} />
          ))}
        </div>
      </div>
      <Pagination page={data.meta.page} totalPages={data.meta.totalPages} onChange={goToPage} />
    </>
  );
}
