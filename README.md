# Atalaia – Portal de Notícias (full stack)

**🔗 Site no ar: [atalaia-portal-noticias.vercel.app](https://atalaia-portal-noticias.vercel.app)**

Portal de notícias com site público, painel administrativo protegido por login, API REST própria em Express, banco PostgreSQL (Neon) e upload de imagens no Cloudinary. Frontend e API publicados juntos na Vercel.

**Destaques**

- **Painel completo:** notícias com imagem (rascunho e publicação), categorias, pedidos de acesso com aprovação, cadastro e remoção de administradores, recuperação de senha por e-mail.
- **Segurança:** sessão em cookie HttpOnly + SameSite=Strict, proteção anti-CSRF, senhas com bcrypt, logout que invalida a sessão no servidor, limite de tentativas salvo no PostgreSQL (funciona em serverless), validação com Zod, HTML removido dos textos, upload verificado pelo conteúdo do arquivo, cabeçalhos CSP e HSTS.
- **Qualidade:** 331 testes automatizados contra PostgreSQL real; CI que aplica as migrations num banco separado, confere o schema e bloqueia dependências com vulnerabilidade alta; `npm audit` com 0 vulnerabilidades.
- **Deploy seguro:** só o deploy de produção altera o banco; Previews nunca rodam migrations.

**Stack:** React, TypeScript, Vite, Node.js, Express, Prisma 7, PostgreSQL (Neon), Cloudinary, Vitest, GitHub Actions, Vercel.

> O que foi testado e como: [docs/RELATORIO-TESTES.md](docs/RELATORIO-TESTES.md). Guia de estudo e apresentação: [docs/GUIA-APRESENTACAO.md](docs/GUIA-APRESENTACAO.md).

## Sumário

1. [Arquitetura](#1-arquitetura)
2. [Tecnologias](#2-tecnologias)
3. [Organização das pastas](#3-organização-das-pastas)
4. [Instalação das dependências](#4-instalação-das-dependências)
5. [Configuração do banco Neon](#5-configuração-do-banco-neon)
6. [Execução das migrations](#6-execução-das-migrations)
7. [Criação do primeiro administrador](#7-criação-do-primeiro-administrador)
8. [Configuração do Cloudinary](#8-configuração-do-cloudinary)
9. [Variáveis de ambiente](#9-variáveis-de-ambiente)
10. [Execução local](#10-execução-local-frontend-e-backend)
11. [Execução dos testes](#11-execução-dos-testes)
12. [Publicação no GitHub](#12-publicação-no-github)
13. [Configuração da Vercel](#13-configuração-da-vercel)
14. [Implantação do frontend e da API](#14-implantação-do-frontend-e-da-api)
15. [Variáveis de ambiente na Vercel](#15-variáveis-de-ambiente-na-vercel)
16. [Domínio, CORS e cookies em produção](#16-domínio-cors-e-cookies-em-produção)
17. [Referência da API](#17-referência-da-api)
18. [Limitações conhecidas](#18-limitações-conhecidas)
19. [Solução de problemas](#19-solução-de-problemas)

---

## 1. Arquitetura

```
 Navegador do visitante / administrador
        │  HTTPS (um único domínio, ex.: https://meu-portal.vercel.app)
        ▼
 ┌─────────────────────────── Vercel ───────────────────────────┐
 │  /            → frontend React (arquivos estáticos, CDN)     │
 │  /api/*       → Serverless Function (api/index.ts = Express) │
 └───────────────┬───────────────────────────┬──────────────────┘
                 │ Prisma + driver pg        │ upload_stream
                 ▼                           ▼
          PostgreSQL (Neon)             Cloudinary (imagens)
```

Pontos-chave:

- **Mesmo domínio** para frontend e API. Por isso o cookie de sessão pode ser `SameSite=Strict` e não há CORS em produção.
- **Sem servidor permanente.** `api/index.ts` apenas *exporta* o app Express (nunca chama `listen()`); a Vercel executa a função a cada requisição. Localmente, `backend/src/server.ts` faz o `listen()`.
- **Backend em camadas:** `routes → controllers → services → repositories (Prisma)`, com `middlewares` e `schemas` (Zod) ao lado.
- **Segurança no servidor:** esconder botões no React é só conveniência. Toda operação administrativa é verificada no backend a cada requisição.

## 2. Tecnologias

| Camada | Tecnologia |
|---|---|
| Frontend | React 19, TypeScript, Vite, React Router |
| Backend | Node.js 20+, TypeScript, Express 5 |
| Banco | PostgreSQL (Neon), Prisma ORM 7 (gerador `prisma-client`, driver adapter `pg`, configuração em `backend/prisma.config.ts`) |
| Autenticação | JWT (cookie HttpOnly), bcryptjs (custo 12) |
| Validação / sanitização | Zod, sanitize-html |
| Segurança HTTP | Helmet, CORS restrito, express-rate-limit, proteção CSRF |
| Upload | Multer (memória) + Cloudinary |
| Testes | Vitest + Supertest (backend, contra PostgreSQL real) |
| Hospedagem | Vercel (frontend + API), Neon, Cloudinary |

> Por que **bcryptjs** e não Argon2? O Argon2 depende de binário nativo, que costuma dar problema em Functions da Vercel. O bcryptjs é JavaScript puro, aceito pelo desafio e fácil de explicar.

## 3. Organização das pastas

```
portal-noticias/
├── api/index.ts              # entrada serverless da Vercel (exporta o app Express)
├── backend/
│   ├── src/
│   │   ├── app.ts            # monta o Express (helmet, cors, rotas, erros)
│   │   ├── server.ts         # listen() — apenas para desenvolvimento local
│   │   ├── config.ts         # lê/valida variáveis de ambiente
│   │   ├── routes/           # public, auth, admin
│   │   ├── controllers/      # traduz HTTP ⇄ serviços
│   │   ├── services/         # regras de negócio
│   │   ├── repositories/     # acesso ao banco (Prisma)
│   │   ├── middlewares/      # auth, csrf, rateLimit, upload, error, noStore
│   │   ├── schemas/          # validação Zod
│   │   └── lib/              # prisma, jwt, password, cloudinary, text
│   ├── scripts/create-admin.ts
│   └── tests/                # testes automatizados
├── frontend/
│   └── src/                  # pages, components, context, services/api.ts
├── database/
│   ├── prisma/schema.prisma  # modelo de dados
│   ├── prisma/migrations/    # migrations SQL versionadas
│   ├── prisma/seed.ts        # categorias iniciais
│   └── README.md             # diagrama e explicação das tabelas
├── docs/                     # guia de apresentação, checklist, relatório de testes
├── vercel.json               # build, rewrites e cabeçalhos do frontend
├── .env.example              # modelo de variáveis (sem credenciais)
└── package.json              # workspaces: backend + frontend
```

## 4. Instalação das dependências

Requisitos: **Node.js 20 ou superior** e **Git**.

```bash
# na raiz do projeto (instala backend e frontend de uma vez — npm workspaces)
npm install
```

> **Usa Windows?** No PowerShell o `cp` funciona; no Prompt de Comando use `copy .env.example backend\.env`. Para variáveis temporárias (seção 7), no PowerShell: `$env:ADMIN_EMAIL="voce@exemplo.com"; $env:ADMIN_PASSWORD="uma-senha-forte-123"; npm run create-admin`. Os demais comandos `npm run ...` são iguais em qualquer sistema.

## 5. Configuração do banco Neon

1. Crie uma conta gratuita em <https://neon.tech> e um projeto (escolha uma região próxima, ex.: São Paulo, se disponível).
2. No painel do projeto, clique em **Connect** e copie **duas** strings de conexão:
   - **Pooled connection** (host com `-pooler`) → será a `DATABASE_URL` (usada pela aplicação).
   - **Direct connection** (sem `-pooler`) → será a `DIRECT_URL` (usada só pelo Prisma para migrations).
3. Guarde-as para a seção 9. **Nunca** as envie ao GitHub.

> Dica para treinar sem risco: crie um **branch** no Neon (gratuito) para desenvolvimento e use as strings dele localmente; deixe o branch principal para produção.

## 6. Execução das migrations

```bash
# 1) crie o arquivo de ambiente local e preencha (veja a seção 9)
cp .env.example backend/.env

# 2) gere o cliente Prisma
npm run db:generate

# 3) aplique as migrations no banco apontado por DATABASE_URL_UNPOOLED
npm run db:migrate:deploy

# 4) crie as categorias iniciais (Política, Economia, Tecnologia, Esportes, Cultura)
npm run db:seed
```

Verificação recomendada (somente leitura):

```bash
npm run db:migrate:status   # quais migrations foram aplicadas
npm run db:check-drift      # compara o BANCO REAL (DATABASE_URL_UNPOOLED) com o schema.prisma
```

- `db:check-drift` compara **o banco conectado** com **o modelo do `schema.prisma`** (não compara o arquivo com ele mesmo). Ele usa a `DATABASE_URL_UNPOOLED` (conexão direta) e **recusa** a URL pooled (`-pooler`). Saída: `0` = iguais, `2` = há diferenças, `1` = erro.
- Usa as opções do Prisma 7 (`--from-config-datasource` e `--to-schema`). `DIRECT_URL` continua aceita no lugar de `DATABASE_URL_UNPOOLED`.
- O CI aplica todas as migrations num banco limpo e roda este mesmo comando a cada push.
- **Limite importante:** o Prisma não enxerga restrições `CHECK`. Por isso o `db:check-drift` **não verifica** a `News_publication_consistency_chk`. Para confirmá-la no banco, rode no editor SQL do Neon:
  `SELECT conname FROM pg_constraint WHERE conname = 'News_publication_consistency_chk';` (deve voltar 1 linha).

As migrations estão em `database/prisma/migrations/` (`init` cria as tabelas; a segunda migration adiciona a restrição `CHECK` de publicação, mostrando a evolução do banco).

## 7. Criação do primeiro administrador

Não existe cadastro público de administradores. O primeiro é criado **fora da interface**, por script, com o `backend/.env` apontando para o banco desejado:

```bash
npm run create-admin
# pergunta e-mail e senha (digitação oculta + confirmação)
```

Regras da senha: mínimo de 12 caracteres, com ao menos uma letra e um número. Ela é salva somente como hash bcrypt.

Modo não interativo (CI/automação):

```bash
ADMIN_EMAIL="voce@exemplo.com" ADMIN_PASSWORD="uma-senha-forte-123" npm run create-admin
```

Esqueceu a senha? Redefina (isso também encerra sessões abertas):

```bash
npm run create-admin -- --reset
```

O script consulta o banco **antes** de pedir a senha (conexão ruim, e-mail já cadastrado ou tabelas ausentes aparecem logo), nunca imprime a senha (as mensagens de erro passam por redação) e sai com código `1` em qualquer falha, inclusive se a entrada for encerrada com Ctrl+D. Ele valida o mesmo `.env` da API, então `JWT_SECRET` precisa estar preenchido. Se aparecer "As tabelas ainda não existem", rode antes `npm run db:migrate:deploy`.

> 💡 Prefira o modo **interativo**: ao passar `ADMIN_PASSWORD` na linha de comando, a senha fica no histórico do terminal.

> ⚠️ **Atenção:** o script grava direto no banco indicado em `backend/.env`. Para criar o admin de **produção**, aponte temporariamente o `.env` para as strings do Neon de produção, rode o comando e depois volte ao seu banco de desenvolvimento.

## 8. Configuração do Cloudinary

1. Crie uma conta gratuita em <https://cloudinary.com>.
2. No **Dashboard**, copie **Cloud name**, **API Key** e **API Secret**.
3. Preencha `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` e `CLOUDINARY_API_SECRET` (seção 9).

As três variáveis são obrigatórias. Espaços ou quebras de linha nas pontas são removidos automaticamente (comum ao colar no painel da Vercel). Se alguma faltar ou estiver em branco, o upload responde `503 UPLOAD_NOT_CONFIGURED` (mensagem genérica) e o **log do servidor** diz quais variáveis faltam (só os nomes, nunca os valores).

Antes de enviar ao Cloudinary, o backend confere a **integridade** do arquivo (veja `docs/GUIA-APRESENTACAO.md`, seção 10): imagens truncadas, corrompidas ou com cabeçalho falso são recusadas com `400 INVALID_IMAGE` e nem chegam ao Cloudinary. Limites: 4 MB, até 20.000 px por lado e **25 megapixels** (exatamente 25.000.000 px é aceito). Os 25 MP acompanham o limite do plano Free do Cloudinary: sem ele, uma imagem maior passaria na validação e falharia no Cloudinary com uma mensagem genérica.

As imagens são enviadas direto da memória do servidor para a pasta `portal-noticias/` do Cloudinary (a Vercel não tem disco permanente). O backend só aceita URLs `https://res.cloudinary.com/...` ao salvar uma notícia.

## 9. Variáveis de ambiente

Copie `.env.example` para `backend/.env` (local) e cadastre as mesmas variáveis na Vercel (produção).

| Variável | Obrigatória | Descrição |
|---|---|---|
| `DATABASE_URL` | sim | String **pooled** do Neon (usada em runtime) |
| `DIRECT_URL` | sim (migrations) | String **direta** do Neon, usada pelo Prisma ao aplicar migrations na sua máquina. Na Vercel, use `DATABASE_URL_UNPOOLED` fornecida pela integração Neon |
| `JWT_SECRET` | sim | Segredo com ≥ 32 caracteres. Gere com `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `JWT_EXPIRES_IN_SECONDS` | não | Duração da sessão (padrão 7200 = 2 h) |
| `NODE_ENV` | não | `development` local; a Vercel define `production` |
| `PORT` | não | Porta local da API (padrão 3001) |
| `CORS_ORIGINS` | não | Origens permitidas, separadas por vírgula (padrão `http://localhost:5173`) |
| `CLOUDINARY_CLOUD_NAME` / `_API_KEY` / `_API_SECRET` | sim p/ upload | Credenciais do Cloudinary |
| `TEST_DATABASE_URL` | só testes | Banco de teste, cujo nome termina em `_test`. Local por padrão (veja a seção 11) |
| `ALLOW_REMOTE_TEST_DATABASE` | só testes | Autorização **explícita** para usar um banco de teste remoto: o valor precisa ser exatamente o host (veja a seção 11) |

Se uma variável obrigatória faltar, a API recusa iniciar e informa **o nome** da variável (nunca o valor).

## 10. Execução local (frontend e backend)

Dois terminais, na raiz do projeto:

```bash
npm run dev:backend    # API em http://localhost:3001/api
npm run dev:frontend   # site em http://localhost:5173
```

Abra <http://localhost:5173>. O painel fica em <http://localhost:5173/admin>.

O Vite encaminha `/api` para a porta 3001, então o navegador enxerga **uma só origem** (igual à produção) e o cookie de sessão funciona sem configuração extra.

## 11. Execução dos testes

Os testes usam um **PostgreSQL local de verdade** (não precisam de Neon nem de Cloudinary — o upload é simulado nos testes).

```bash
# 1) tenha um PostgreSQL local. Exemplo com Docker:
docker run -d --name pg-portal -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:16
docker exec pg-portal psql -U postgres -c "CREATE DATABASE portal_test;"

# 2) (opcional) se o seu Postgres tiver outra senha/porta, defina no backend/.env:
#    TEST_DATABASE_URL="postgresql://postgres:postgres@localhost:5432/portal_test"

# 3) rode
npm test
```

Antes de rodar, o teste **apaga e recria** o schema do banco de teste e aplica **as migrations SQL reais** do projeto. Para você nunca apagar um banco de verdade por engano, a proteção tem camadas independentes (`backend/tests/testEnv.ts`):

1. **Antes de qualquer conexão:** o nome do banco precisa terminar em `_test`; a URL não pode ter parâmetros que redirecionem a conexão (`?host=`, `?dbname=` etc.); e o banco não pode ser o mesmo de `DATABASE_URL`/`DATABASE_URL_UNPOOLED`.
2. **Só banco local por padrão** (`localhost`, `127.0.0.1`, `::1`). Um banco remoto só roda com `ALLOW_REMOTE_TEST_DATABASE=<host exato>`, `sslmode=require` na URL e um marcador gravado no próprio banco pelo dono dele: `COMMENT ON DATABASE "nome_test" IS 'atalaia-test-database';`.
3. **Com o banco conectado, antes de apagar** (apenas leituras): o `current_database()` também precisa terminar em `_test` e o schema `public` só pode ter as tabelas do projeto. Se houver outras tabelas, os testes recusam.

As mensagens de erro nunca mostram a URL (ela contém a senha).

Para checar tipos: `npm run typecheck`.

## 12. Publicação no GitHub

```bash
git init
git add .
git status            # CONFIRA: não pode aparecer .env nem node_modules
git commit -m "Portal de notícias: versão inicial"
git branch -M main
# crie um repositório vazio no GitHub (sem README) e copie a URL:
git remote add origin https://github.com/SEU_USUARIO/portal-noticias.git
git push -u origin main
```

O `.gitignore` já exclui `.env`, `node_modules`, `dist` e `.vercel`. O arquivo `.env.example` **deve** ir ao GitHub (não tem segredos).

Verificação extra antes do push: `git ls-files | grep -i "\.env"` deve listar **somente** `.env.example`.

## 13. Configuração da Vercel

1. Em <https://vercel.com>, entre com sua conta GitHub e clique em **Add New → Project**.
2. Importe o repositório `portal-noticias`.
3. Configure:
   - **Framework Preset:** `Other`
   - **Root Directory:** raiz do repositório (deixe como está)
   - **Build / Output / Install:** já estão definidos no `vercel.json` (`npm install`, `npm run build`, saída `frontend/dist`). Não é preciso alterar.
4. **Antes de clicar em Deploy**, cadastre as variáveis de ambiente (seção 15).

## 14. Implantação do frontend e da API

Ordem recomendada (a ordem importa):

1. **Banco pronto:** o build da Vercel aplica as migrations (`prisma migrate deploy`) e o seed sozinho **somente nos deploys de Production**. Previews nunca alteram o banco (veja o aviso na seção 15). O primeiro administrador é criado pela tela de setup ou por `create-admin` (seção 7).
2. **Variáveis cadastradas** na Vercel (seção 15), incluindo `DATABASE_URL_UNPOOLED` da integração Neon.
3. **Deploy** (botão *Deploy* ou `git push` na branch `main`). Em Production, o build executa `prisma migrate deploy` e o seed idempotente antes de publicar o frontend.
4. **Teste em produção** seguindo o [checklist](docs/CHECKLIST-PRE-APRESENTACAO.md): abrir `https://SEU-PROJETO.vercel.app/api/health` (deve responder `{"status":"ok"}`), fazer login, criar uma notícia com imagem, publicar e ver no portal.

Como funciona na Vercel: `vercel.json` encaminha `/api/*` para a função `api/index.ts` e qualquer outra rota para `index.html` (o React Router assume). O build executa `prisma generate`, depois `db:build-step` (`backend/scripts/db-build-step.ts`: `prisma migrate deploy` e o seed idempotente das categorias, **só quando `VERCEL_ENV=production`**) e por fim `vite build`. Em Preview, o log do build mostra `[db-build-step] Vercel preview: migrations e seed IGNORADOS`.

## 15. Variáveis de ambiente na Vercel

*Project → Settings → Environment Variables.* Cadastre (marque **Production**; marque também **Preview** se for usar branches de teste):

| Nome | Valor |
|---|---|
| `DATABASE_URL` | string **pooled** do Neon |
| `DATABASE_URL_UNPOOLED` | string **direta** do Neon (fornecida pela integração Neon da Vercel; usada nas migrations) |
| `JWT_SECRET` | segredo gerado (≥ 32 caracteres) — **diferente** do de desenvolvimento |
| `CLOUDINARY_CLOUD_NAME` | do dashboard do Cloudinary |
| `CLOUDINARY_API_KEY` | idem |
| `CLOUDINARY_API_SECRET` | idem (marque como *Sensitive*) |
| `CORS_ORIGINS` | `https://SEU-PROJETO.vercel.app` (ou seu domínio) |

Depois de alterar variáveis, faça **Redeploy** para que passem a valer.

### Em quais ambientes cada variável do banco é usada

| Variável | Quem lê | Production | Preview | Development (Vercel) |
|---|---|---|---|---|
| `DATABASE_URL` | a API em runtime (`backend/src/lib/prisma.ts`) | **obrigatória** | **obrigatória** | não usada (localmente vem do `backend/.env`) |
| `DATABASE_URL_UNPOOLED` | só a CLI do Prisma no **build** (`backend/prisma.config.ts`: `migrate deploy`) | **obrigatória** | não usada pelo build (Previews não migram); mantida pela integração | não usada |

- A API **não** lê `DATABASE_URL_UNPOOLED`. Ela é usada apenas pelo `prisma migrate deploy` que roda no build de Production, e pelo `db:check-drift`.
- Se `DATABASE_URL_UNPOOLED` faltar, o `prisma.config.ts` usa `DATABASE_URL`, que no Neon é a URL **pooled**. Migrations pelo pooler não são recomendadas; mantenha a variável nos dois ambientes.
- Os nomes acima são os criados pela integração Neon da Vercel com o prefixo `DATABASE` (prefixo + `_URL`). Não altere esse prefixo na conexão, ou os nomes mudam e a API deixa de encontrar o banco.

> ⚠️ **Os Previews usam o mesmo banco da produção.** A integração Neon da Vercel deste projeto **não** cria uma branch do Neon por Preview: a opção existe (*Storage → banco → Projects → Update Project Connection → Create Database Branch For Deployment: Preview*), mas em 05/12/2026 o painel da Vercel não conseguiu salvá-la (a API respondeu 404 ao gravar a conexão).
>
> **Proteção adotada:** o build só aplica migrations e seed quando `VERCEL_ENV=production` (`backend/scripts/db-build-step.ts`, com testes em `backend/tests/dbBuildStep.test.ts`). Um Preview **não altera o schema** do banco de produção. Limites que continuam valendo:
> - em runtime, um Preview **lê e grava dados reais** da produção (ex.: notícias criadas ao testar um Preview aparecem no portal). Use Previews só para inspeção, ou teste com cuidado;
> - código de uma branch que depende de uma migration nova vai falhar no Preview até o merge (a tabela ainda não existe). Valide essas mudanças no CI, que aplica as migrations num banco separado.
>
> Quando a branch por Preview estiver ativa, cada Preview receberá as próprias `DATABASE_URL` e `DATABASE_URL_UNPOOLED`; a proteção do build pode continuar, pois não depende dela.

## 16. Domínio, CORS e cookies em produção

- **Mesmo domínio = sem CORS.** Em produção frontend e API respondem pelo mesmo host, então o navegador nem faz requisições cross-origin. `CORS_ORIGINS` só importa se você hospedar o frontend em outro domínio (ex.: desenvolvimento).
- **Cookie de sessão:** `HttpOnly` (JavaScript não lê), `Secure` (só HTTPS, ativado automaticamente com `NODE_ENV=production`, que a Vercel define) e `SameSite=Strict`.
- **Domínio próprio:** em *Settings → Domains* adicione o domínio e siga as instruções de DNS. O HTTPS é emitido automaticamente. Depois atualize `CORS_ORIGINS` com o novo endereço e faça *Redeploy*.
- **Por que não separar frontend e API em domínios diferentes?** Seria preciso `SameSite=None` (menos seguro) e tokens CSRF dedicados. O projeto escolheu a arquitetura mais simples e mais segura.
- **Cabeçalhos do frontend** (CSP, X-Frame-Options etc.) estão no `vercel.json`; os da API, no Helmet (`backend/src/app.ts`).

## 17. Referência da API

Prefixo: `/api`. Erros seguem `{ "error": { "code", "message", "details?" } }`.

**Públicas (somente leitura)**

| Método | Rota | Descrição |
|---|---|---|
| GET | `/health` | Verifica se a API está no ar |
| GET | `/news?page=&pageSize=&category=` | Notícias **publicadas**, paginadas |
| GET | `/news/:id` | Notícia publicada (rascunho → 404) |
| GET | `/categories` | Categorias |

**Autenticação**

| Método | Rota | Descrição |
|---|---|---|
| POST | `/auth/login` | Login (limite de tentativas); define o cookie |
| POST | `/auth/logout` | Encerra e invalida a sessão no servidor |
| POST | `/auth/signup-request` | Pede acesso ao painel (fica pendente até um administrador aprovar) |
| GET | `/auth/me` | Administrador logado (401 se não houver sessão) |

**Administrativas (exigem login; escritas exigem cabeçalho `X-Requested-With`)**

| Método | Rota | Descrição |
|---|---|---|
| GET | `/admin/news` | Lista tudo (`?status=DRAFT\|PUBLISHED`) |
| GET | `/admin/news/:id` | Detalhe |
| POST | `/admin/news` | Cria (sempre como rascunho) |
| PUT | `/admin/news/:id` | Edita |
| DELETE | `/admin/news/:id` | Exclui |
| PATCH | `/admin/news/:id/publish` | Publica |
| PATCH | `/admin/news/:id/unpublish` | Despublica |
| GET/POST | `/admin/categories` | Lista / cria |
| PUT/DELETE | `/admin/categories/:id` | Renomeia / exclui (409 se houver notícias) |
| POST | `/admin/uploads` | Envia imagem (campo `image`; JPG/PNG/WebP até 4 MB) |
| GET/POST | `/admin/admins` | Lista / cadastra administrador |
| DELETE | `/admin/admins/:id` | Remove o acesso de outro administrador (409 para a própria conta, para o primeiro administrador ou para o último; as sessões da conta removida caem na hora) |
| GET | `/admin/signup-requests` | Pedidos de acesso pendentes |
| POST / DELETE | `/admin/signup-requests/:id[/approve]` | Aprova / recusa um pedido |

## 18. Limitações conhecidas

Dizer isso claramente é parte da boa engenharia — vale mencionar na apresentação:

- **Rate limit persistente.** As operações de solicitação de acesso, configuração inicial, login e recuperação de senha usam contadores por IP com HMAC, armazenados no PostgreSQL compartilhado. O limite é aplicado entre instâncias serverless; se o banco não conseguir validar o contador, a operação falha fechada com HTTP 503. Os limites são independentes por operação e as janelas expiradas são limpas oportunisticamente.
- **Logout encerra todas as sessões** do administrador (incrementa `tokenVersion`), inclusive em outros dispositivos.
- **Um único papel (administrador).** Autorização = conta existente na tabela `Admin` com `tokenVersion` atual. Não há conta "só leitura": quem é aprovado pode tudo no painel. Por isso um administrador pode **remover o acesso** de outro, nunca o próprio, nem o **primeiro administrador** (a conta criada na configuração inicial fica protegida), nem o último (para a tela de setup nunca reabrir); a remoção trava as linhas de `Admin` na transação para que duas remoções cruzadas simultâneas não zerem os administradores.
- **Conteúdo em texto simples.** Sem editor rico; HTML é removido. É uma decisão de segurança (XSS) e simplicidade.
- **Primeira requisição lenta (cold start)** na Vercel e no Neon gratuito (o banco pode "dormir" e demorar alguns segundos para acordar).
- **`npm audit`:** 0 vulnerabilidades na auditoria completa e na de runtime (após Prisma 7 e Vitest 5). O CI bloqueia alertas altos/críticos em dependências de runtime.
- **Integridade de imagens:** PNG é validado por completo (CRC de cada chunk, fluxo zlib descompactado e tamanho conferido). Em **JPEG e WebP** a validação é estrutural (segmentos, tabelas, cabeçalhos, tamanho, marcador final), mas os **dados comprimidos não são decodificados**: truncamento e lixo são detectados; corrupção isolada no meio dos dados comprimidos, não. Uma decodificação completa exigiria uma biblioteca nativa (ex.: `sharp`), que não foi adotada por risco de empacotamento na Vercel que não pude verificar. Arquivos sem o marcador final (IEND/EOI) são recusados por indicarem upload interrompido.
- **Frontend sem testes automatizados:** foi verificado com um roteiro de navegador e com o `axe-core` (veja `docs/RELATORIO-TESTES.md`), que **não** fazem parte do `npm test`.
- **Sessão expirada durante o preenchimento de um formulário:** o usuário é levado ao login e o texto digitado é perdido (melhoria possível: guardar um rascunho local).
- **Botões pequenos no celular:** o menor alvo de toque mede 34 px (acima do mínimo de 24 px do WCAG 2.2 AA, abaixo dos 44 px recomendados).
- **`db:check-drift`** não enxerga restrições `CHECK` (seção 6); o CI confere a `News_publication_consistency_chk` por SQL.
- **Fontes** do site vêm do Google Fonts (com fontes do sistema como alternativa).

## 19. Solução de problemas

| Sintoma | Provável causa / solução |
|---|---|
| API não inicia: "Configuração de ambiente inválida" | Falta variável em `backend/.env` (ou na Vercel). A mensagem lista os nomes. |
| Build da Vercel falha | Abra *Deployments → Build Logs*. O `prisma generate` não depende de variáveis (usa valores provisórios), então a causa costuma ser instalação de dependências: confira em *Settings → General* se o Node é 20 ou superior. |
| `/api/...` retorna erro 500 na Vercel | Veja *Deployments → Functions → Logs*. Geralmente é variável faltando ou banco sem migrations. |
| Login funciona mas volta para o login ao recarregar | Em produção, confira se está acessando por **HTTPS** e pelo mesmo domínio do projeto. |
| 403 "Requisição rejeitada pela proteção contra CSRF" | A requisição precisa do cabeçalho `X-Requested-With: XMLHttpRequest` (o frontend já envia). Em testes com `curl`, inclua-o. |
| Upload retorna 503 | Variáveis do Cloudinary ausentes ou em branco. Veja o log da função na Vercel: ele lista **quais** estão faltando. |
| Upload retorna 400 "corrompida ou incompleta" | O arquivo está truncado/danificado (ou perdeu o marcador final). Gere a imagem de novo. O log do servidor traz o motivo técnico (`[upload] imagem rejeitada: ...`). |
| Upload retorna 400 "dimensões acima do permitido" | Máximo de 25 megapixels e 20.000 px por lado. A mensagem mostra o tamanho da imagem enviada (ex.: 5.000 × 5.001 px); reduza-a e envie de novo. |
| "Não foi possível encerrar a sessão" ao clicar em Sair | O servidor não confirmou o logout; a sessão continua ativa. Tente de novo. |
| Upload retorna 502 | Credenciais do Cloudinary incorretas ou serviço indisponível. |
| Testes: "Recusando rodar os testes: ..." | Uma das travas da seção 11 barrou o banco. A mensagem diz qual (sufixo `_test`, host remoto sem autorização, parâmetro perigoso na URL, mesmo banco de produção ou tabelas que não são do projeto). |
| Primeira chamada demora | Neon/Vercel "acordando" (cold start). |


## Recuperação de senha administrativa

A tela `/admin/login` oferece o fluxo **Esqueci minha senha**. O backend gera um token aleatório de uso único, armazena somente seu SHA-256 e expira o link em 30 minutos. Ao redefinir a senha, todas as sessões administrativas anteriores são invalidadas.

Para habilitar o envio em produção, configure na Vercel (Production e Preview, conforme necessário):

- `RESEND_API_KEY`: chave de API criada no painel do Resend.
- `RESEND_FROM_EMAIL`: remetente autorizado no Resend, por exemplo `Atalaia <nao-responda@seudominio.com>`.
- `APP_URL`: URL pública usada nos links de recuperação.

Para o primeiro teste, use `Atalaia <onboarding@resend.dev>` como remetente e crie a conta Resend com o mesmo e-mail que receberá a recuperação: o remetente de teste só pode entregar para o e-mail da própria conta Resend. Para uso normal, verifique um domínio que você controla e use um remetente desse domínio. Não coloque a chave no GitHub nem no frontend. Após configurar as variáveis, faça um novo deploy para que a Function carregue a configuração.
