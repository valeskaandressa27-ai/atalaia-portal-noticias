// Cloudinary NÃO configurado. Aqui a lib ../src/lib/cloudinary NÃO é mockada: o que roda é o código real.
// Apenas o método de rede do SDK (uploader.upload_stream) é observado/substituído, para provar que
// nenhuma chamada externa é tentada e para ter um controle positivo (com credenciais, ele É chamado).
import { v2 as cloudinary } from 'cloudinary';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { asAdmin, createAdmin, loginCookie, resetDb } from './helpers';
import fs from 'node:fs';
import path from 'node:path';

const VARS = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'] as const;
type Env = Partial<Record<(typeof VARS)[number], string>>;
const original = Object.fromEntries(VARS.map((name) => [name, process.env[name]]));
const fixture = (name: string) => fs.readFileSync(path.join(__dirname, 'fixtures', name));
const CLOUD_URL = 'https://res.cloudinary.com/teste/image/upload/v1/portal-noticias/abc.png';

let uploadStream: MockInstance<typeof cloudinary.uploader.upload_stream>;
let errorSpy: MockInstance<typeof console.error>;
let warnSpy: MockInstance<typeof console.warn>;

/** Sobe um app NOVO (o config lê o ambiente na importação) com exatamente estas variáveis do Cloudinary. */
async function appWith(env: Env) {
  for (const name of VARS) {
    if (env[name] === undefined) delete process.env[name];
    else process.env[name] = env[name];
  }
  vi.resetModules();
  const { createApp } = await import('../src/app');
  const app = createApp({ loginRateLimit: { windowMs: 60_000, max: 1000 } });
  return asAdmin(app, await loginCookie(app));
}

const upload = (client: ReturnType<typeof asAdmin>, file = fixture('valid.png'), contentType = 'image/png') =>
  client.post('/api/admin/uploads').attach('image', file, { filename: 'foto', contentType });

beforeEach(async () => {
  await resetDb();
  await createAdmin();
  errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  // Controle positivo: se o SDK fosse chamado, este substituto responde sem tocar na rede.
  uploadStream = vi.spyOn(cloudinary.uploader, 'upload_stream').mockImplementation(((_options: unknown, callback: (e: unknown, r: unknown) => void) => {
    callback(undefined, { secure_url: CLOUD_URL });
    return { end: () => undefined };
  }) as never);
});

afterEach(() => {
  uploadStream.mockRestore();
  errorSpy.mockRestore();
  warnSpy.mockRestore();
  for (const name of VARS) {
    if (original[name] === undefined) delete process.env[name];
    else process.env[name] = original[name];
  }
});

describe('Upload com Cloudinary não configurado', () => {
  const notConfigured: [string, Env][] = [
    ['nenhuma credencial definida', {}],
    ['todas as credenciais vazias', { CLOUDINARY_CLOUD_NAME: '', CLOUDINARY_API_KEY: '', CLOUDINARY_API_SECRET: '' }],
    ['só o cloud name', { CLOUDINARY_CLOUD_NAME: 'meu-cloud' }],
    ['cloud name e API key, sem API secret (configuração parcial)', { CLOUDINARY_CLOUD_NAME: 'meu-cloud', CLOUDINARY_API_KEY: 'chave-publica' }],
    ['só o API secret', { CLOUDINARY_API_SECRET: 'segredo-do-cloudinary' }],
    ['API secret em branco (espaços não contam como credencial)', { CLOUDINARY_CLOUD_NAME: 'meu-cloud', CLOUDINARY_API_KEY: 'chave-publica', CLOUDINARY_API_SECRET: '   ' }],
  ];

  it.each(notConfigured)('%s: retorna 503 UPLOAD_NOT_CONFIGURED e não chama o Cloudinary', async (_name, env) => {
    const client = await appWith(env);
    const res = await upload(client);

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: { code: 'UPLOAD_NOT_CONFIGURED', message: 'O envio de imagens não está configurado no servidor.' } });
    expect(uploadStream).not.toHaveBeenCalled();
  });

  it.each(notConfigured)('%s: a resposta não revela nomes de variáveis nem valores de credenciais', async (_name, env) => {
    const client = await appWith(env);
    const res = await upload(client);
    const exposed = JSON.stringify(res.body) + JSON.stringify(res.headers) + res.text;

    expect(exposed).not.toMatch(/CLOUDINARY|api_key|api_secret|cloud_name/i);
    for (const value of Object.values(env)) if (value && value.trim()) expect(exposed).not.toContain(value);
  });

  it('o log do servidor diz QUAIS variáveis faltam (só os nomes, nunca os valores configurados)', async () => {
    const client = await appWith({ CLOUDINARY_CLOUD_NAME: 'meu-cloud', CLOUDINARY_API_KEY: 'chave-publica' });
    await upload(client);

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const logged = String(errorSpy.mock.calls[0][0]);
    expect(logged).toContain('CLOUDINARY_API_SECRET');
    expect(logged).not.toContain('CLOUDINARY_CLOUD_NAME'); // essa está configurada
    expect(logged).not.toContain('CLOUDINARY_API_KEY');
    expect(logged).not.toContain('meu-cloud');
    expect(logged).not.toContain('chave-publica');
  });

  it('credencial com espaços/quebra de linha nas pontas é aceita depois do trim (colagem acidental no painel)', async () => {
    const client = await appWith({ CLOUDINARY_CLOUD_NAME: ' meu-cloud ', CLOUDINARY_API_KEY: 'chave-publica\n', CLOUDINARY_API_SECRET: '\tsegredo-do-cloudinary ' });
    const res = await upload(client);
    expect(res.status).toBe(201);
    const { v2 } = await import('cloudinary');
    expect(v2.config().cloud_name).toBe('meu-cloud');
    expect(v2.config().api_key).toBe('chave-publica');
    expect(v2.config().api_secret).toBe('segredo-do-cloudinary');
  });

  it('imagem inválida continua recebendo 400 (o conteúdo é validado antes de tentar o Cloudinary)', async () => {
    const client = await appWith({});
    const res = await upload(client, fixture('valid.png').subarray(0, -12));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_IMAGE');
    expect(uploadStream).not.toHaveBeenCalled();
  });

  it('controle positivo: com as três credenciais o SDK É chamado e o upload retorna 201', async () => {
    const client = await appWith({ CLOUDINARY_CLOUD_NAME: 'meu-cloud', CLOUDINARY_API_KEY: 'chave-publica', CLOUDINARY_API_SECRET: 'segredo-do-cloudinary' });
    const file = fixture('valid.png');
    const res = await upload(client, file);

    expect(res.status).toBe(201);
    expect(res.body.data.url).toBe(CLOUD_URL);
    expect(uploadStream).toHaveBeenCalledTimes(1);
    expect(uploadStream.mock.calls[0][0]).toMatchObject({ folder: 'portal-noticias', resource_type: 'image' });
  });
});
