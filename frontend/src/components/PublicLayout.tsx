import { useEffect, useState } from 'react';
import { Link, Outlet, useSearchParams } from 'react-router-dom';
import { api } from '../services/api';
import type { Category } from '../types';
import { Brand } from './Brand';

export function PublicLayout() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [params] = useSearchParams();
  const active = params.get('categoria');

  useEffect(() => {
    api
      .listCategories()
      .then((res) => setCategories(res.data))
      .catch(() => setCategories([])); // o menu continua funcionando só com "Início"
  }, []);

  return (
    <>
      <header className="site-header">
        <div className="container header-row">
          <Brand />
          <nav className="main-nav" aria-label="Seções">
            <Link to="/" className={!active ? 'nav-link is-active' : 'nav-link'}>
              Início
            </Link>
            {categories.map((category) => (
              <Link
                key={category.id}
                to={`/?categoria=${category.slug}`}
                className={active === category.slug ? 'nav-link is-active' : 'nav-link'}
              >
                {category.name}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <main className="container page">
        <Outlet />
      </main>
      <footer className="site-footer">
        <div className="container footer-row">
          <span>Atalaia – projeto de portfólio</span>
          <Link to="/admin">Área restrita</Link>
        </div>
      </footer>
    </>
  );
}
