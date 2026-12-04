import { Link } from 'react-router-dom';
import { formatDate } from '../format';
import type { NewsListItem } from '../types';

export function NewsCard({ news, featured = false }: { news: NewsListItem; featured?: boolean }) {
  return (
    <article className={featured ? 'card card-featured' : 'card'}>
      <Link to={`/noticias/${news.id}`} className="card-image" tabIndex={-1} aria-hidden="true">
        <img src={news.imageUrl} alt="" loading={featured ? 'eager' : 'lazy'} />
      </Link>
      <div className="card-body">
        <Link to={`/?categoria=${news.category.slug}`} className="tag">
          {news.category.name}
        </Link>
        <h2 className="card-title">
          <Link to={`/noticias/${news.id}`}>{news.title}</Link>
        </h2>
        <p className="card-summary">{news.summary}</p>
        <time className="card-date" dateTime={news.publishedAt ?? undefined}>
          {formatDate(news.publishedAt)}
        </time>
      </div>
    </article>
  );
}
