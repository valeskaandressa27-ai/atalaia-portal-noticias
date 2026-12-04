import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildDriftCommand, describeTarget, SCHEMA_PATH } from '../scripts/check-drift';

const CLI = '/caminho/prisma/build/index.js';
const DIRECT = 'postgresql://usuario:SENHA-SECRETA@ep-abc.regiao.neon.tech:5432/neondb?sslmode=require';

describe('db:check-drift: montagem do comando (não executa o Prisma)', () => {
  it('compara o BANCO (datasource) com o MODELO do schema — não dois arquivos entre si', () => {
    const command = buildDriftCommand({ DIRECT_URL: DIRECT }, CLI);
    if (!command.ok) throw new Error(command.error);

    const { args } = command;
    expect(args).toContain('--from-schema-datasource'); // FROM = banco conectado
    expect(args).toContain('--to-schema-datamodel'); // TO = modelo do schema.prisma
    expect(args).not.toContain('--from-schema-datamodel'); // nunca "arquivo contra o próprio arquivo"
    expect(args).toContain('--exit-code');
    expect(args[args.indexOf('--from-schema-datasource') + 1]).toBe(SCHEMA_PATH);
    expect(args[args.indexOf('--to-schema-datamodel') + 1]).toBe(SCHEMA_PATH);
    expect(fs.existsSync(SCHEMA_PATH)).toBe(true);
    expect(path.basename(path.dirname(path.dirname(SCHEMA_PATH)))).toBe('database');
  });

  it('força a conexão DIRETA: DATABASE_URL do processo filho passa a ser a DIRECT_URL (nunca a pooled)', () => {
    const pooled = 'postgresql://u:p@ep-abc-pooler.regiao.neon.tech/neondb';
    const command = buildDriftCommand({ DATABASE_URL: pooled, DIRECT_URL: DIRECT }, CLI);
    if (!command.ok) throw new Error(command.error);
    expect(command.env.DATABASE_URL).toBe(DIRECT);
    expect(command.env.DIRECT_URL).toBe(DIRECT);
  });

  it('a senha/URL não aparece nos argumentos do processo nem na descrição do alvo', () => {
    const command = buildDriftCommand({ DIRECT_URL: DIRECT }, CLI);
    if (!command.ok) throw new Error(command.error);
    expect(command.args.join(' ')).not.toMatch(/SENHA-SECRETA|usuario|postgresql:/);
    expect(command.target).toBe('ep-abc.regiao.neon.tech:5432/neondb');
    expect(describeTarget(DIRECT)).not.toContain('SENHA-SECRETA');
  });

  it.each([
    ['DIRECT_URL ausente', {}, /DIRECT_URL não está definida/],
    ['DIRECT_URL em branco', { DIRECT_URL: '   ' }, /DIRECT_URL não está definida/],
    ['URL inválida', { DIRECT_URL: 'isto não é uma url' }, /não é uma URL válida/],
    ['protocolo errado', { DIRECT_URL: 'mysql://u:SENHA-SECRETA@h/db' }, /precisa começar com postgresql/],
    ['endereço pooled do Neon', { DIRECT_URL: 'postgresql://u:SENHA-SECRETA@ep-abc-pooler.regiao.neon.tech/neondb' }, /-pooler/],
  ])('recusa com mensagem clara: %s', (_name, env, message) => {
    const command = buildDriftCommand(env, CLI);
    expect(command.ok).toBe(false);
    if (command.ok) return;
    expect(command.error).toMatch(message);
    expect(command.error).not.toContain('SENHA-SECRETA');
  });
});

describe('db:check-drift: execução real do script (sem DIRECT_URL, portanto sem tocar em banco algum)', () => {
  it('termina com código 1 e uma mensagem clara, sem iniciar o Prisma', () => {
    const tsxCli = require.resolve('tsx/cli');
    const env = { ...process.env, DIRECT_URL: '', DATABASE_URL: '' };
    const result = spawnSync(process.execPath, [tsxCli, path.resolve(__dirname, '../scripts/check-drift.ts')], { env, encoding: 'utf8', cwd: path.resolve(__dirname, '..') });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('DIRECT_URL não está definida');
  });
});
