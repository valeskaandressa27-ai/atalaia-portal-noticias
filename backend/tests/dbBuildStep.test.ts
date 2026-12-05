import { describe, expect, it } from 'vitest';
import { decideDbBuildStep } from '../scripts/db-build-step';

describe('db-build-step: quem pode aplicar migrations e seed no build', () => {
  it('Vercel Production aplica migrations e seed', () => {
    expect(decideDbBuildStep({ VERCEL: '1', VERCEL_ENV: 'production' }).run).toBe(true);
  });

  it('Vercel Preview NUNCA aplica migrations nem seed (Previews compartilham o banco de produção)', () => {
    const decision = decideDbBuildStep({ VERCEL: '1', VERCEL_ENV: 'preview' });
    expect(decision.run).toBe(false);
    expect(decision.reason).toContain('preview');
  });

  it('Vercel Development também não altera o banco', () => {
    expect(decideDbBuildStep({ VERCEL: '1', VERCEL_ENV: 'development' }).run).toBe(false);
  });

  it('na Vercel sem VERCEL_ENV definido, falha para o lado seguro (não aplica)', () => {
    expect(decideDbBuildStep({ VERCEL: '1' }).run).toBe(false);
  });

  it('VERCEL_ENV=production sem VERCEL=1 é tratado como fora da Vercel (CI/local), comportamento inalterado', () => {
    expect(decideDbBuildStep({ VERCEL_ENV: 'production' }).run).toBe(true);
  });

  it('CI e máquina local continuam aplicando migrations e seed', () => {
    expect(decideDbBuildStep({ CI: 'true' }).run).toBe(true);
    expect(decideDbBuildStep({}).run).toBe(true);
  });

  it('a mensagem nunca contém URL de conexão', () => {
    const env = { VERCEL: '1', VERCEL_ENV: 'preview', DATABASE_URL: 'postgresql://u:SENHA@ep-x.neon.tech/db' };
    expect(decideDbBuildStep(env).reason).not.toContain('postgresql://');
    expect(decideDbBuildStep(env).reason).not.toContain('SENHA');
  });
});
