import { Link } from 'react-router-dom';
import { EmptyState } from '../components/Feedback';

export default function NotFoundPage() {
  return (
    <EmptyState>
      <p>Página não encontrada.</p>
      <Link to="/" className="btn">
        Voltar ao início
      </Link>
    </EmptyState>
  );
}
