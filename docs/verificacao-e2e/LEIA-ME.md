# Evidências das verificações no navegador

Esta pasta guarda os roteiros e as capturas de tela usados para verificar o **frontend integrado à API e ao PostgreSQL** durante a construção do projeto. **Não fazem parte da suíte oficial** (`npm test`) e você não precisa executá-los.

- `e2e.py` – 32 cenários de ponta a ponta (login, CRUD, upload, publicação, paginação, XSS, rate limit, logout...). Lê o login do administrador de teste em `E2E_ADMIN_EMAIL` e `E2E_ADMIN_PASSWORD`.
- `a11y.py` – auditoria de acessibilidade com `axe-core` (WCAG 2.x A/AA + boas práticas) em 9 telas/estados × 3 larguras (1280, 390 e 320 px), verificação de rolagem horizontal e 11 cenários de falha (rede fora do ar, erro 500, sessão expirada, logout que falha...).
- `harness.ts` – sobe a API real contra um PostgreSQL local, trocando **apenas** o envio ao Cloudinary por um simulador (o ambiente de construção não tinha acesso à internet externa).
- `*.png` – capturas de tela geradas pelo roteiro (as imagens das notícias são gradientes de teste).

Os caminhos dentro dos arquivos referem-se ao ambiente de construção. Resultados e limites: `docs/RELATORIO-TESTES.md`.
