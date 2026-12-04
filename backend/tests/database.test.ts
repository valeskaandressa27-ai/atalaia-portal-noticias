import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma';
import { createAdmin, createCategory, createNews, IMAGE_URL, resetDb } from './helpers';
import { sanitizeText, slugify } from '../src/lib/text';
import { hasImageSignature } from '../src/services/uploadService';

const CHECK = /News_publication_consistency_chk/;

describe('Restrições do banco de dados (migrations reais)', () => {
  beforeEach(resetDb);

  it('e-mail de administrador é único', async () => {
    await createAdmin('a@portal.test');
    await expect(createAdmin('a@portal.test')).rejects.toMatchObject({ code: 'P2002', meta: { modelName: 'Admin' } });
    expect(await prisma.admin.count()).toBe(1);
  });

  it('chave estrangeira: notícia exige categoria existente', async () => {
    await expect(
      prisma.news.create({ data: { title: 't', summary: 's', content: 'c', imageUrl: IMAGE_URL, categoryId: 12345 } }),
    ).rejects.toThrow(/News_categoryId_fkey/);
    expect(await prisma.news.count()).toBe(0);
  });

  it('ON DELETE RESTRICT: não apaga categoria que tem notícias', async () => {
    const category = await createCategory();
    await createNews(category.id);
    await expect(prisma.category.delete({ where: { id: category.id } })).rejects.toMatchObject({ code: 'P2003' });
    expect(await prisma.category.count()).toBe(1); // a categoria e a notícia continuam lá
    expect(await prisma.news.count()).toBe(1);
  });

  it('CHECK: notícia PUBLISHED sem publishedAt é rejeitada pelo banco', async () => {
    const category = await createCategory();
    // publishedAt: null explícito (o helper respeita o null; não o troca por uma data)
    await expect(createNews(category.id, { status: 'PUBLISHED', publishedAt: null })).rejects.toThrow(CHECK);
    expect(await prisma.news.count()).toBe(0);
  });

  it('CHECK: rascunho com publishedAt é rejeitado pelo banco', async () => {
    const category = await createCategory();
    await expect(createNews(category.id, { status: 'DRAFT', publishedAt: new Date() })).rejects.toThrow(CHECK);
    expect(await prisma.news.count()).toBe(0);
  });

  it('CHECK: também vale em UPDATE (não dá para despublicar mantendo a data, nem publicar sem data)', async () => {
    const category = await createCategory();
    const published = await createNews(category.id, { status: 'PUBLISHED' });
    const draft = await createNews(category.id, { status: 'DRAFT' });
    await expect(prisma.news.update({ where: { id: published.id }, data: { status: 'DRAFT' } })).rejects.toThrow(CHECK);
    await expect(prisma.news.update({ where: { id: draft.id }, data: { status: 'PUBLISHED' } })).rejects.toThrow(CHECK);
  });

  it('CHECK: os dois estados coerentes (PUBLISHED com data, DRAFT sem data) são aceitos', async () => {
    const category = await createCategory();
    const date = new Date('2026-03-04T05:06:07.000Z');
    const published = await createNews(category.id, { status: 'PUBLISHED', publishedAt: date });
    const draft = await createNews(category.id, { status: 'DRAFT', publishedAt: null });
    expect(published.publishedAt).toEqual(date);
    expect(draft.publishedAt).toBeNull();
  });
});

describe('Helper createNews (precisão dos testes de banco)', () => {
  beforeEach(resetDb);

  it('sem a chave publishedAt: PUBLISHED recebe uma data e DRAFT fica null', async () => {
    const category = await createCategory();
    expect((await createNews(category.id, { status: 'PUBLISHED' })).publishedAt).toBeInstanceOf(Date);
    expect((await createNews(category.id, { status: 'DRAFT' })).publishedAt).toBeNull();
    expect((await createNews(category.id)).status).toBe('DRAFT');
  });

  it('publishedAt informado é gravado exatamente como veio (não é substituído por uma data automática)', async () => {
    const category = await createCategory();
    const date = new Date('2025-12-31T23:59:59.000Z');
    expect((await createNews(category.id, { status: 'PUBLISHED', publishedAt: date })).publishedAt).toEqual(date);
  });
});

describe('Utilitários', () => {
  it('sanitizeText remove tags e scripts, mantendo o texto', () => {
    expect(sanitizeText('<script>alert(1)</script>Olá <b>mundo</b> & cia')).toBe('Olá mundo & cia');
    expect(sanitizeText('<img src=x onerror=alert(1)>texto')).toBe('texto');
  });

  it('slugify remove acentos e símbolos', () => {
    expect(slugify('Educação & Saúde')).toBe('educacao-saude');
    expect(slugify('  Política  ')).toBe('politica');
  });

  it('hasImageSignature reconhece JPEG/PNG/WebP e rejeita o resto', () => {
    expect(hasImageSignature(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]))).toBe(true);
    expect(hasImageSignature(Buffer.from('<?xml version="1.0"?><svg/>'))).toBe(false);
    expect(hasImageSignature(Buffer.alloc(0))).toBe(false);
  });
});

describe('hasImageSignature (verificação positiva dos três formatos)', () => {
  const fixture = (name: string) => fs.readFileSync(path.join(__dirname, 'fixtures', name));
  const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const pad = (bytes: Buffer | number[]) => Buffer.concat([Buffer.from(bytes), Buffer.alloc(16)]);
  const webp = (tag: string) => Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from(tag), Buffer.alloc(16)]);

  it.each([
    ['PNG', pad(PNG)],
    ['JPEG (JFIF, FF D8 FF E0)', pad([0xff, 0xd8, 0xff, 0xe0])],
    ['JPEG (Exif, FF D8 FF E1)', pad([0xff, 0xd8, 0xff, 0xe1])],
    ['WebP (RIFF....WEBP)', webp('WEBP')],
  ])('reconhece assinatura de %s', (_name, buffer) => {
    expect(hasImageSignature(buffer)).toBe(true);
  });

  it.each(['valid.png', 'valid-interlaced.png', 'valid.jpg', 'valid-progressive.jpg', 'valid.webp', 'valid-lossless.webp'])(
    'reconhece o arquivo real %s',
    (name) => {
      expect(hasImageSignature(fixture(name))).toBe(true);
    },
  );

  it.each([
    ['PNG com a assinatura incompleta (7 bytes)', pad(PNG.slice(0, 7)).subarray(0, 7)],
    ['PNG com um byte da assinatura trocado', pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0b])],
    ['PNG só com a assinatura, sem nenhum conteúdo', Buffer.from(PNG)],
    ['JPEG só com FF D8 (2 bytes)', Buffer.from([0xff, 0xd8])],
    ['JPEG com FF D8 mas sem o terceiro FF', pad([0xff, 0xd8, 0x00, 0xe0])],
    ['RIFF que não é WebP (WAVE)', webp('WAVE')],
    ['WebP com a etiqueta trocada (WEBX)', webp('WEBX')],
    ['GIF', pad(Buffer.from('GIF89a'))],
    ['PDF', pad(Buffer.from('%PDF-1.7'))],
    ['SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')],
    ['texto comum', Buffer.from('apenas um texto qualquer, não uma imagem')],
  ])('recusa %s', (_name, buffer) => {
    expect(hasImageSignature(buffer)).toBe(false);
  });
});
