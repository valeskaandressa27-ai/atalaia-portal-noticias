import { Link, useParams } from 'react-router-dom';
import { EmptyState, ErrorState, Loading } from '../components/Feedback';
import { formatDate } from '../format';
import { useApiData } from '../hooks';
import { api, ApiError } from '../services/api';

export default function NewsDetailPage() {
  const { id = '' } = useParams();
  const { data, loading, error, rawError, reload } = useApiData(() => api.getNews(id), [id]);

  if (loading && !data) return <Loading label="Carregando notícia…" />;

  if (rawError instanceof ApiError && (rawError.status === 404 || rawError.status === 400)) {
    return (
      <EmptyState>
        <p>Notícia não encontrada. Ela pode ter sido removida ou ainda não foi publicada.</p>
        <Link to="/" className="btn">
          Voltar ao início
        </Link>
      </EmptyState>
    );
  }
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return null;

  const news = data.data;
  // O conteúdo é texto simples: cada bloco separado por linha em branco vira um parágrafo.
  // React escapa o texto automaticamente (não usamos dangerouslySetInnerHTML).
  const paragraphs = news.content.split(/\n{2,}/).filter(Boolean);

  return (
    <article className="article">
      <header className="article-header">
        <Link to={`/?categoria=${news.category.slug}`} className="tag">
          {news.category.name}
        </Link>
        <h1>{news.title}</h1>
        <p className="article-lede">{news.summary}</p>
        <time dateTime={news.publishedAt ?? undefined}>Publicado em {formatDate(news.publishedAt)}</time>
      </header>
      <img className="article-image" src={news.imageUrl} alt="" />
      <div className="article-body">
        {paragraphs.map((text, index) => (
          <p key={index}>{text}</p>
        ))}
      </div>
      <Link to="/" className="btn">
        Voltar às notícias
      </Link>
    </article>
  );
}
