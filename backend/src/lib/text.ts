import sanitizeHtml from '@mdaemon/sanitize-html';

const entities: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
};

/**
 * Remove QUALQUER tag/atributo HTML (e o conteúdo de <script>/<style>), deixando só texto puro.
 * O conteúdo das notícias é texto simples: nunca guardamos HTML no banco.
 * (O React também escapa o texto na saída — são duas camadas de proteção contra XSS.)
 */
export function sanitizeText(input: string): string {
  const stripped = sanitizeHtml(input, { allowedTags: [], allowedAttributes: {} });
  return stripped.replace(/&(amp|lt|gt|quot|#39);/g, (entity) => entities[entity] ?? entity).trim();
}

/** "Educação & Saúde" -> "educacao-saude" */
export function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
