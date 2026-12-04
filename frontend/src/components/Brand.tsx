import { Link } from 'react-router-dom';

export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="6" fill="currentColor" />
      <path d="M13 27 14.5 12h3L19 27z" fill="var(--surface)" />
      <rect x="11.5" y="8" width="9" height="5" rx="1" fill="var(--surface)" />
      <circle cx="16" cy="10.5" r="1.6" fill="var(--accent)" />
      <path d="M8 27h16" stroke="var(--surface)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function Brand({ to = '/', suffix }: { to?: string; suffix?: string }) {
  return (
    // Variante do painel: sem aria-label, para o nome acessível ser exatamente o texto visível ("Atalaia Painel").
    <Link to={to} className="brand" aria-label={suffix ? undefined : 'Atalaia – página inicial'}>
      <BrandMark />
      <span className="brand-name">Atalaia</span>
      {suffix && (
        <>
          {' '}
          <span className="brand-suffix">{suffix}</span>
        </>
      )}
    </Link>
  );
}
