# Guia de apresentação técnica

Este guia explica o projeto em linguagem simples e mostra **onde está cada coisa no código**, para você conseguir explicar e responder às perguntas do recrutador. Leia na ordem; cada seção termina com "o que dizer".

**Em uma frase:** *"É um portal de notícias com site público em React, painel administrativo protegido por login e uma API REST própria em Node/Express que guarda tudo num PostgreSQL; a segurança é verificada no servidor, e tudo roda na Vercel."*

Sumário: [1](#1-frontend-e-backend-neste-projeto) · [2](#2-como-o-react-conversa-com-a-api) · [3](#3-como-funciona-a-api-rest) · [4](#4-como-o-backend-fala-com-o-postgresql) · [5](#5-o-crud-de-notícias) · [6](#6-autenticação-login) · [7](#7-o-que-é-jwt-e-como-é-validado) · [8](#8-como-as-senhas-são-protegidas) · [9](#9-proteção-das-rotas-e-autorização) · [10](#10-upload-de-imagens) · [11](#11-medidas-de-segurança) · [12](#12-como-demonstrar-que-visitante-não-consegue-alterar-nada) · [13](#13-como-foi-implantado-na-vercel) · [14](#14-principais-arquivos) · [15](#15-perguntas-prováveis) · [16](#16-roteiro-de-demonstração)

---

## 1. Frontend e backend neste projeto

- **Frontend** (`frontend/`): o que roda **no navegador**. É feito em React. Mostra as telas (lista de notícias, página da notícia, login, painel). Ele **não guarda dados nem decide nada de segurança**: só pede e mostra.
- **Backend** (`backend/`): o que roda **no servidor** (na Vercel, como uma função). É feito em Express. Ele valida dados, confere quem é o usuário, conversa com o banco e com o Cloudinary.
- **Banco** (Neon/PostgreSQL): onde as notícias, categorias e administradores ficam gravados.

**Por que separar?** Tudo que o navegador faz pode ser manipulado por quem usa o site (qualquer pessoa pode abrir o DevTools ou usar `curl`). Por isso as regras importantes (quem pode editar, o que é válido) ficam no backend.

> **O que dizer:** "Esconder um botão no React não é segurança. A segurança está no backend, que confere tudo a cada requisição."

## 2. Como o React conversa com a API

Arquivo: `frontend/src/services/api.ts`. É o **único** lugar que faz requisições. Resumo do que ele faz:

```ts
response = await fetch(`/api${path}`, { method, headers, body, credentials: 'same-origin' });
```

- Chama `/api/...` (caminho relativo → mesmo domínio do site).
- `credentials: 'same-origin'` faz o navegador enviar o **cookie de sessão** automaticamente. O JavaScript nunca vê o token.
- Em requisições que alteram dados (`POST/PUT/PATCH/DELETE`) envia `X-Requested-With: XMLHttpRequest` (parte da proteção CSRF).
- Se a rede falha, lança `ApiError` com a mensagem "Não foi possível se comunicar com a API…"; se a API devolve erro, usa a mensagem que veio do servidor. As telas mostram isso em avisos (toasts) e estados de erro com "Tentar novamente".

No desenvolvimento, o Vite (`frontend/vite.config.ts`) encaminha `/api` para `localhost:3001`; em produção, a Vercel faz isso (`vercel.json`). Nos dois casos o navegador vê **uma única origem**.

Páginas principais: `pages/HomePage.tsx` (lista + paginação), `pages/NewsDetailPage.tsx`, `pages/admin/*` (login, lista, formulário, categorias). O hook `hooks.ts` padroniza *carregando / erro / dados*.

## 3. Como funciona a API REST

REST = usar **URLs** para os recursos e **verbos HTTP** para as ações, com **códigos de status** que dizem o resultado.

| Ação | Verbo + rota | Sucesso |
|---|---|---|
| Listar notícias publicadas | `GET /api/news` | 200 |
| Ver uma notícia | `GET /api/news/5` | 200 (ou 404) |
| Criar | `POST /api/admin/news` | 201 |
| Editar | `PUT /api/admin/news/5` | 200 |
| Excluir | `DELETE /api/admin/news/5` | 204 (sem corpo) |
| Publicar / despublicar | `PATCH /api/admin/news/5/publish` | 200 |

Códigos de erro que a API usa de propósito: **400** dados inválidos · **401** não autenticado · **403** bloqueado pela proteção CSRF · **404** não encontrado · **409** conflito (ex.: categoria duplicada ou em uso) · **413** arquivo grande demais · **429** muitas tentativas de login · **502** falha no Cloudinary · **500** erro interno (mensagem genérica).

As rotas **públicas** (`routes/publicRoutes.ts`) só têm `GET`. As **administrativas** (`routes/adminRoutes.ts`) ficam sob `/api/admin`.

## 4. Como o backend fala com o PostgreSQL

- `database/prisma/schema.prisma` descreve as tabelas. O **Prisma** gera um cliente TypeScript a partir dele.
- `backend/src/lib/prisma.ts` cria a conexão, usando a URL do Neon (`DATABASE_URL`).
- A pasta `repositories/` é a **única** que fala com o banco. Exemplo (`newsRepository.ts`):

```ts
prisma.news.findMany({ where: { status: 'PUBLISHED', ... }, orderBy: [{ publishedAt: 'desc' }], skip, take })
```

O Prisma monta consultas **parametrizadas**: os valores nunca são colados dentro do texto SQL. Isso impede **SQL Injection**. (Há testes que enviam `' OR 1=1 --` e `DROP TABLE` e comprovam que nada acontece.)

> **O que dizer:** "Controller não conhece SQL; service não conhece HTTP; repository é a única camada que toca no banco. Isso deixa o código fácil de testar e de explicar."

## 5. O CRUD de notícias

Exemplo: o admin clica em **Salvar** numa nova notícia → `POST /api/admin/news`. A requisição passa por:

1. `adminRoutes.ts` aplica, em ordem: **noStore → requireAdmin → csrfProtection**. Sem login, para aqui com **401**.
2. `newsController.create` valida o corpo com Zod: `newsBodySchema.parse(req.body)` (`schemas/news.schema.ts`). Se inválido → **400** com a lista de campos errados. O schema também **remove HTML** dos textos e só aceita imagem do Cloudinary.
3. `newsService.create` confere se a categoria existe e chama o repository. A notícia **sempre nasce como rascunho** (o cliente não consegue mandar `status`: campos desconhecidos são descartados — proteção contra *mass assignment*).
4. `newsRepository.create` grava no PostgreSQL e devolve a notícia (**201**).

Publicar (`PATCH .../publish`) define `status = PUBLISHED` e `publishedAt = agora`; despublicar volta a `DRAFT` e limpa a data. O banco ainda tem uma restrição `CHECK` que impede estados incoerentes (publicada sem data).

O público só enxerga publicadas: `listPublished` filtra `status = 'PUBLISHED'` e a busca por id de um rascunho devolve **404** (o visitante nem descobre que existe).

## 6. Autenticação (login)

Fluxo ao clicar em **Entrar**:

1. O React envia `POST /api/auth/login` com e-mail e senha.
2. `routes/authRoutes.ts`: confere CSRF → **limite de tentativas** (`rateLimit.ts`, 10 falhas/15 min por IP) → `authController.login`.
3. O Zod valida formato do e-mail/senha (rejeita, por exemplo, `' OR 1=1 --`).
4. `authService.login` busca o admin pelo e-mail e compara a senha com o hash:

```ts
const passwordOk = await verifyPassword(password, admin?.passwordHash ?? DUMMY_HASH);
if (!admin || !passwordOk) throw new AppError(401, 'INVALID_CREDENTIALS', 'E-mail ou senha inválidos.');
```

   - A mensagem é a **mesma** para "e-mail não existe" e "senha errada" (não revela quais e-mails existem).
   - Quando o e-mail não existe, compara contra um hash falso (`DUMMY_HASH`) para o tempo de resposta ser parecido (dificulta descobrir e-mails pelo tempo).
5. Se estiver certo, cria um **JWT** e o coloca num **cookie**:

```ts
res.cookie('portal_session', token, { httpOnly: true, secure: isProduction, sameSite: 'strict', maxAge })
```

   O token **não** vai no corpo da resposta e **não** é guardado em localStorage.

**Logout** (`authService.logout`): apaga o cookie **e** incrementa `tokenVersion` no banco. Resultado: mesmo que alguém tenha copiado o cookie antigo, ele para de funcionar no servidor (isso é testado).

Duas decisões importantes no logout: (1) um JWT inválido ou expirado não gera erro (não há o que invalidar), mas (2) uma **falha do banco não é engolida**: a API responde 500 genérico, **não** limpa o cookie e a interface continua logada, para o usuário nunca "sair" na tela enquanto o token segue válido no servidor. Foi um defeito real corrigido nesta revisão (e testado).

## 7. O que é JWT e como é validado

**JWT (JSON Web Token)** é um "crachá digital" com três partes separadas por ponto: `cabeçalho.dados.assinatura`.

- **Dados (payload)** deste projeto: `sub` (id do admin), `tv` (tokenVersion), `iat` (emitido em) e `exp` (expira em — 2 horas por padrão).
- **Assinatura:** calculada com o segredo `JWT_SECRET` (algoritmo HS256). Só o servidor conhece o segredo; se alguém alterar os dados, a assinatura deixa de bater.
- O conteúdo **não é secreto** (é só codificado em base64), por isso **nunca** colocamos senha nele.

Validação (`lib/jwt.ts` → `verifySession`): confere a assinatura, a expiração e **fixa o algoritmo** em HS256 (impede o ataque do token com `alg: none`). Depois, `middlewares/auth.ts` ainda consulta o banco (próximo item). Testes cobrem: token adulterado, expirado, assinado com outro segredo, `alg: none`, admin removido e token pós-logout.

**Por que cookie HttpOnly e não localStorage?** Se houver uma falha de XSS, um script malicioso consegue ler o localStorage, mas **não** consegue ler um cookie HttpOnly.

## 8. Como as senhas são protegidas

- Nunca guardamos a senha, só o **hash bcrypt** (`lib/password.ts`, custo 12). Hash é uma "impressão digital" de mão única: não dá para voltar à senha.
- O bcrypt já inclui um **salt** aleatório em cada hash (duas senhas iguais geram hashes diferentes) e é **lento de propósito** (≈ 250 ms), o que torna ataques de força bruta caros.
- A senha do admin é criada pelo script `create-admin` (digitação oculta, mínimo 12 caracteres, letra + número).
- A API nunca devolve senha, hash, token ou erros internos (há testes para isso).

## 9. Proteção das rotas e autorização

`backend/src/middlewares/auth.ts` (`requireAdmin`) roda **antes** de qualquer rota `/api/admin/*`:

1. Existe o cookie `portal_session`? Se não → **401**.
2. A assinatura é válida e não expirou? Se não → **401**.
3. O administrador **ainda existe no banco** e o `tokenVersion` do token é o atual? Se não → **401**.

Só depois a requisição segue para o controller.

- **Autenticação** = "quem é você?" (passos 1–2).
- **Autorização** = "você pode fazer isso?" (passo 3: só quem existe na tabela `Admin` passa). O projeto tem **um único papel** (administrador), como o desafio pede; por isso não há níveis de permissão.

Além disso, o `csrfProtection` bloqueia requisições de escrita que venham de outro site (veja a seção 11).

## 10. Upload de imagens

Fluxo: formulário → `POST /api/admin/uploads` (multipart) → servidor → Cloudinary → devolve a URL → a URL é salva junto com a notícia.

Camadas de proteção (`middlewares/upload.ts` e `services/uploadService.ts`):

1. Só admin logado (a rota está sob `requireAdmin`).
2. **Tipo declarado** precisa ser JPEG, PNG ou WebP.
3. **Tamanho** máximo de 4 MB (a Vercel limita o corpo a 4,5 MB) → senão **413**.
4. **Assinatura do arquivo ("magic bytes")**: confere os primeiros bytes. Um arquivo `.png` falso (texto/HTML/script) é recusado mesmo com `Content-Type: image/png`. SVG é recusado de propósito (pode conter script).
4b. **Integridade do conteúdo** (`lib/imageIntegrity.ts`): só a assinatura não prova nada (12 bytes de cabeçalho PNG + lixo passariam). Por isso o conteúdo é percorrido até o fim: **PNG** tem o CRC de cada chunk conferido, o fluxo zlib descompactado e o tamanho comparado ao cabeçalho; **JPEG** e **WebP** têm a estrutura inteira validada (segmentos, tabelas, tamanhos, marcador final). Há limites de dimensão (20.000 px por lado e 25 megapixels, o mesmo teto do plano Free do Cloudinary), que também protegem contra "bombas de descompressão"; a mensagem de erro mostra o tamanho da imagem enviada e o limite. Arquivo inválido → `400 INVALID_IMAGE` **sem** chamar o Cloudinary. *Limite honesto:* em JPEG/WebP os dados comprimidos não são decodificados (README, seção 18).
5. O arquivo fica **só na memória** e vai direto ao Cloudinary. **Nada** é gravado em disco (a Vercel não tem disco permanente).
6. Ao salvar a notícia, o backend só aceita URL `https://res.cloudinary.com/...` (impede `javascript:` ou imagens de domínios arbitrários).
7. Falha do Cloudinary → **502** com mensagem genérica. O detalhe vai só para o log do servidor, com credenciais e tokens substituídos por `[REDACTED]`. Credenciais ausentes → **503**, e o log lista só os **nomes** das variáveis que faltam.

## 11. Medidas de segurança

| Risco | Como foi tratado | Onde |
|---|---|---|
| Senha vazada do banco | bcrypt custo 12 | `lib/password.ts` |
| Roubo de sessão por XSS | JWT em cookie **HttpOnly** | `lib/jwt.ts` |
| Sessão interceptada | cookie **Secure** em produção + HSTS | `lib/jwt.ts`, Helmet |
| CSRF (outro site agindo em seu nome) | `SameSite=Strict` + checagem de `Origin` + cabeçalho `X-Requested-With` | `middlewares/csrf.ts` |
| Força bruta no login | rate limit (10 falhas / 15 min) | `middlewares/rateLimit.ts` |
| Enumerar e-mails | mesma mensagem e tempo parecido | `services/authService.ts` |
| Acesso admin sem login | `requireAdmin` em **todas** as rotas `/api/admin` | `routes/adminRoutes.ts` |
| Sessão após logout | `tokenVersion` invalida tokens antigos | `authService.ts`, `auth.ts` |
| SQL Injection | Prisma parametrizado + Zod | `repositories/*` |
| XSS armazenado | HTML removido no servidor (`sanitize-html`) **e** React escapa na saída | `lib/text.ts`, `NewsDetailPage.tsx` |
| Dados inválidos | validação Zod em todo input (corpo, query, id) | `schemas/*` |
| Mass assignment | campos extras descartados; `status` só muda em publish/unpublish | `schemas/*` |
| Upload malicioso | tipo + tamanho + magic bytes + Cloudinary | `middlewares/upload.ts`, `uploadService.ts` |
| Cabeçalhos HTTP | Helmet (API) e CSP/X-Frame-Options (frontend, `vercel.json`) | `app.ts`, `vercel.json` |
| CORS aberto | só origens de `CORS_ORIGINS` | `app.ts` |
| Vazamento de erros | handler único; 500 genérico, detalhes só no log | `middlewares/error.ts` |
| Segredos no GitHub | `.env` ignorado; só `.env.example` | `.gitignore` |
| Cache de dados privados | `Cache-Control: no-store` nas rotas autenticadas | `middlewares/noStore.ts` |
| Apagar banco nos testes | várias travas: sufixo `_test`, só local (remoto exige autorização explícita + marcador no banco), sem `?host=`, diferente da produção, sem tabelas alheias | `tests/testEnv.ts`, `tests/prepareTestDatabase.ts` |
| Imagem corrompida / "bomba" | validação de integridade e limites de dimensão antes do Cloudinary | `lib/imageIntegrity.ts` |
| Segredo no log | redação de credenciais/JWT; erros de banco no `create-admin` também passam por redação | `services/uploadService.ts`, `scripts/create-admin.ts` |

## 12. Como demonstrar que visitante não consegue alterar nada

Troque `SEU-SITE` pelo endereço da Vercel. **Sem login**, todos devem ser recusados:

```bash
# 1) Criar notícia sem login → 401
curl -i -X POST https://SEU-SITE/api/admin/news \
  -H "Content-Type: application/json" -d '{"title":"invasao"}'
# {"error":{"code":"UNAUTHENTICATED","message":"Autenticação necessária."}}

# 2) Excluir sem login → 401
curl -i -X DELETE https://SEU-SITE/api/admin/news/1

# 3) Cookie falso → 401
curl -i https://SEU-SITE/api/admin/news -H "Cookie: portal_session=abc.def.ghi"
# {"error":{"code":"INVALID_TOKEN", ...}}

# 4) As rotas públicas não aceitam escrita → 404 (a rota nem existe)
curl -i -X POST https://SEU-SITE/api/news

# 5) Um rascunho não aparece para o público → 404
curl -i https://SEU-SITE/api/news/ID_DE_UM_RASCUNHO
```

Demonstração visual: abra uma janela anônima, acesse `/admin` → é redirecionado ao login. No DevTools (aba *Network*) mostre que a lista pública só traz notícias publicadas. Depois entre como admin, abra *Application → Cookies* e mostre `portal_session` com **HttpOnly**, **Secure** e **SameSite=Strict**; no *Console*, `document.cookie` **não** mostra a sessão.

E mostre os testes automatizados: `npm test` → o arquivo `tests/adminProtection.test.ts` testa cada rota administrativa sem login.

## 13. Como foi implantado na Vercel

- **Frontend:** `vite build` gera arquivos estáticos em `frontend/dist`, servidos pela CDN da Vercel (`vercel.json` → `outputDirectory`).
- **API:** o arquivo `api/index.ts` na raiz é tratado pela Vercel como uma **Function**. Ele só faz `export default createApp()` — o Express **não** fica "escutando"; a Vercel o executa a cada requisição e o "adormece" depois (serverless).
- **Rotas:** `vercel.json` → `/api/*` vai para a função; qualquer outra URL volta ao `index.html` (React Router).
- **Banco:** Neon pelo endereço *pooled* (conexões curtas de função serverless); o Prisma usa o driver `pg` (sem binário nativo).
- **Variáveis:** cadastradas no painel da Vercel; nada de segredo no GitHub.
- **Migrations:** rodadas por você, da sua máquina, contra o Neon (não no build), para que mexer no banco de produção seja uma ação consciente.

## 14. Principais arquivos

| Arquivo | O que explicar |
|---|---|
| `api/index.ts` | Entrada serverless: exporta o app |
| `backend/src/app.ts` | Ordem dos middlewares: Helmet → CORS → JSON → cookies → rotas → erros |
| `backend/src/middlewares/auth.ts` | Autenticação e autorização em toda rota admin |
| `backend/src/middlewares/csrf.ts` | Proteção CSRF em camadas |
| `backend/src/services/authService.ts` | Login/logout |
| `backend/src/lib/jwt.ts` | Criação/validação do JWT e opções do cookie |
| `backend/src/schemas/news.schema.ts` | Validação, sanitização e regra da imagem |
| `backend/src/services/newsService.ts` | Regras de negócio do CRUD e publicação |
| `backend/src/repositories/newsRepository.ts` | Consultas ao banco (o que o público pode ver) |
| `backend/src/services/uploadService.ts` | Magic bytes e envio ao Cloudinary |
| `backend/src/middlewares/error.ts` | Tratamento seguro de erros |
| `database/prisma/schema.prisma` + `migrations/` | Modelo, chaves, índices, restrição CHECK |
| `frontend/src/services/api.ts` | Único ponto de comunicação com a API |
| `frontend/src/context/AuthContext.tsx` | Estado de login na interface (não é a segurança real) |
| `backend/tests/*.test.ts` | O que foi testado |

## 15. Perguntas prováveis

**Por que bcrypt e não Argon2?** Argon2 é ótimo, mas usa binário nativo, que costuma dar problema em Functions da Vercel. O bcrypt (versão JS pura) é aceito, maduro e mais simples de implantar. Em outro ambiente, eu consideraria Argon2id.

**Por que JWT em cookie e não no localStorage?** Cookie HttpOnly não pode ser lido por JavaScript, então uma falha de XSS não rouba a sessão. Combinei com `SameSite=Strict` e proteção CSRF por causa do uso de cookie.

**JWT é "stateless"; como o logout funciona?** Cada token carrega um `tokenVersion`. No logout, esse número sobe no banco; tokens antigos deixam de bater e são recusados. O custo é uma consulta ao banco por requisição administrativa, aceitável aqui. Efeito colateral conhecido: o logout encerra todas as sessões do admin.

**E se roubarem o cookie?** Ele expira em 2 horas e o logout o invalida. O `Secure` + HSTS evita interceptação; o HttpOnly evita roubo via XSS. Medidas adicionais possíveis: vincular a sessão a dispositivo/IP, 2FA.

**Por que conteúdo em texto simples?** Aceitar HTML exigiria sanitização com *allowlist* e aumentaria a superfície de XSS. Texto simples + escape do React é mais seguro e mais simples. Se precisasse de formatação, usaria Markdown com sanitização.

**Como evitou SQL Injection?** Prisma (consultas parametrizadas), validação Zod de todo input e testes com payloads maliciosos.

**O rate limit funciona na Vercel?** Parcialmente: o contador é por instância da Function (em memória). É uma barreira de melhor esforço. Para limite global usaria Redis/Upstash. *(Mencionar isso proativamente mostra maturidade.)*

**Por que não rodar as migrations no build?** Para o banco de produção só mudar por uma ação consciente e controlada, e não a cada deploy.

**O que melhoraria com mais tempo?** Rate limit distribuído, auditoria de logins, 2FA, testes de frontend (E2E automatizados na pipeline), editor Markdown, CI no GitHub Actions rodando os testes, e atualizar o Prisma para a versão 7.

**Como garantiu que funciona?** 300 testes automatizados (veja `docs/RELATORIO-TESTES.md`) rodando contra um PostgreSQL real, incluindo testes de segurança; um roteiro de navegador (43 cenários) e uma auditoria de acessibilidade com axe-core, que não fazem parte do `npm test`. Também verifiquei que os testes **falham** quando eu quebro a segurança de propósito (teste de mutação), e isso revelou lacunas nos meus próprios testes, que foram corrigidas.

## 16. Roteiro de demonstração

1. **(1 min)** Abra o site: lista, categoria no menu, paginação, página da notícia.
2. **(1 min)** Tente `/admin` sem login → vai para o login. Rode os `curl` da seção 12 → 401/404.
3. **(2 min)** Entre no painel: crie uma notícia com upload de imagem, **Salvar e publicar**, veja no site. Despublique e mostre que some.
4. **(1 min)** Mostre o cookie HttpOnly/Secure/SameSite no DevTools.
5. **(1 min)** Abra `middlewares/auth.ts` e `adminRoutes.ts` e explique a ordem noStore → requireAdmin → csrf.
6. **(1 min)** Rode `npm test` e mostre os testes passando.
7. Feche falando das **limitações conhecidas** (README, seção 18).
