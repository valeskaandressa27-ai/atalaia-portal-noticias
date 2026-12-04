# Checklist antes de apresentar ao recrutador

Marque cada item. Os itens com 🔎 são os que **eu não consegui testar** no ambiente em que o projeto foi construído (Neon, Cloudinary e Vercel reais) — por isso vale prestar atenção neles. Veja `docs/RELATORIO-TESTES.md`.

## A. Contas e credenciais

- [ ] Conta no Neon criada; strings **pooled** (`DATABASE_URL`) e **direta** (`DIRECT_URL`) copiadas.
- [ ] Conta no Cloudinary criada; `Cloud name`, `API Key` e `API Secret` copiados.
- [ ] `JWT_SECRET` de **produção** gerado (≥ 32 caracteres, diferente do de desenvolvimento):
  `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
- [ ] Credenciais guardadas só em local seguro (gerenciador de senhas) — nunca em arquivos que vão ao GitHub.

## B. Banco de dados (produção)

- [ ] `backend/.env` apontando para o Neon (⚠️ os comandos abaixo alteram o banco indicado).
- [ ] `npm install` e `npm run db:generate` rodaram sem erro.
- [ ] 🔎 `npm run db:migrate:deploy` aplicou as 2 migrations.
- [ ] 🔎 `npm run db:migrate:status` mostra tudo aplicado e `npm run db:check-drift` sem diferenças (ele não verifica a `CHECK`; confira-a pelo SQL do `database/README.md`).
- [ ] `npm run db:seed` criou as categorias.
- [ ] `npm run create-admin` criou o administrador (senha forte, ≥ 12 caracteres).
- [ ] Depois, `backend/.env` voltou a apontar para o banco de **desenvolvimento**.

## C. Código e GitHub

- [ ] `npm run typecheck` sem erros.
- [ ] `npm test` com banco local `portal_test`: todos passando (esperado: 287 testes em 11 arquivos).
- [ ] `git status` não lista `.env`; `git ls-files | grep -i "\.env"` mostra **somente** `.env.example`.
- [ ] Repositório criado no GitHub e `git push` feito.
- [ ] Repositório com README visível. (Decida se será público ou privado; se o recrutador vai ler o código, dê acesso.)
- [ ] Nenhum segredo no histórico. Se algum vazou: **troque imediatamente** (senha do Neon, API Secret do Cloudinary, novo `JWT_SECRET`) — apagar o arquivo depois não basta.

## D. Vercel

- [ ] Projeto importado do GitHub (Framework Preset: **Other**; raiz do repositório).
- [ ] Variáveis cadastradas em **Production**: `DATABASE_URL`, `JWT_SECRET`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CORS_ORIGINS` (URL do site); `DIRECT_URL` é opcional em produção.
- [ ] 🔎 Deploy concluído com status **Ready** (se falhar: *Deployments → Build Logs*).

## E. Teste em produção (faça você mesma, com o site publicado)

Use uma janela anônima para a parte pública.

- [ ] 🔎 `https://SEU-SITE/api/health` responde `{"status":"ok"}`.
- [ ] Página inicial abre; menu de categorias aparece (ainda sem notícias é normal).
- [ ] `/admin` sem login redireciona para o login.
- [ ] Login com senha errada mostra "E-mail ou senha inválidos."
- [ ] Login correto entra no painel.
- [ ] 🔎 Criar notícia **com upload de imagem** funciona e a imagem aparece na pré-visualização.
- [ ] **Salvar e publicar** → a notícia aparece no site, com imagem, categoria e data.
- [ ] Abrir a notícia (página individual) mostra o conteúdo completo.
- [ ] Despublicar → some do site; Publicar → volta.
- [ ] Editar e excluir funcionam.
- [ ] 🔎 DevTools → *Application → Cookies*: `portal_session` com **HttpOnly**, **Secure**, **SameSite=Strict**.
- [ ] `document.cookie` no Console **não** mostra a sessão.
- [ ] **Sair** funciona e `/admin` volta a pedir login.
- [ ] Os `curl` da seção 12 do guia retornam 401/404 como esperado.
- [ ] 🔎 Em *Vercel → Logs*, nenhuma mensagem de erro inesperada durante esses testes.

## F. Conteúdo para o recrutador

- [ ] Pelo menos **6 notícias publicadas**, com imagens de boa qualidade, em 3 ou mais categorias (isso também mostra a paginação, que aparece a partir de 10).
- [ ] Textos revisados e sem erros de digitação.
- [ ] Pelo menos 1 rascunho no painel (para mostrar que o público não o vê).
- [ ] Se for entregar acesso ao painel, use um e-mail/senha **exclusivos** para a demonstração e troque a senha depois (`npm run create-admin -- --reset`).

## G. Segurança final

- [ ] `JWT_SECRET` de produção é diferente do de desenvolvimento.
- [ ] Nenhuma credencial aparece no código, no README ou no frontend (busque no GitHub por `postgresql://` e `api_secret`).
- [ ] Rode `npm audit` e saiba explicar os alertas (README, seção 18: ferramentas de desenvolvimento).
- [ ] Você consegue explicar as limitações conhecidas (README, seção 18), principalmente o rate limit por instância.

## H. Estudo

- [ ] Li `docs/GUIA-APRESENTACAO.md` inteiro.
- [ ] Sei percorrer o caminho de uma requisição: `routes → middlewares → controller → schema → service → repository → banco`.
- [ ] Sei explicar: JWT (3 partes, o que tem no payload), cookie HttpOnly/Secure/SameSite, bcrypt, CSRF, por que a verificação é no backend.
- [ ] Abri e li `middlewares/auth.ts`, `middlewares/csrf.ts`, `services/authService.ts`, `schemas/news.schema.ts`, `services/uploadService.ts`.
- [ ] Treinei o roteiro de demonstração (seção 16 do guia) pelo menos uma vez, cronometrando.
- [ ] Rodei `npm test` ao vivo uma vez para ver a saída.

## I. No dia

- [ ] Site aberto em uma aba, **deslogado**; painel pronto em outra; terminal com o `curl` pronto; VS Code com os arquivos principais abertos.
- [ ] Abra o site alguns minutos antes para "acordar" a Vercel e o Neon (primeira requisição pode ser lenta).
- [ ] Internet e energia verificadas; plano B: capturas de tela de `docs/verificacao-e2e/` e o relatório de testes.
