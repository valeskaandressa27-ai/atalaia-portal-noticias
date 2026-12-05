# Relatório de testes e verificações

Atualizado em 05/12/2026, versão da `main` em produção ([atalaia-portal-noticias.vercel.app](https://atalaia-portal-noticias.vercel.app)). Este relatório separa **testes automatizados** (`npm test` e CI), **verificações em produção**, **verificações fora da suíte** e **o que ainda não foi testado**.

## 1. Resumo

| Verificação | Tipo | Resultado |
|---|---|---|
| Testes do backend (Vitest + Supertest, PostgreSQL real) | automatizado (`npm test`, também no CI) | **331 de 331 passaram**, 0 falharam (15 arquivos) |
| Typecheck TypeScript (backend e frontend) | automatizado | sem erros |
| CI no GitHub Actions a cada push e PR | automatizado | instalação limpa (`npm ci`), testes, migrations reais num banco separado, `migrate status`, `db:check-drift`, conferência da `CHECK` por SQL, seed, build do frontend e bloqueio de vulnerabilidades altas/críticas de runtime |
| `npm audit` (completo e só runtime) | automatizado | **0 vulnerabilidades** |
| Deploy na Vercel com Prisma 7 | build real | Production e Previews concluídos; em Production, `migrate deploy` sem pendências e seed idempotente |
| Previews não alteram o banco | build real + histórico do Neon | log do Preview mostra migrations ignoradas; o banco nem foi ligado durante o build |
| Site em produção, sem login | verificação no navegador | `/api/health` ok, categorias e notícias 200, `/api/auth/me` 401, cabeçalhos CSP, HSTS, X-Frame-Options, X-Content-Type-Options e Referrer-Policy presentes |
| Site em produção, com login real | verificação manual | notícia criada com imagem (chave nova do Cloudinary), administrador de teste cadastrado e removido pelo painel |
| Roteiro de navegador, resiliência e acessibilidade (axe-core) | automatizado, **fora** da suíte | executados numa versão anterior: 32/32 cenários, 11/11 verificações de resiliência, 0 violações do axe (seção 3) |
| Imagens reais e corrompidas vs. Pillow; teste de mutação | automatizado, **fora** da suíte | executados numa versão anterior (seções 4 e 5) |

> "Build aprovado" e "teste automatizado aprovado" não significam "funcionando em produção". Por isso a tabela separa o que foi conferido no site publicado.

## 2. Testes automatizados do backend (331/331)

Como rodar: `npm test`. Antes de tudo o teste valida o banco (README, seção 11), recria o schema de um banco `portal_test` local e aplica as **migrations SQL reais** do projeto. O Cloudinary é simulado **somente** nas suítes que testam o upload (a validação de integridade das imagens usa arquivos reais), e é **real** (sem mock) em `uploadNotConfigured.test.ts`. Lista gerada a partir da execução da suíte.

### `tests/adminManagement.test.ts` (12/12)

- ✅ Gerenciamento de administradores › bloqueia visitantes na listagem e no cadastro
- ✅ Gerenciamento de administradores › permite que um administrador autenticado crie outro administrador
- ✅ Gerenciamento de administradores › recusa e-mail duplicado e senha fraca
- ✅ Gerenciamento de administradores › remoção de administrador › visitante não remove ninguém (401) e nada é apagado
- ✅ Gerenciamento de administradores › remoção de administrador › exige o cabeçalho anti-CSRF mesmo com sessão válida
- ✅ Gerenciamento de administradores › remoção de administrador › um administrador remove outro: 204, a conta some e a sessão dela cai na hora
- ✅ Gerenciamento de administradores › remoção de administrador › apaga em cascata os tokens de redefinição de senha da conta removida
- ✅ Gerenciamento de administradores › remoção de administrador › ninguém remove a própria conta (409), mesmo havendo outros administradores
- ✅ Gerenciamento de administradores › remoção de administrador › remoções cruzadas ao mesmo tempo nunca deixam o site sem administrador (setup continua fechado)
- ✅ Gerenciamento de administradores › remoção de administrador › id inexistente → 404; id inválido → 400
- ✅ Gerenciamento de administradores › remoção de administrador › não altera notícias nem categorias
- ✅ Gerenciamento de administradores › lista apenas campos públicos dos administradores

### `tests/adminProtection.test.ts` (18/18)

- ✅ Proteção das rotas administrativas › visitante sem login recebe 401 em get /api/admin/news
- ✅ Proteção das rotas administrativas › visitante sem login recebe 401 em get /api/admin/news/1
- ✅ Proteção das rotas administrativas › visitante sem login recebe 401 em post /api/admin/news
- ✅ Proteção das rotas administrativas › visitante sem login recebe 401 em put /api/admin/news/1
- ✅ Proteção das rotas administrativas › visitante sem login recebe 401 em delete /api/admin/news/1
- ✅ Proteção das rotas administrativas › visitante sem login recebe 401 em patch /api/admin/news/1/publish
- ✅ Proteção das rotas administrativas › visitante sem login recebe 401 em patch /api/admin/news/1/unpublish
- ✅ Proteção das rotas administrativas › visitante sem login recebe 401 em get /api/admin/categories
- ✅ Proteção das rotas administrativas › visitante sem login recebe 401 em post /api/admin/categories
- ✅ Proteção das rotas administrativas › visitante sem login recebe 401 em put /api/admin/categories/1
- ✅ Proteção das rotas administrativas › visitante sem login recebe 401 em delete /api/admin/categories/1
- ✅ Proteção das rotas administrativas › visitante sem login recebe 401 em post /api/admin/uploads
- ✅ Proteção das rotas administrativas › visitante não consegue criar, editar, excluir nem publicar por requisição direta (e nada muda no banco)
- ✅ Proteção das rotas administrativas › rotas públicas não aceitam escrita: POST/PUT/DELETE em /api/news não existem (404)
- ✅ Proteção das rotas administrativas › cookie de outro tipo/valor não autentica
- ✅ Proteção das rotas administrativas › com sessão válida mas SEM o cabeçalho anti-CSRF, operações que alteram dados são recusadas (403)
- ✅ Proteção das rotas administrativas › com sessão válida mas Origin de outro site, a operação é recusada (403)
- ✅ Proteção das rotas administrativas › respostas administrativas não são cacheáveis (Cache-Control: no-store)

### `tests/auth.test.ts` (26/26)

- ✅ Autenticação › login com credenciais válidas retorna 200 e define cookie de sessão HttpOnly/SameSite=Strict
- ✅ Autenticação › a resposta do login não expõe senha, hash nem token
- ✅ Autenticação › login com senha incorreta retorna 401 com mensagem genérica
- ✅ Autenticação › login com e-mail inexistente retorna a MESMA resposta (não revela quais e-mails existem)
- ✅ Autenticação › login com campos ausentes ou inválidos retorna 400 com detalhes por campo
- ✅ Autenticação › tentativa de SQL Injection no login é rejeitada pela validação
- ✅ Autenticação › login sem o cabeçalho anti-CSRF é recusado (403)
- ✅ Autenticação › bloqueia com 429 depois de muitas tentativas falhas (rate limit)
- ✅ Autenticação › GET /api/auth/me exige sessão: 401 sem cookie e 200 com cookie válido
- ✅ Autenticação › rejeita token adulterado
- ✅ Autenticação › rejeita token expirado
- ✅ Autenticação › rejeita token assinado com outro segredo
- ✅ Autenticação › rejeita token sem assinatura (alg "none")
- ✅ Autenticação › logout encerra a sessão no servidor: o token antigo para de funcionar
- ✅ Autenticação › administrador removido do banco perde acesso mesmo com token ainda válido
- ✅ Logout: falhas e invalidação de sessões › sem cookie: 204, cookie limpo e nada é gravado no banco (idempotente)
- ✅ Logout: falhas e invalidação de sessões › JWT inválido (token adulterado): não há o que invalidar — 204, cookie limpo e o banco nem é consultado
- ✅ Logout: falhas e invalidação de sessões › JWT inválido (token expirado): não há o que invalidar — 204, cookie limpo e o banco nem é consultado
- ✅ Logout: falhas e invalidação de sessões › JWT inválido (token assinado com outro segredo): não há o que invalidar — 204, cookie limpo e o banco nem é consultado
- ✅ Logout: falhas e invalidação de sessões › FALHA DO BANCO não é engolida: 500 genérico, cookie NÃO é limpo e a sessão continua válida (estado consistente)
- ✅ Logout: falhas e invalidação de sessões › depois da falha, repetir o logout com o banco de volta encerra a sessão de verdade
- ✅ Logout: falhas e invalidação de sessões › a invalidação continua sendo por tokenVersion: o logout incrementa uma vez e não derruba uma sessão mais nova
- ✅ Configuração inicial do administrador › informa que a configuração é necessária quando não há administradores
- ✅ Configuração inicial do administrador › cria o primeiro administrador, define cookie de sessão e bloqueia nova tentativa
- ✅ Configuração inicial do administrador › recusa senha fraca e não cria administrador
- ✅ Configuração inicial do administrador › recusa configuração sem cabeçalho anti-CSRF

### `tests/categories.test.ts` (6/6)

- ✅ Categorias › listagem pública é aberta e ordenada por nome
- ✅ Categorias › admin cria categoria gerando o slug automaticamente (sem acentos)
- ✅ Categorias › nome duplicado retorna 409
- ✅ Categorias › nome inválido retorna 400
- ✅ Categorias › admin renomeia categoria; inexistente retorna 404
- ✅ Categorias › não exclui categoria que ainda tem notícias (409) mas exclui categoria vazia

### `tests/checkDrift.test.ts` (11/11)

- ✅ db:check-drift: montagem do comando (não executa o Prisma) › compara o BANCO (datasource do prisma.config.ts) com o MODELO do schema — não dois arquivos entre si
- ✅ db:check-drift: montagem do comando (não executa o Prisma) › força a conexão DIRETA: todas as URLs do processo filho passam a ser a direta (nunca a pooled)
- ✅ db:check-drift: montagem do comando (não executa o Prisma) › aceita DIRECT_URL por compatibilidade quando DATABASE_URL_UNPOOLED não existe
- ✅ db:check-drift: montagem do comando (não executa o Prisma) › a senha/URL não aparece nos argumentos do processo nem na descrição do alvo
- ✅ db:check-drift: montagem do comando (não executa o Prisma) › recusa com mensagem clara: URL direta ausente
- ✅ db:check-drift: montagem do comando (não executa o Prisma) › recusa com mensagem clara: URL direta em branco
- ✅ db:check-drift: montagem do comando (não executa o Prisma) › recusa com mensagem clara: URL inválida
- ✅ db:check-drift: montagem do comando (não executa o Prisma) › recusa com mensagem clara: protocolo errado
- ✅ db:check-drift: montagem do comando (não executa o Prisma) › recusa com mensagem clara: endereço pooled do Neon
- ✅ db:check-drift: montagem do comando (não executa o Prisma) › recusa com mensagem clara: endereço pooled via DIRECT_URL
- ✅ db:check-drift: execução real do script (sem URL direta, portanto sem tocar em banco algum) › termina com código 1 e uma mensagem clara, sem iniciar o Prisma

### `tests/createAdmin.test.ts` (32/32)

- ✅ create-admin: criação › cria o administrador (e-mail normalizado), grava só o hash bcrypt e consegue logar na API
- ✅ create-admin: criação › recusa senha curta demais: sai com 1, não grava nada e não imprime a senha
- ✅ create-admin: criação › recusa senha sem número: sai com 1, não grava nada e não imprime a senha
- ✅ create-admin: criação › recusa senha sem letra: sai com 1, não grava nada e não imprime a senha
- ✅ create-admin: criação › recusa senha longa demais (129): sai com 1, não grava nada e não imprime a senha
- ✅ create-admin: criação › recusa e-mail inválido sem gravar nada
- ✅ create-admin: criação › e-mail já cadastrado (inclusive com outra caixa): recusa, orienta o --reset e preserva o hash original
- ✅ create-admin: criação › duas execuções simultâneas com o mesmo e-mail: exatamente uma cria, a outra recebe a mensagem de duplicidade (não um erro cru do Prisma)
- ✅ create-admin: redefinição de senha (--reset) › troca a senha, incrementa tokenVersion, derruba sessões abertas e não imprime as senhas
- ✅ create-admin: redefinição de senha (--reset) › --reset de e-mail inexistente: erro claro e nada é criado
- ✅ create-admin: redefinição de senha (--reset) › --reset com senha fraca não altera o hash existente
- ✅ create-admin: falhas de conexão, configuração e entrada › banco inacessível: mensagem clara, código 1, sem vazar a senha do banco, a URL nem a senha do administrador
- ✅ create-admin: falhas de conexão, configuração e entrada › usuário/senha do banco recusados: mensagem específica e sem vazar segredos
- ✅ create-admin: falhas de conexão, configuração e entrada › configuração inválida (sem JWT_SECRET): lista o NOME da variável, sem stack trace
- ✅ create-admin: falhas de conexão, configuração e entrada › entrada encerrada antes da resposta (Ctrl+D / pipe fechado): falha com código 1 em vez de "sucesso" silencioso
- ✅ create-admin: falhas de conexão, configuração e entrada › banco sem as tabelas (migrations não aplicadas): orienta rodar db:migrate:deploy
- ✅ Não existe cadastro público de administradores › visitante: POST /api/auth/register não cria nada (404 ou 401)
- ✅ Não existe cadastro público de administradores › visitante: POST /api/auth/signup não cria nada (404 ou 401)
- ✅ Não existe cadastro público de administradores › visitante: POST /api/register não cria nada (404 ou 401)
- ✅ Não existe cadastro público de administradores › visitante: POST /api/signup não cria nada (404 ou 401)
- ✅ Não existe cadastro público de administradores › visitante: POST /api/admins não cria nada (404 ou 401)
- ✅ Não existe cadastro público de administradores › visitante: POST /api/users não cria nada (404 ou 401)
- ✅ Não existe cadastro público de administradores › visitante: POST /api/admin/register não cria nada (404 ou 401)
- ✅ Não existe cadastro público de administradores › visitante: POST /api/admin/users não cria nada (404 ou 401)
- ✅ Não existe cadastro público de administradores › até um administrador autenticado não tem rota pública de cadastro: POST /api/auth/register → 404
- ✅ Não existe cadastro público de administradores › até um administrador autenticado não tem rota pública de cadastro: POST /api/auth/signup → 404
- ✅ Não existe cadastro público de administradores › até um administrador autenticado não tem rota pública de cadastro: POST /api/register → 404
- ✅ Não existe cadastro público de administradores › até um administrador autenticado não tem rota pública de cadastro: POST /api/signup → 404
- ✅ Não existe cadastro público de administradores › até um administrador autenticado não tem rota pública de cadastro: POST /api/admins → 404
- ✅ Não existe cadastro público de administradores › até um administrador autenticado não tem rota pública de cadastro: POST /api/users → 404
- ✅ Não existe cadastro público de administradores › até um administrador autenticado não tem rota pública de cadastro: POST /api/admin/register → 404
- ✅ Não existe cadastro público de administradores › até um administrador autenticado não tem rota pública de cadastro: POST /api/admin/users → 404

### `tests/database.test.ts` (33/33)

- ✅ Restrições do banco de dados (migrations reais) › e-mail de administrador é único
- ✅ Restrições do banco de dados (migrations reais) › chave estrangeira: notícia exige categoria existente
- ✅ Restrições do banco de dados (migrations reais) › ON DELETE RESTRICT: não apaga categoria que tem notícias
- ✅ Restrições do banco de dados (migrations reais) › CHECK: notícia PUBLISHED sem publishedAt é rejeitada pelo banco
- ✅ Restrições do banco de dados (migrations reais) › CHECK: rascunho com publishedAt é rejeitado pelo banco
- ✅ Restrições do banco de dados (migrations reais) › CHECK: também vale em UPDATE (não dá para despublicar mantendo a data, nem publicar sem data)
- ✅ Restrições do banco de dados (migrations reais) › CHECK: os dois estados coerentes (PUBLISHED com data, DRAFT sem data) são aceitos
- ✅ Helper createNews (precisão dos testes de banco) › sem a chave publishedAt: PUBLISHED recebe uma data e DRAFT fica null
- ✅ Helper createNews (precisão dos testes de banco) › publishedAt informado é gravado exatamente como veio (não é substituído por uma data automática)
- ✅ Utilitários › sanitizeText remove tags e scripts, mantendo o texto
- ✅ Utilitários › slugify remove acentos e símbolos
- ✅ Utilitários › hasImageSignature reconhece JPEG/PNG/WebP e rejeita o resto
- ✅ hasImageSignature (verificação positiva dos três formatos) › reconhece assinatura de PNG
- ✅ hasImageSignature (verificação positiva dos três formatos) › reconhece assinatura de JPEG (JFIF, FF D8 FF E0)
- ✅ hasImageSignature (verificação positiva dos três formatos) › reconhece assinatura de JPEG (Exif, FF D8 FF E1)
- ✅ hasImageSignature (verificação positiva dos três formatos) › reconhece assinatura de WebP (RIFF....WEBP)
- ✅ hasImageSignature (verificação positiva dos três formatos) › reconhece o arquivo real valid.png
- ✅ hasImageSignature (verificação positiva dos três formatos) › reconhece o arquivo real valid-interlaced.png
- ✅ hasImageSignature (verificação positiva dos três formatos) › reconhece o arquivo real valid.jpg
- ✅ hasImageSignature (verificação positiva dos três formatos) › reconhece o arquivo real valid-progressive.jpg
- ✅ hasImageSignature (verificação positiva dos três formatos) › reconhece o arquivo real valid.webp
- ✅ hasImageSignature (verificação positiva dos três formatos) › reconhece o arquivo real valid-lossless.webp
- ✅ hasImageSignature (verificação positiva dos três formatos) › recusa PNG com a assinatura incompleta (7 bytes)
- ✅ hasImageSignature (verificação positiva dos três formatos) › recusa PNG com um byte da assinatura trocado
- ✅ hasImageSignature (verificação positiva dos três formatos) › recusa PNG só com a assinatura, sem nenhum conteúdo
- ✅ hasImageSignature (verificação positiva dos três formatos) › recusa JPEG só com FF D8 (2 bytes)
- ✅ hasImageSignature (verificação positiva dos três formatos) › recusa JPEG com FF D8 mas sem o terceiro FF
- ✅ hasImageSignature (verificação positiva dos três formatos) › recusa RIFF que não é WebP (WAVE)
- ✅ hasImageSignature (verificação positiva dos três formatos) › recusa WebP com a etiqueta trocada (WEBX)
- ✅ hasImageSignature (verificação positiva dos três formatos) › recusa GIF
- ✅ hasImageSignature (verificação positiva dos três formatos) › recusa PDF
- ✅ hasImageSignature (verificação positiva dos três formatos) › recusa SVG
- ✅ hasImageSignature (verificação positiva dos três formatos) › recusa texto comum

### `tests/dbBuildStep.test.ts` (7/7)

- ✅ db-build-step: quem pode aplicar migrations e seed no build › Vercel Production aplica migrations e seed
- ✅ db-build-step: quem pode aplicar migrations e seed no build › Vercel Preview NUNCA aplica migrations nem seed (Previews compartilham o banco de produção)
- ✅ db-build-step: quem pode aplicar migrations e seed no build › Vercel Development também não altera o banco
- ✅ db-build-step: quem pode aplicar migrations e seed no build › na Vercel sem VERCEL_ENV definido, falha para o lado seguro (não aplica)
- ✅ db-build-step: quem pode aplicar migrations e seed no build › VERCEL_ENV=production sem VERCEL=1 é tratado como fora da Vercel (CI/local), comportamento inalterado
- ✅ db-build-step: quem pode aplicar migrations e seed no build › CI e máquina local continuam aplicando migrations e seed
- ✅ db-build-step: quem pode aplicar migrations e seed no build › a mensagem nunca contém URL de conexão

### `tests/news.test.ts` (31/31)

- ✅ Cadastro de notícia › cria notícia válida: 201, sempre como RASCUNHO e sem data de publicação
- ✅ Cadastro de notícia › ignora campos que o cliente não deveria controlar (status, publishedAt, id)
- ✅ Cadastro de notícia › validação: título ausente retorna 400 apontando o campo
- ✅ Cadastro de notícia › validação: título curto demais retorna 400 apontando o campo
- ✅ Cadastro de notícia › validação: resumo curto demais retorna 400 apontando o campo
- ✅ Cadastro de notícia › validação: conteúdo curto demais retorna 400 apontando o campo
- ✅ Cadastro de notícia › validação: conteúdo gigante retorna 400 apontando o campo
- ✅ Cadastro de notícia › validação: imagem de domínio externo retorna 400 apontando o campo
- ✅ Cadastro de notícia › validação: imagem http (sem TLS) retorna 400 apontando o campo
- ✅ Cadastro de notícia › validação: imagem javascript: retorna 400 apontando o campo
- ✅ Cadastro de notícia › validação: categoria com tipo errado retorna 400 apontando o campo
- ✅ Cadastro de notícia › validação: categoria negativa retorna 400 apontando o campo
- ✅ Cadastro de notícia › categoria inexistente retorna 400 INVALID_CATEGORY
- ✅ Cadastro de notícia › remove HTML/scripts do texto antes de salvar (proteção contra XSS armazenado)
- ✅ Cadastro de notícia › texto com SQL é salvo literalmente (consultas parametrizadas) e o banco continua intacto
- ✅ Edição de notícia › edita os dados e atualiza updatedAt
- ✅ Edição de notícia › editar notícia inexistente retorna 404
- ✅ Edição de notícia › editar com dados inválidos retorna 400 e não altera o registro
- ✅ Edição de notícia › identificador inválido na URL retorna 400 (e não chega ao banco)
- ✅ Exclusão de notícia › exclui e a notícia deixa de existir
- ✅ Exclusão de notícia › excluir notícia inexistente retorna 404
- ✅ Publicação e despublicação › publicar define status PUBLISHED e publishedAt; a notícia aparece no portal público
- ✅ Publicação e despublicação › publicar duas vezes é idempotente e mantém a data original
- ✅ Publicação e despublicação › despublicar volta para RASCUNHO, limpa publishedAt e some do portal público
- ✅ Publicação e despublicação › publicar/despublicar notícia inexistente retorna 404
- ✅ Listagem pública › lista SOMENTE notícias publicadas, sem expor rascunhos nem o conteúdo completo
- ✅ Listagem pública › pagina os resultados (mais recentes primeiro) e informa os totais
- ✅ Listagem pública › filtra por categoria (slug)
- ✅ Listagem pública › parâmetros de consulta inválidos retornam 400 (inclusive tentativa de SQL Injection)
- ✅ Listagem pública › detalhe público traz o conteúdo completo; rascunho e inexistente retornam 404
- ✅ Listagem administrativa › mostra rascunhos e publicadas, com filtro por status

### `tests/passwordReset.test.ts` (5/5)

- ✅ Recuperação de senha administrativa › responde de forma genérica para e-mail existente e inexistente
- ✅ Recuperação de senha administrativa › armazena somente o hash do token e redefine a senha com token válido
- ✅ Recuperação de senha administrativa › não cria token ativo quando o provedor de e-mail falha
- ✅ Recuperação de senha administrativa › recusa token inválido e senha fraca
- ✅ Recuperação de senha administrativa › exige cabeçalho anti-CSRF para solicitar recuperação

### `tests/persistentRateLimit.test.ts` (1/1)

- ✅ Rate limit persistente em operações de autenticação › compartilha o limite entre instâncias diferentes da aplicação

### `tests/security.test.ts` (6/6)

- ✅ Cabeçalhos e comportamento de segurança › envia cabeçalhos do Helmet e não revela o framework (X-Powered-By)
- ✅ Cabeçalhos e comportamento de segurança › CORS: libera apenas origens permitidas
- ✅ Cabeçalhos e comportamento de segurança › rota inexistente retorna 404 em JSON padronizado
- ✅ Cabeçalhos e comportamento de segurança › JSON malformado retorna 400 sem detalhes internos
- ✅ Cabeçalhos e comportamento de segurança › corpo acima do limite retorna 413
- ✅ Cabeçalhos e comportamento de segurança › erro inesperado vira 500 genérico: sem stack trace, SQL ou segredos na resposta

### `tests/testDatabaseSafety.test.ts` (39/39)

- ✅ Banco de testes: validação da URL (feita antes de qualquer conexão) › aceita: URL local padrão do projeto
- ✅ Banco de testes: validação da URL (feita antes de qualquer conexão) › aceita: local com sslmode
- ✅ Banco de testes: validação da URL (feita antes de qualquer conexão) › aceita: 127.0.0.1
- ✅ Banco de testes: validação da URL (feita antes de qualquer conexão) › aceita: IPv6 local
- ✅ Banco de testes: validação da URL (feita antes de qualquer conexão) › recusa: nome sem o sufixo _test
- ✅ Banco de testes: validação da URL (feita antes de qualquer conexão) › recusa: banco "postgres" padrão
- ✅ Banco de testes: validação da URL (feita antes de qualquer conexão) › recusa: sem nome de banco
- ✅ Banco de testes: validação da URL (feita antes de qualquer conexão) › recusa: sem host
- ✅ Banco de testes: validação da URL (feita antes de qualquer conexão) › recusa: ?host= que redirecionaria a conexão para outro servidor
- ✅ Banco de testes: validação da URL (feita antes de qualquer conexão) › recusa: ?hostaddr=
- ✅ Banco de testes: validação da URL (feita antes de qualquer conexão) › recusa: ?dbname= que trocaria o banco
- ✅ Banco de testes: validação da URL (feita antes de qualquer conexão) › recusa: ?options=
- ✅ Banco de testes: validação da URL (feita antes de qualquer conexão) › recusa: protocolo que não é PostgreSQL
- ✅ Banco de testes: validação da URL (feita antes de qualquer conexão) › recusa: texto que não é URL
- ✅ Banco de testes: validação da URL (feita antes de qualquer conexão) › as mensagens de erro nunca contêm a senha da URL
- ✅ Banco de testes: validação da URL (feita antes de qualquer conexão) › bancos remotos › são recusados por padrão, com instrução de como autorizar
- ✅ Banco de testes: validação da URL (feita antes de qualquer conexão) › bancos remotos › a autorização precisa citar exatamente o host (outro host não vale)
- ✅ Banco de testes: validação da URL (feita antes de qualquer conexão) › bancos remotos › com autorização, exige conexão criptografada
- ✅ Banco de testes: validação da URL (feita antes de qualquer conexão) › bancos remotos › com autorização do host e sslmode=require, a URL passa (o marcador ainda é exigido no banco)
- ✅ Banco de testes: validação da URL (feita antes de qualquer conexão) › banco de produção › recusa quando o banco de teste é o mesmo de DATABASE_URL/DIRECT_URL (mesmo host, porta e nome)
- ✅ Banco de testes: validação da URL (feita antes de qualquer conexão) › banco de produção › reconhece o mesmo banco do Neon pela URL pooled e pela direta
- ✅ Banco de testes: validação da URL (feita antes de qualquer conexão) › banco de produção › aceita quando o banco de produção é outro (nome diferente)
- ✅ Banco de testes: validação da URL (feita antes de qualquer conexão) › banco de produção › productionDatabaseUrls coleta DATABASE_URL e DIRECT_URL, sem incluir a própria URL de teste
- ✅ Banco de testes: validação da URL (feita antes de qualquer conexão) › banco de produção › productionDatabaseUrls também coleta DATABASE_URL_UNPOOLED (conexão direta da integração Neon)
- ✅ Banco de testes: validação da URL (feita antes de qualquer conexão) › banco de produção › recusa quando o banco de teste é o mesmo de DATABASE_URL_UNPOOLED
- ✅ Banco de testes: validação com o banco conectado (somente leitura) › aceita um banco local de teste vazio ou só com as tabelas do projeto
- ✅ Banco de testes: validação com o banco conectado (somente leitura) › recusa se o banco realmente conectado não termina com _test (mesmo que a URL dissesse que sim)
- ✅ Banco de testes: validação com o banco conectado (somente leitura) › recusa banco com tabelas que não são do projeto (dados alheios seriam apagados)
- ✅ Banco de testes: validação com o banco conectado (somente leitura) › banco remoto exige o marcador gravado pelo dono do banco
- ✅ Banco de testes: validação com o banco conectado (somente leitura) › banco local não exige o marcador
- ✅ prepareTestDatabase: a validação vem ANTES de qualquer conexão ou comando destrutivo › banco sem o sufixo _test: lança erro SEM abrir conexão
- ✅ prepareTestDatabase: a validação vem ANTES de qualquer conexão ou comando destrutivo › ?host= apontando para outro servidor: lança erro SEM abrir conexão
- ✅ prepareTestDatabase: a validação vem ANTES de qualquer conexão ou comando destrutivo › host remoto sem autorização: lança erro SEM abrir conexão
- ✅ prepareTestDatabase: a validação vem ANTES de qualquer conexão ou comando destrutivo › recusa o mesmo banco de DIRECT_URL sem abrir conexão
- ✅ prepareTestDatabase: a validação vem ANTES de qualquer conexão ou comando destrutivo › banco com tabelas alheias: conecta, só lê e recusa — nenhum comando destrutivo é executado
- ✅ prepareTestDatabase: a validação vem ANTES de qualquer conexão ou comando destrutivo › banco conectado com nome diferente do esperado: recusa sem executar comandos destrutivos
- ✅ prepareTestDatabase: a validação vem ANTES de qualquer conexão ou comando destrutivo › banco remoto autorizado mas sem o marcador: recusa antes de destruir
- ✅ prepareTestDatabase: a validação vem ANTES de qualquer conexão ou comando destrutivo › caminho feliz (banco local descartável): as leituras acontecem ANTES do DROP, e só então as migrations rodam
- ✅ prepareTestDatabase: a validação vem ANTES de qualquer conexão ou comando destrutivo › caminho feliz em banco remoto autorizado e marcado também funciona

### `tests/upload.test.ts` (88/88)

- ✅ Upload de imagens › aceita PNG válido e devolve a URL do Cloudinary
- ✅ Upload de imagens › aceita JPEG e WebP válidos
- ✅ Upload de imagens › recusa tipo de arquivo não permitido (PDF, texto, SVG)
- ✅ Upload de imagens › recusa arquivo que finge ser imagem (Content-Type image/png, mas bytes de outro formato)
- ✅ Upload de imagens › recusa arquivo maior que 4 MB com 413
- ✅ Upload de imagens › retorna 400 quando nenhum arquivo é enviado
- ✅ Upload de imagens › visitante sem login não consegue enviar imagens (401)
- ✅ Upload de imagens › falha do Cloudinary vira 502 com mensagem clara e SEM vazar detalhes internos
- ✅ Upload: arquivos vazios › arquivo de 0 bytes (vazio.png) é recusado com 400 INVALID_IMAGE
- ✅ Upload: arquivos vazios › arquivo de 0 bytes (vazio.jpg) é recusado com 400 INVALID_IMAGE
- ✅ Upload: arquivos vazios › arquivo de 0 bytes (vazio.webp) é recusado com 400 INVALID_IMAGE
- ✅ Upload: arquivos vazios › parte de arquivo sem nome (formulário enviado sem escolher arquivo) retorna 400 FILE_REQUIRED
- ✅ Upload: arquivos vazios › requisição sem multipart (corpo JSON) retorna 400 FILE_REQUIRED
- ✅ Upload: arquivos vazios › multipart sem nenhuma parte retorna 400 FILE_REQUIRED
- ✅ Upload: arquivos vazios › PNG com só a assinatura (8 bytes) é recusado
- ✅ Upload: arquivos vazios › JPEG com só a assinatura (3 bytes) é recusado
- ✅ Upload: arquivos vazios › arquivo de 1 byte é recusado
- ✅ Upload: múltiplos arquivos › dois arquivos válidos no campo "image" são recusados; nenhum é enviado
- ✅ Upload: múltiplos arquivos › três arquivos válidos são recusados
- ✅ Upload: múltiplos arquivos › um arquivo válido acompanhado de um vazio também é recusado
- ✅ Upload: múltiplos arquivos › arquivo válido enviado em um campo com outro nome ("file") é recusado
- ✅ Upload: múltiplos arquivos › arquivo em "image" mais um arquivo em outro campo é recusado
- ✅ Upload: múltiplos arquivos › um único arquivo válido continua sendo aceito (controle positivo)
- ✅ Upload: integridade do conteúdo da imagem › aceita PNG real (gerado por encoder de verdade) e envia os bytes originais
- ✅ Upload: integridade do conteúdo da imagem › aceita PNG entrelaçado (Adam7) real (gerado por encoder de verdade) e envia os bytes originais
- ✅ Upload: integridade do conteúdo da imagem › aceita JPEG baseline real (gerado por encoder de verdade) e envia os bytes originais
- ✅ Upload: integridade do conteúdo da imagem › aceita JPEG progressivo real (gerado por encoder de verdade) e envia os bytes originais
- ✅ Upload: integridade do conteúdo da imagem › aceita WebP com perdas real (gerado por encoder de verdade) e envia os bytes originais
- ✅ Upload: integridade do conteúdo da imagem › aceita WebP sem perdas real (gerado por encoder de verdade) e envia os bytes originais
- ✅ Upload: integridade do conteúdo da imagem › não recusa PNG válido que traga bytes extras no final (ex.: dados de HDR/MPF de celular)
- ✅ Upload: integridade do conteúdo da imagem › não recusa JPEG válido que traga bytes extras no final (ex.: dados de HDR/MPF de celular)
- ✅ Upload: integridade do conteúdo da imagem › não recusa WebP válido que traga bytes extras no final (ex.: dados de HDR/MPF de celular)
- ✅ Upload: integridade do conteúdo da imagem › PNG com assinatura válida e conteúdo inválido › recusa PNG truncado na metade
- ✅ Upload: integridade do conteúdo da imagem › PNG com assinatura válida e conteúdo inválido › recusa PNG sem o chunk final IEND (últimos 12 bytes removidos)
- ✅ Upload: integridade do conteúdo da imagem › PNG com assinatura válida e conteúdo inválido › recusa PNG com o último byte removido
- ✅ Upload: integridade do conteúdo da imagem › PNG com assinatura válida e conteúdo inválido › recusa PNG somente assinatura + IHDR válido (sem dados de imagem)
- ✅ Upload: integridade do conteúdo da imagem › PNG com assinatura válida e conteúdo inválido › recusa PNG IHDR + IEND, sem nenhum IDAT
- ✅ Upload: integridade do conteúdo da imagem › PNG com assinatura válida e conteúdo inválido › recusa PNG assinatura PNG seguida de zeros
- ✅ Upload: integridade do conteúdo da imagem › PNG com assinatura válida e conteúdo inválido › recusa PNG CRC do IHDR corrompido (largura alterada sem recalcular o CRC)
- ✅ Upload: integridade do conteúdo da imagem › PNG com assinatura válida e conteúdo inválido › recusa PNG CRC do IDAT corrompido (um byte alterado dentro dos dados)
- ✅ Upload: integridade do conteúdo da imagem › PNG com assinatura válida e conteúdo inválido › recusa PNG com o campo CRC do IHDR errado (dados íntegros)
- ✅ Upload: integridade do conteúdo da imagem › PNG com assinatura válida e conteúdo inválido › recusa PNG com o campo CRC do IDAT errado (dados íntegros)
- ✅ Upload: integridade do conteúdo da imagem › PNG com assinatura válida e conteúdo inválido › recusa PNG IDAT com bytes inválidos e CRC recalculado (fluxo zlib inválido)
- ✅ Upload: integridade do conteúdo da imagem › PNG com assinatura válida e conteúdo inválido › recusa PNG altura do IHDR dobrada com CRC recalculado (dados não batem com o cabeçalho)
- ✅ Upload: integridade do conteúdo da imagem › PNG com assinatura válida e conteúdo inválido › recusa PNG chunk crítico desconhecido com CRC válido
- ✅ Upload: integridade do conteúdo da imagem › PNG com assinatura válida e conteúdo inválido › recusa PNG com dimensões absurdas (30000x30000) com mensagem específica
- ✅ Upload: integridade do conteúdo da imagem › PNG com assinatura válida e conteúdo inválido › recusa "bomba de descompressão": IDAT real que expande muito além do que o cabeçalho declara
- ✅ Upload: integridade do conteúdo da imagem › PNG com assinatura válida e conteúdo inválido › registra no log do servidor o motivo da rejeição (para diagnosticar falsas rejeições)
- ✅ Upload: integridade do conteúdo da imagem › JPEG com assinatura válida e conteúdo inválido › recusa JPEG truncado na metade
- ✅ Upload: integridade do conteúdo da imagem › JPEG com assinatura válida e conteúdo inválido › recusa JPEG sem o marcador final EOI
- ✅ Upload: integridade do conteúdo da imagem › JPEG com assinatura válida e conteúdo inválido › recusa JPEG assinatura JPEG seguida de zeros
- ✅ Upload: integridade do conteúdo da imagem › JPEG com assinatura válida e conteúdo inválido › recusa JPEG somente cabeçalhos (sem dados de imagem)
- ✅ Upload: integridade do conteúdo da imagem › JPEG com assinatura válida e conteúdo inválido › recusa JPEG cabeçalhos + EOI, sem nenhum scan de imagem
- ✅ Upload: integridade do conteúdo da imagem › JPEG com assinatura válida e conteúdo inválido › recusa JPEG segmento DQT com tamanho maior que o arquivo
- ✅ Upload: integridade do conteúdo da imagem › JPEG com assinatura válida e conteúdo inválido › recusa JPEG sem o segmento de frame (SOF)
- ✅ Upload: integridade do conteúdo da imagem › JPEG com assinatura válida e conteúdo inválido › recusa JPEG progressivo truncado a 75%
- ✅ Upload: integridade do conteúdo da imagem › WebP com assinatura válida e conteúdo inválido › recusa WebP truncado na metade
- ✅ Upload: integridade do conteúdo da imagem › WebP com assinatura válida e conteúdo inválido › recusa WebP com o tamanho RIFF maior que o arquivo (últimos bytes removidos)
- ✅ Upload: integridade do conteúdo da imagem › WebP com assinatura válida e conteúdo inválido › recusa WebP assinatura RIFF/WEBP seguida de zeros
- ✅ Upload: integridade do conteúdo da imagem › WebP com assinatura válida e conteúdo inválido › recusa WebP VP8 com código de início corrompido
- ✅ Upload: integridade do conteúdo da imagem › WebP com assinatura válida e conteúdo inválido › recusa WebP VP8L com assinatura do bitstream corrompida
- ✅ Upload: integridade do conteúdo da imagem › WebP com assinatura válida e conteúdo inválido › recusa WebP com primeiro chunk desconhecido
- ✅ Upload: integridade do conteúdo da imagem › WebP com assinatura válida e conteúdo inválido › recusa WebP com chunk VP8 declarando tamanho maior que o arquivo
- ✅ Upload: erros internos não expõem dados sensíveis › falha do Cloudinary (Error com credenciais e token na mensagem) vira 502 genérico, sem vazar nada
- ✅ Upload: erros internos não expõem dados sensíveis › falha do Cloudinary (objeto simples (formato do SDK do Cloudinary, não é Error)) vira 502 genérico, sem vazar nada
- ✅ Upload: erros internos não expõem dados sensíveis › falha do Cloudinary (string solta) vira 502 genérico, sem vazar nada
- ✅ Upload: erros internos não expõem dados sensíveis › falha do Cloudinary (Error com propriedades extras sensíveis) vira 502 genérico, sem vazar nada
- ✅ Upload: erros internos não expõem dados sensíveis › falha do Cloudinary (rejeição sem valor (undefined)) vira 502 genérico, sem vazar nada
- ✅ Upload: erros internos não expõem dados sensíveis › o log do servidor (Error com credenciais e token na mensagem) não contém credenciais nem tokens
- ✅ Upload: erros internos não expõem dados sensíveis › o log do servidor (objeto simples (formato do SDK do Cloudinary, não é Error)) não contém credenciais nem tokens
- ✅ Upload: erros internos não expõem dados sensíveis › o log do servidor (string solta) não contém credenciais nem tokens
- ✅ Upload: erros internos não expõem dados sensíveis › o log do servidor (Error com propriedades extras sensíveis) não contém credenciais nem tokens
- ✅ Upload: erros internos não expõem dados sensíveis › o log do servidor (rejeição sem valor (undefined)) não contém credenciais nem tokens
- ✅ Upload: erros internos não expõem dados sensíveis › o log substitui os segredos por [REDACTED] e mantém o diagnóstico (status HTTP) para o operador
- ✅ Upload: erros internos não expõem dados sensíveis › erros de validação do arquivo não revelam detalhes internos (CRC, offsets, caminhos)
- ✅ Upload: limite de 25 megapixels › o limite configurado é 25.000.000 pixels e 20.000 px por lado
- ✅ Upload: limite de 25 megapixels › PNG abaixo do limite (5000 × 4999 = 24.995.000 px) é aceito e enviado intacto
- ✅ Upload: limite de 25 megapixels › JPEG abaixo do limite (5000 × 4999 = 24.995.000 px) é aceito e enviado intacto
- ✅ Upload: limite de 25 megapixels › WebP abaixo do limite (5000 × 4999 = 24.995.000 px) é aceito e enviado intacto
- ✅ Upload: limite de 25 megapixels › PNG exatamente no limite (5000 × 5000 = 25.000.000 px) é aceito
- ✅ Upload: limite de 25 megapixels › JPEG exatamente no limite (5000 × 5000 = 25.000.000 px) é aceito
- ✅ Upload: limite de 25 megapixels › WebP exatamente no limite (5000 × 5000 = 25.000.000 px) é aceito
- ✅ Upload: limite de 25 megapixels › PNG acima do limite (5000 × 5001 = 25.005.000 px) é recusado com mensagem clara, sem chamar o Cloudinary
- ✅ Upload: limite de 25 megapixels › JPEG acima do limite (5000 × 5001 = 25.005.000 px) é recusado com mensagem clara, sem chamar o Cloudinary
- ✅ Upload: limite de 25 megapixels › WebP acima do limite (5000 × 5001 = 25.005.000 px) é recusado com mensagem clara, sem chamar o Cloudinary
- ✅ Upload: limite de 25 megapixels › o log do servidor registra as dimensões da imagem recusada
- ✅ Upload: limite de 25 megapixels › o limite por lado continua valendo mesmo com poucos pixels: 20.001 × 1 (PNG real) é recusado
- ✅ Upload: limite de 25 megapixels › controle positivo do limite por lado: 20.000 × 1 (PNG real) é aceito

### `tests/uploadNotConfigured.test.ts` (16/16)

- ✅ Upload com Cloudinary não configurado › nenhuma credencial definida: retorna 503 UPLOAD_NOT_CONFIGURED e não chama o Cloudinary
- ✅ Upload com Cloudinary não configurado › todas as credenciais vazias: retorna 503 UPLOAD_NOT_CONFIGURED e não chama o Cloudinary
- ✅ Upload com Cloudinary não configurado › só o cloud name: retorna 503 UPLOAD_NOT_CONFIGURED e não chama o Cloudinary
- ✅ Upload com Cloudinary não configurado › cloud name e API key, sem API secret (configuração parcial): retorna 503 UPLOAD_NOT_CONFIGURED e não chama o Cloudinary
- ✅ Upload com Cloudinary não configurado › só o API secret: retorna 503 UPLOAD_NOT_CONFIGURED e não chama o Cloudinary
- ✅ Upload com Cloudinary não configurado › API secret em branco (espaços não contam como credencial): retorna 503 UPLOAD_NOT_CONFIGURED e não chama o Cloudinary
- ✅ Upload com Cloudinary não configurado › nenhuma credencial definida: a resposta não revela nomes de variáveis nem valores de credenciais
- ✅ Upload com Cloudinary não configurado › todas as credenciais vazias: a resposta não revela nomes de variáveis nem valores de credenciais
- ✅ Upload com Cloudinary não configurado › só o cloud name: a resposta não revela nomes de variáveis nem valores de credenciais
- ✅ Upload com Cloudinary não configurado › cloud name e API key, sem API secret (configuração parcial): a resposta não revela nomes de variáveis nem valores de credenciais
- ✅ Upload com Cloudinary não configurado › só o API secret: a resposta não revela nomes de variáveis nem valores de credenciais
- ✅ Upload com Cloudinary não configurado › API secret em branco (espaços não contam como credencial): a resposta não revela nomes de variáveis nem valores de credenciais
- ✅ Upload com Cloudinary não configurado › o log do servidor diz QUAIS variáveis faltam (só os nomes, nunca os valores configurados)
- ✅ Upload com Cloudinary não configurado › credencial com espaços/quebra de linha nas pontas é aceita depois do trim (colagem acidental no painel)
- ✅ Upload com Cloudinary não configurado › imagem inválida continua recebendo 400 (o conteúdo é validado antes de tentar o Cloudinary)
- ✅ Upload com Cloudinary não configurado › controle positivo: com as três credenciais o SDK É chamado e o upload retorna 201

## 3. Verificações automatizadas fora da suíte

> As seções 3 a 6 registram verificações feitas numa versão anterior do projeto, antes do Prisma 7, do rate limit persistente e da remoção de administradores. Os scripts continuam em `docs/verificacao-e2e`.

### 3.1 Roteiro de navegador de ponta a ponta (32/32)

`docs/verificacao-e2e/e2e.py`, com Chromium contra frontend (Vite) + **API Express real** + **PostgreSQL real**. **Simulado:** apenas o envio ao Cloudinary e as imagens do CDN. Cenários:

1. ✅ Portal público vazio mostra estado vazio amigável
2. ✅ /admin sem login redireciona para a tela de login
3. ✅ Login com senha errada mostra mensagem clara
4. ✅ Login com campos vazios mostra aviso
5. ✅ Login válido entra no painel
6. ✅ Cookie de sessão é HttpOnly + SameSite=Strict e JavaScript não consegue lê-lo
7. ✅ Painel vazio mostra convite para criar a primeira notícia
8. ✅ Categorias: criar, renomear e excluir
9. ✅ Categoria duplicada mostra erro 409 em mensagem clara
10. ✅ Formulário: campos obrigatórios e mensagens de validação do servidor
11. ✅ Upload: arquivo falso (texto com extensão .png) é recusado pelo servidor
12. ✅ Upload: PDF recusado pelo navegador; arquivo >4 MB recusado
13. ✅ Upload direto na API (sem passar pela interface): >4 MB = 413, PDF = 400, falso = 400, válido = 201
14. ✅ Cadastro pela interface: “Prefeitura anuncia novo plano de mobilidade…” (salvar e publicar) com upload de imagem
15. ✅ Cadastro pela interface: “Startups da região batem recorde…” (salvar e publicar) com upload de imagem
16. ✅ Cadastro pela interface: “Time local vence e assume a liderança…” (salvar e publicar) com upload de imagem
17. ✅ Cadastro pela interface: “Rascunho que não deve aparecer…” (salvar rascunho) com upload de imagem
18. ✅ Painel lista as 4 notícias com status corretos
19. ✅ Portal público: mostra só as publicadas (rascunho não aparece)
20. ✅ Página individual mostra conteúdo completo em parágrafos
21. ✅ Notícia inexistente / rascunho no endereço público mostra "não encontrada"
22. ✅ Filtro por categoria no menu
23. ✅ Paginação (12 notícias publicadas criadas pela API autenticada → 2 páginas)
24. ✅ Editar notícia pelo painel
25. ✅ Despublicar tira do portal; publicar de novo devolve
26. ✅ Excluir notícia com confirmação (cancelar não exclui)
27. ✅ XSS: título/conteúdo com HTML malicioso é limpo e nada executa no portal
28. ✅ Erro de comunicação com a API mostra mensagem e botão "Tentar novamente"
29. ✅ Layout mobile (390px) do portal e do painel
30. ✅ Logout encerra a sessão; /admin volta ao login
31. ✅ Token antigo (copiado antes do logout) NÃO funciona mais no servidor
32. ✅ Rate limit: 11ª tentativa de login errada recebe mensagem de bloqueio (429)

Também: nenhum erro inesperado no console; XSS (`<img onerror>`, `<script>`, `javascript:`) não executa.

### 3.2 Resiliência, celular e acessibilidade (`docs/verificacao-e2e/a11y.py`)

Executado **antes** e **depois** das correções do frontend:

| Verificação | Antes | Depois |
|---|---|---|
| Sem rolagem horizontal (1280, 390 e 320 px) | 3/3 | 3/3 |
| Falha de REDE em /auth/me não manda para o login (mostra erro + "Tentar novamente") e a tentativa seguinte recupera | falhou | passou |
| Login OK depois da falha de rede | passou | passou |
| Falha de REDE no logout: continua autenticado no painel e avisa o erro (não finge que saiu) | falhou | passou |
| Erro 500 do servidor no logout: mesma coisa (sessão mantida, erro visível) | falhou | passou |
| Depois que o servidor volta, o logout funciona e leva ao login | falhou | passou |
| Falha de rede ao SALVAR: dados digitados são preservados e os botões voltam a ficar ativos | falhou | passou |
| Falha de rede ao CARREGAR a lista do painel: mostra erro com "Tentar novamente" e recupera | falhou | passou |
| Sessão expirada no meio do uso (401): volta ao login | falhou | passou |
| Violações do axe-core | 15 (`page-has-heading-one`, `label-content-name-mismatch`) | **0** |

(Parte das falhas "antes" é efeito em cascata: depois do primeiro defeito a interface ficava deslogada e os cenários seguintes não encontravam seus elementos.) Menor alvo de toque medido: 34 px.

## 4. Teste de mutação

Para provar que um teste protege de verdade, cada defesa foi quebrada de propósito, **uma por vez**, e a suíte inteira foi executada. O script confere que o arquivo realmente mudou antes de rodar e, depois, restaura o arquivo e confere byte a byte.

**Execução final: 19 quebras contra a suíte final de 300 testes. Todas foram detectadas** (pelo menos 1 teste falhou em cada uma).

| Quebra intencional | Arquivo alterado | Testes que falharam |
|---|---|---|
| Remover requireAdmin das rotas administrativas | `backend/src/routes/adminRoutes.ts` | 15 de 300 |
| Listagem pública incluir rascunhos | `backend/src/repositories/newsRepository.ts` | 2 de 300 |
| Desligar a proteção CSRF | `backend/src/middlewares/csrf.ts` | 3 de 300 |
| Upload sem validação de integridade (só assinatura) | `backend/src/services/uploadService.ts` | 38 de 300 |
| Log do upload sem redação de segredos | `backend/src/services/uploadService.ts` | 4 de 300 |
| Sem limite de dimensões da imagem | `backend/src/lib/imageIntegrity.ts` | 6 de 300 |
| PNG sem conferir o tamanho descompactado | `backend/src/lib/imageIntegrity.ts` | 1 de 300 |
| PNG sem conferir o CRC | `backend/src/lib/imageIntegrity.ts` | 2 de 300 |
| Credenciais do Cloudinary sem trim | `backend/src/config.ts` | 3 de 300 |
| Sem log das variáveis do Cloudinary ausentes | `backend/src/lib/cloudinary.ts` | 1 de 300 |
| Logout engolindo erro de banco | `backend/src/services/authService.ts` | 2 de 300 |
| Helper createNews com o comportamento antigo (?? new Date()) | `backend/tests/helpers.ts` | 2 de 300 |
| Banco de testes: aceitar ?host= e outros parâmetros na URL | `backend/tests/testEnv.ts` | 5 de 300 |
| Banco de testes: aceitar host remoto sem autorização | `backend/tests/testEnv.ts` | 4 de 300 |
| Banco de testes: pular a verificação com o banco conectado | `backend/tests/prepareTestDatabase.ts` | 3 de 300 |
| db:check-drift comparando o arquivo com ele mesmo | `backend/scripts/check-drift.ts` | 1 de 300 |
| create-admin sem consultar duplicidade antes de gravar | `backend/scripts/create-admin.ts` | 2 de 300 |
| Limite de imagem de volta a 50 megapixels | `backend/src/lib/imageIntegrity.ts` | 5 de 300 |
| Limite de 25 MP exclusivo (recusa exatamente 25.000.000 px) | `backend/src/lib/imageIntegrity.ts` | 3 de 300 |

As duas últimas linhas cobrem o limite de 25 megapixels: voltar para 50 MP, ou tornar o limite exclusivo (recusando exatamente 25.000.000 px), é detectado pelos testes de fronteira.

Histórico relevante: numa rodada anterior, durante a revisão do upload, a quebra "PNG sem conferir o CRC" **não derrubou nenhum teste**. Os casos de CRC existentes corrompiam os dados junto com o CRC, e outra camada do validador os recusava. Foi uma lacuna nos meus próprios testes: criei dois casos em que só o campo CRC está errado, com os dados íntegros, e a mesma quebra passou a ser detectada.

## 5. Imagens: integridade validada contra decodificadores reais

> Executado antes da mudança do limite para 25 MP. As imagens do corpus têm no máximo 257 × 129 px, então o novo limite não altera nenhum veredito abaixo. O limite em si é testado na suíte (seção 2, bloco "Upload: limite de 25 megapixels").

Corpus gerado por três encoders independentes (Pillow, ImageMagick, ffmpeg): PNG (todos os tipos de cor e profundidades, entrelaçado Adam7, paleta), JPEG (baseline, progressivo, 4:4:4/4:2:2/4:2:0, CMYK, cinza, EXIF), WebP (com/sem perdas, alfa, EXIF, animado).

- **Imagens válidas:** 146 de 146 aceitas, com dimensões idênticas às do Pillow. Nenhuma falsa rejeição.
- **Variantes corrompidas (1606):** truncadas em 25/50/75/90 %, sem 1 ou 12 bytes finais, só assinatura + zeros/aleatório, e bits invertidos. Veredito comparado com o do Pillow:

| Formato | Ambos rejeitam | Ambos aceitam | Eu rejeito, Pillow decodifica | Eu aceito, Pillow rejeita |
|---|---|---|---|---|
| PNG | 415 | 0 | 157 | 0 |
| JPEG | 452 | 132 | 5 | 5 |
| WebP | 335 | 65 | 0 | 40 |

Leitura honesta dos números:
- **"Eu rejeito, Pillow decodifica":** são arquivos sem o marcador final (IEND/EOI) ou com CRC/tipo de chunk inválido, que o Pillow tolera (ele não confere o CRC do IDAT). São arquivos incompletos ou corrompidos de fato; a rejeição é intencional.
- **"Eu aceito, Pillow rejeita":** em PNG, **zero**. Em JPEG (5) e WebP (40) são bits invertidos *dentro dos dados comprimidos*, que a validação estrutural **não detecta** (limitação documentada). Nenhuma truncagem passou.

## 6. Verificações manuais (executadas por mim, não repetíveis pela suíte)

- **`create-admin` em pseudo-terminal:** a senha não aparece na tela; confirmação diferente é recusada; Ctrl+D falha com código 1 e "Entrada cancelada"; e-mail duplicado falha **antes** de pedir a senha.
- **Recusa de bancos não descartáveis (vitest real, não o cliente falso):** (1) banco `portal_dev`; (2) URL com `?host=` remoto; (3) host remoto sem autorização; (4) banco `_test` com uma tabela alheia. Todos recusados; as linhas do banco de desenvolvimento e da tabela alheia continuaram intactas.
- **`db:check-drift`:** montagem do comando, recusa de URL pooled e ausência de credenciais nos argumentos são testadas; a execução do Prisma foi tentada e **falhou por falta do binário** (rede bloqueada).
- **Documentação oficial do Prisma** consultada para confirmar que `--from-schema-datasource` compara o banco real com o schema (e não dois arquivos), e que recursos não suportados (como `CHECK`) não aparecem no diff.

## 7. O que ainda não foi testado

| Item | Situação |
|---|---|
| **Frontend sem testes automatizados** | verificado por roteiros de navegador fora da suíte e manualmente em produção |
| **Banco separado por Preview** | a opção da integração Neon + Vercel não salva (a API da Vercel responde 404); os Previews não migram o banco, mas em uso leem e gravam dados reais |
| **Windows, Safari, Firefox, leitores de tela reais** | só Linux + Chromium; o axe é automático e não substitui teste com leitor de tela |
| **Desempenho e carga** | fora do escopo |

## 8. Limitações conhecidas do código

Veja README, seção 18.
