# Banco de dados

PostgreSQL (hospedado no Neon) acessado pelo **Prisma ORM**. Tudo que define o banco está em `database/prisma/`:

| Arquivo | Para que serve |
|---|---|
| `schema.prisma` | Modelo de dados (tabelas, relações, índices) |
| `migrations/` | Histórico versionado, em SQL, de como o banco foi criado/evoluído |
| `seed.ts` | Cria as categorias iniciais (idempotente: pode rodar várias vezes) |

## Diagrama

```mermaid
erDiagram
    Category ||--o{ News : "tem muitas"
    Admin {
        int id PK
        string email UK
        string passwordHash
        int tokenVersion
        datetime createdAt
        datetime updatedAt
    }
    Category {
        int id PK
        string name UK
        string slug UK
        datetime createdAt
    }
    News {
        int id PK
        string title
        string summary
        string content
        string imageUrl
        enum status "DRAFT | PUBLISHED"
        int categoryId FK
        datetime createdAt
        datetime updatedAt
        datetime publishedAt "null se rascunho"
    }
```

## Tabelas

**Admin** – quem pode entrar no painel. Guarda só o **hash** da senha (bcrypt), nunca a senha. `tokenVersion` sobe a cada logout/redefinição de senha e invalida os JWTs antigos.

**Category** – seções do portal. `name` e `slug` são únicos (o slug vira o filtro `?categoria=` do site).

**News** – as notícias. `status` é um *enum* do PostgreSQL (`DRAFT` ou `PUBLISHED`).

## Restrições e índices (e por quê)

| Item | Onde | Motivo |
|---|---|---|
| Chaves primárias (`id` autoincrementado) | as 3 tabelas | identificar cada registro |
| `Admin.email` único | índice `Admin_email_key` | não existem dois admins com o mesmo e-mail |
| `Category.name` e `Category.slug` únicos | índices | evita categorias duplicadas |
| Chave estrangeira `News.categoryId → Category.id` | `ON DELETE RESTRICT` | não dá para apagar uma categoria que ainda tem notícias |
| Índice `(status, publishedAt)` | `News` | acelera a listagem pública (`WHERE status='PUBLISHED' ORDER BY publishedAt DESC`) |
| Índice `categoryId` | `News` | acelera o filtro por categoria e a checagem da chave estrangeira |
| `createdAt` / `updatedAt` | `News`, `Admin` | datas de criação e atualização (`updatedAt` é mantido pelo Prisma) |
| `CHECK News_publication_consistency_chk` | `News` | rascunho **não** pode ter `publishedAt`; publicada **precisa** ter. O banco garante a regra mesmo que um bug no código a esqueça |

## Migrations

1. `20261202000000_init` – cria enum, tabelas, índices e chave estrangeira.
2. `20261202000100_add_news_publication_check` – adiciona a restrição `CHECK` (exemplo de **evolução** do banco: uma nova migration, sem editar a anterior).

Comandos (na raiz do projeto, com `backend/.env` preenchido e `DATABASE_URL_UNPOOLED` configurada):

```bash
npm run db:migrate:deploy   # aplica o que ainda não foi aplicado (produção e dev)
npm run db:migrate:status   # mostra o estado
npm run db:check-drift      # compara o BANCO REAL (DIRECT_URL) com schema.prisma
npm run db:seed             # categorias iniciais
```

Para **criar uma nova migration** quando mudar o `schema.prisma`: `npm run db:migrate:dev` (precisa de um banco de desenvolvimento; o Prisma cria um banco sombra temporário, por isso use um branch do Neon ou um PostgreSQL local — não o de produção).

### O que o `db:check-drift` verifica (e o que não)

Ele roda `prisma migrate diff --config backend/prisma.config.ts --from-config-datasource --to-schema database/prisma/schema.prisma --exit-code` (opções do Prisma 7): **de** = o banco conectado (pela `DATABASE_URL_UNPOOLED`, nunca a URL pooled), **para** = o modelo do `schema.prisma`. Não compara o arquivo com ele mesmo. É somente leitura. Saída `0` = iguais, `2` = diferenças, `1` = erro.

O Prisma **não modela restrições `CHECK`**, então este comando não detecta a ausência da `News_publication_consistency_chk`. Para confirmar no banco:

```sql
SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'News_publication_consistency_chk';
```

> Observação de transparência: as duas migrations foram escritas à mão seguindo o formato que o Prisma gera, e foram aplicadas e exercitadas pelos testes automatizados em um PostgreSQL 16 local. O comando `prisma migrate` em si (que depende de um binário baixado da internet) **não** pôde ser executado no ambiente em que o projeto foi construído; por isso o `db:check-drift` é a verificação recomendada na sua máquina.

## Como a aplicação acessa o banco

O backend usa **consultas parametrizadas via Prisma** (nunca monta SQL concatenando texto do usuário), o que elimina a classe de ataques de SQL Injection. A conexão de runtime usa a URL *pooled* do Neon (`DATABASE_URL`); as migrations usam a URL direta (`DIRECT_URL`).
