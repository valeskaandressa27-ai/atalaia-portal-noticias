-- Restrição de consistência (o Prisma não modela CHECK no schema, por isso é SQL manual):
-- notícia publicada precisa ter data de publicação; rascunho não pode ter.
ALTER TABLE "News" ADD CONSTRAINT "News_publication_consistency_chk" CHECK (
    ("status" = 'PUBLISHED' AND "publishedAt" IS NOT NULL)
    OR ("status" = 'DRAFT' AND "publishedAt" IS NULL)
);
