import fs from 'node:fs';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { createApp } from '../src/app';
import { uploadImageBuffer } from '../src/lib/cloudinary';
import { MAX_IMAGE_PIXELS, MAX_IMAGE_SIDE } from '../src/lib/imageIntegrity';
import { asAdmin, asVisitor, createAdmin, loginCookie, resetDb } from './helpers';

// O Cloudinary real é acessado só em produção; nos testes ele é simulado.
vi.mock('../src/lib/cloudinary', () => ({
  isCloudinaryConfigured: () => true,
  uploadImageBuffer: vi.fn(),
}));

const app = createApp({ loginRateLimit: { windowMs: 60_000, max: 1000 } });
const mockedUpload = vi.mocked(uploadImageBuffer);
const CLOUD_URL = 'https://res.cloudinary.com/teste/image/upload/v1/portal-noticias/abc.png';

// "Imagem" falsa: só a assinatura PNG seguida de zeros. Serve para casos em que o arquivo NÃO deve chegar à validação de conteúdo.
const png = (extra = 32) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(extra)]);

// Imagens REAIS (geradas por Pillow/ImageMagick). Veja tests/fixtures/README.md.
const fixture = (name: string) => fs.readFileSync(path.join(__dirname, 'fixtures', name));

let admin: ReturnType<typeof asAdmin>;
let sessionToken: string;
let errorSpy: MockInstance<typeof console.error>;
let warnSpy: MockInstance<typeof console.warn>;

beforeEach(async () => {
  mockedUpload.mockReset();
  mockedUpload.mockResolvedValue(CLOUD_URL);
  // O serviço registra falhas no log do servidor; aqui o log é silenciado e inspecionado pelos testes.
  errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  await resetDb();
  await createAdmin();
  const cookie = await loginCookie(app);
  sessionToken = cookie.split('=')[1];
  admin = asAdmin(app, cookie);
});

afterEach(() => {
  errorSpy.mockRestore();
  warnSpy.mockRestore();
});

describe('Upload de imagens', () => {
  it('aceita PNG válido e devolve a URL do Cloudinary', async () => {
    const file = fixture('valid.png');
    const res = await admin.post('/api/admin/uploads').attach('image', file, { filename: 'foto.png', contentType: 'image/png' });
    expect(res.status).toBe(201);
    expect(res.body.data.url).toBe(CLOUD_URL);
    expect(mockedUpload).toHaveBeenCalledTimes(1);
    expect(mockedUpload.mock.calls[0][0].equals(file)).toBe(true); // os bytes originais seguem intactos para o Cloudinary
  });

  it('aceita JPEG e WebP válidos', async () => {
    const jpeg = fixture('valid.jpg');
    const webp = fixture('valid.webp');
    expect((await admin.post('/api/admin/uploads').attach('image', jpeg, { filename: 'a.jpg', contentType: 'image/jpeg' })).status).toBe(201);
    expect((await admin.post('/api/admin/uploads').attach('image', webp, { filename: 'a.webp', contentType: 'image/webp' })).status).toBe(201);
  });

  it('recusa tipo de arquivo não permitido (PDF, texto, SVG)', async () => {
    for (const [name, type] of [['doc.pdf', 'application/pdf'], ['a.txt', 'text/plain'], ['x.svg', 'image/svg+xml']]) {
      const res = await admin.post('/api/admin/uploads').attach('image', Buffer.from('conteudo'), { filename: name, contentType: type });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_FILE_TYPE');
    }
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it('recusa arquivo que finge ser imagem (Content-Type image/png, mas bytes de outro formato)', async () => {
    const res = await admin
      .post('/api/admin/uploads')
      .attach('image', Buffer.from('<script>alert(1)</script>'), { filename: 'falso.png', contentType: 'image/png' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_IMAGE');
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it('recusa arquivo maior que 4 MB com 413', async () => {
    const res = await admin
      .post('/api/admin/uploads')
      .attach('image', png(4 * 1024 * 1024 + 10), { filename: 'grande.png', contentType: 'image/png' });
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('FILE_TOO_LARGE');
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it('retorna 400 quando nenhum arquivo é enviado', async () => {
    const res = await admin.post('/api/admin/uploads').field('x', '1');
    expect(res.status).toBe(400);
  });

  it('visitante sem login não consegue enviar imagens (401)', async () => {
    const res = await asVisitor(app).post('/api/admin/uploads').attach('image', png(), { filename: 'foto.png', contentType: 'image/png' });
    expect(res.status).toBe(401);
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it('falha do Cloudinary vira 502 com mensagem clara e SEM vazar detalhes internos', async () => {
    mockedUpload.mockRejectedValueOnce(new Error('api_secret=SEGREDO invalid signature'));
    const res = await admin.post('/api/admin/uploads').attach('image', fixture('valid.png'), { filename: 'foto.png', contentType: 'image/png' });
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('UPLOAD_FAILED');
    expect(JSON.stringify(res.body)).not.toContain('SEGREDO');
  });
});

// =======================================================================================
// Helpers para fabricar arquivos INVÁLIDOS a partir das imagens reais de tests/fixtures.
// Nada aqui simula o validador: cada caso é um arquivo real, alterado de forma explícita.
// =======================================================================================

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buf) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

interface PngChunk {
  type: string;
  data: Buffer;
}

function readPngChunks(buf: Buffer): PngChunk[] {
  const chunks: PngChunk[] = [];
  let pos = 8;
  while (pos < buf.length) {
    const length = buf.readUInt32BE(pos);
    chunks.push({ type: buf.toString('latin1', pos + 4, pos + 8), data: buf.subarray(pos + 8, pos + 8 + length) });
    pos += 12 + length;
  }
  return chunks;
}

/** Monta um PNG a partir de chunks, recalculando os CRCs (para testar camadas mais profundas que o CRC). */
function buildPng(chunks: PngChunk[]): Buffer {
  const parts: Buffer[] = [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])];
  for (const { type, data } of chunks) {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    parts.push(length, body, crc);
  }
  return Buffer.concat(parts);
}

function makeIhdr(width: number, height: number, bitDepth = 8, colorType = 2): Buffer {
  const data = Buffer.alloc(13);
  data.writeUInt32BE(width, 0);
  data.writeUInt32BE(height, 4);
  data[8] = bitDepth;
  data[9] = colorType;
  return data;
}

const withByte = (buf: Buffer, offset: number, value: (old: number) => number) => {
  const copy = Buffer.from(buf);
  copy[offset] = value(copy[offset]);
  return copy;
};

interface JpegSegment {
  marker: number;
  offset: number;
  length: number;
}

/** Lista os segmentos do JPEG até o início do scan (SOS). */
function jpegSegments(buf: Buffer): JpegSegment[] {
  const segments: JpegSegment[] = [];
  let pos = 2;
  while (buf[pos] === 0xff) {
    const marker = buf[pos + 1];
    const length = buf.readUInt16BE(pos + 2);
    segments.push({ marker, offset: pos, length });
    if (marker === 0xda) break;
    pos += 2 + length;
  }
  return segments;
}

const validPng = fixture('valid.png');
const validJpg = fixture('valid.jpg');
const validWebp = fixture('valid.webp');
const validLosslessWebp = fixture('valid-lossless.webp');
const pngChunks = readPngChunks(validPng);

async function expectInvalidImage(file: Buffer, filename: string, contentType: string) {
  const res = await admin.post('/api/admin/uploads').attach('image', file, { filename, contentType });
  expect(res.status).toBe(400);
  expect(res.body.error.code).toBe('INVALID_IMAGE');
  expect(mockedUpload).not.toHaveBeenCalled(); // o arquivo NUNCA chega ao Cloudinary
  return res;
}

// =======================================================================================
// Arquivos vazios
// =======================================================================================

describe('Upload: arquivos vazios', () => {
  it.each([
    ['vazio.png', 'image/png'],
    ['vazio.jpg', 'image/jpeg'],
    ['vazio.webp', 'image/webp'],
  ])('arquivo de 0 bytes (%s) é recusado com 400 INVALID_IMAGE', async (filename, contentType) => {
    await expectInvalidImage(Buffer.alloc(0), filename, contentType);
  });

  it('parte de arquivo sem nome (formulário enviado sem escolher arquivo) retorna 400 FILE_REQUIRED', async () => {
    const res = await admin.post('/api/admin/uploads').attach('image', Buffer.alloc(0), { filename: '', contentType: 'application/octet-stream' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('FILE_REQUIRED');
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it('requisição sem multipart (corpo JSON) retorna 400 FILE_REQUIRED', async () => {
    const res = await admin.post('/api/admin/uploads').send({ image: 'não sou um arquivo' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('FILE_REQUIRED');
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it('multipart sem nenhuma parte retorna 400 FILE_REQUIRED', async () => {
    const res = await admin.post('/api/admin/uploads').set('Content-Type', 'multipart/form-data; boundary=xx').send('--xx--\r\n');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('FILE_REQUIRED');
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it.each([
    ['PNG com só a assinatura (8 bytes)', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'a.png', 'image/png'],
    ['JPEG com só a assinatura (3 bytes)', Buffer.from([0xff, 0xd8, 0xff]), 'a.jpg', 'image/jpeg'],
    ['arquivo de 1 byte', Buffer.from([0x00]), 'a.png', 'image/png'],
  ])('%s é recusado', async (_name, file, filename, contentType) => {
    await expectInvalidImage(file, filename, contentType);
  });
});

// =======================================================================================
// Múltiplos arquivos: apenas UM arquivo, no campo "image", é aceito
// =======================================================================================

describe('Upload: múltiplos arquivos', () => {
  const expectRejectedWithoutUpload = (res: { status: number; body: { error: { code: string } } }) => {
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('UPLOAD_ERROR');
    expect(mockedUpload).not.toHaveBeenCalled(); // nem o primeiro arquivo é enviado
  };

  it('dois arquivos válidos no campo "image" são recusados; nenhum é enviado', async () => {
    const res = await admin
      .post('/api/admin/uploads')
      .attach('image', validPng, { filename: 'a.png', contentType: 'image/png' })
      .attach('image', validJpg, { filename: 'b.jpg', contentType: 'image/jpeg' });
    expectRejectedWithoutUpload(res);
  });

  it('três arquivos válidos são recusados', async () => {
    const res = await admin
      .post('/api/admin/uploads')
      .attach('image', validPng, { filename: 'a.png', contentType: 'image/png' })
      .attach('image', validJpg, { filename: 'b.jpg', contentType: 'image/jpeg' })
      .attach('image', validWebp, { filename: 'c.webp', contentType: 'image/webp' });
    expectRejectedWithoutUpload(res);
  });

  it('um arquivo válido acompanhado de um vazio também é recusado', async () => {
    const res = await admin
      .post('/api/admin/uploads')
      .attach('image', validPng, { filename: 'a.png', contentType: 'image/png' })
      .attach('image', Buffer.alloc(0), { filename: 'vazio.png', contentType: 'image/png' });
    expectRejectedWithoutUpload(res);
  });

  it('arquivo válido enviado em um campo com outro nome ("file") é recusado', async () => {
    const res = await admin.post('/api/admin/uploads').attach('file', validPng, { filename: 'a.png', contentType: 'image/png' });
    expectRejectedWithoutUpload(res);
  });

  it('arquivo em "image" mais um arquivo em outro campo é recusado', async () => {
    const res = await admin
      .post('/api/admin/uploads')
      .attach('image', validPng, { filename: 'a.png', contentType: 'image/png' })
      .attach('outro', validPng, { filename: 'b.png', contentType: 'image/png' });
    expectRejectedWithoutUpload(res);
  });

  it('um único arquivo válido continua sendo aceito (controle positivo)', async () => {
    const res = await admin.post('/api/admin/uploads').attach('image', validPng, { filename: 'a.png', contentType: 'image/png' });
    expect(res.status).toBe(201);
    expect(mockedUpload).toHaveBeenCalledTimes(1);
  });
});

// =======================================================================================
// Integridade real do conteúdo (não só a assinatura)
// =======================================================================================

describe('Upload: integridade do conteúdo da imagem', () => {
  it.each([
    ['PNG', 'valid.png', 'image/png'],
    ['PNG entrelaçado (Adam7)', 'valid-interlaced.png', 'image/png'],
    ['JPEG baseline', 'valid.jpg', 'image/jpeg'],
    ['JPEG progressivo', 'valid-progressive.jpg', 'image/jpeg'],
    ['WebP com perdas', 'valid.webp', 'image/webp'],
    ['WebP sem perdas', 'valid-lossless.webp', 'image/webp'],
  ])('aceita %s real (gerado por encoder de verdade) e envia os bytes originais', async (_name, file, contentType) => {
    const bytes = fixture(file);
    const res = await admin.post('/api/admin/uploads').attach('image', bytes, { filename: file, contentType });
    expect(res.status).toBe(201);
    expect(mockedUpload).toHaveBeenCalledTimes(1);
    expect(mockedUpload.mock.calls[0][0].equals(bytes)).toBe(true);
  });

  it.each([
    ['PNG', validPng, 'image/png'],
    ['JPEG', validJpg, 'image/jpeg'],
    ['WebP', validWebp, 'image/webp'],
  ])('não recusa %s válido que traga bytes extras no final (ex.: dados de HDR/MPF de celular)', async (_name, file, contentType) => {
    const res = await admin
      .post('/api/admin/uploads')
      .attach('image', Buffer.concat([file, Buffer.alloc(100, 0x41)]), { filename: 'foto', contentType });
    expect(res.status).toBe(201);
  });

  describe('PNG com assinatura válida e conteúdo inválido', () => {
    const idatOffset = validPng.indexOf(Buffer.from('IDAT', 'latin1'));
    expect(idatOffset).toBeGreaterThan(0); // guarda: a fixture tem IDAT
    const idatLength = pngChunks.find((c) => c.type === 'IDAT')!.data.length;

    const cases: [string, () => Buffer][] = [
      ['truncado na metade', () => validPng.subarray(0, Math.floor(validPng.length / 2))],
      ['sem o chunk final IEND (últimos 12 bytes removidos)', () => validPng.subarray(0, -12)],
      ['com o último byte removido', () => validPng.subarray(0, -1)],
      ['somente assinatura + IHDR válido (sem dados de imagem)', () => buildPng([pngChunks[0]])],
      ['IHDR + IEND, sem nenhum IDAT', () => buildPng(pngChunks.filter((c) => c.type !== 'IDAT'))],
      ['assinatura PNG seguida de zeros', () => png()],
      ['CRC do IHDR corrompido (largura alterada sem recalcular o CRC)', () => withByte(validPng, 19, (b) => b ^ 0xff)],
      ['CRC do IDAT corrompido (um byte alterado dentro dos dados)', () => withByte(validPng, idatOffset + 6, (b) => b ^ 0xff)],
      // Só o campo CRC é alterado; os dados continuam íntegros. Isolam a conferência de CRC das demais camadas.
      ['com o campo CRC do IHDR errado (dados íntegros)', () => withByte(validPng, 8 + 8 + 13, (b) => b ^ 0xff)],
      ['com o campo CRC do IDAT errado (dados íntegros)', () => withByte(validPng, idatOffset + 4 + idatLength, (b) => b ^ 0xff)],
      ['IDAT com bytes inválidos e CRC recalculado (fluxo zlib inválido)', () => buildPng(pngChunks.map((c) => (c.type === 'IDAT' ? { type: 'IDAT', data: Buffer.alloc(40, 0xab) } : c)))],
      [
        'altura do IHDR dobrada com CRC recalculado (dados não batem com o cabeçalho)',
        () => {
          const header = Buffer.from(pngChunks[0].data);
          header.writeUInt32BE(header.readUInt32BE(4) * 2, 4);
          return buildPng([{ type: 'IHDR', data: header }, ...pngChunks.slice(1)]);
        },
      ],
      ['chunk crítico desconhecido com CRC válido', () => buildPng([pngChunks[0], { type: 'ABCD', data: Buffer.alloc(4) }, ...pngChunks.slice(1)])],
    ];

    it.each(cases)('recusa PNG %s', async (_name, make) => {
      await expectInvalidImage(make(), 'foto.png', 'image/png');
    });

    it('recusa PNG com dimensões absurdas (30000x30000) com mensagem específica', async () => {
      const file = buildPng([{ type: 'IHDR', data: makeIhdr(30000, 30000) }, ...pngChunks.slice(1)]);
      const res = await expectInvalidImage(file, 'enorme.png', 'image/png');
      expect(res.body.error.message).toMatch(/dimensões acima do permitido/);
    });

    it('recusa "bomba de descompressão": IDAT real que expande muito além do que o cabeçalho declara', async () => {
      // Cabeçalho promete 1000x1000 RGB (~3 MB), mas o fluxo zlib (~64 KB comprimidos) expande para 64 MB.
      const bomb = deflateSync(Buffer.alloc(64 * 1024 * 1024));
      expect(bomb.length).toBeLessThan(200 * 1024);
      const file = buildPng([{ type: 'IHDR', data: makeIhdr(1000, 1000) }, { type: 'IDAT', data: bomb }, { type: 'IEND', data: Buffer.alloc(0) }]);
      await expectInvalidImage(file, 'bomba.png', 'image/png');
    });

    it('registra no log do servidor o motivo da rejeição (para diagnosticar falsas rejeições)', async () => {
      await expectInvalidImage(validPng.subarray(0, -12), 'foto.png', 'image/png');
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('imagem rejeitada: PNG sem IEND'));
    });
  });

  describe('JPEG com assinatura válida e conteúdo inválido', () => {
    const segments = jpegSegments(validJpg);
    const find = (marker: number) => {
      const segment = segments.find((s) => s.marker === marker);
      expect(segment, `segmento 0x${marker.toString(16)} presente na fixture`).toBeDefined();
      return segment!;
    };
    expect(validJpg.subarray(-2).equals(Buffer.from([0xff, 0xd9]))).toBe(true); // guarda: a fixture termina com EOI

    const cases: [string, () => Buffer][] = [
      ['truncado na metade', () => validJpg.subarray(0, Math.floor(validJpg.length / 2))],
      ['sem o marcador final EOI', () => validJpg.subarray(0, -2)],
      ['assinatura JPEG seguida de zeros', () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)])],
      ['somente cabeçalhos (sem dados de imagem)', () => validJpg.subarray(0, find(0xda).offset)],
      ['cabeçalhos + EOI, sem nenhum scan de imagem', () => Buffer.concat([validJpg.subarray(0, find(0xda).offset), Buffer.from([0xff, 0xd9])])],
      [
        'segmento DQT com tamanho maior que o arquivo',
        () => {
          const copy = Buffer.from(validJpg);
          copy.writeUInt16BE(0xffff, find(0xdb).offset + 2);
          return copy;
        },
      ],
      [
        'sem o segmento de frame (SOF)',
        () => {
          const sof = find(0xc0);
          return Buffer.concat([validJpg.subarray(0, sof.offset), validJpg.subarray(sof.offset + 2 + sof.length)]);
        },
      ],
      ['progressivo truncado a 75%', () => fixture('valid-progressive.jpg').subarray(0, Math.floor(fixture('valid-progressive.jpg').length * 0.75))],
    ];

    it.each(cases)('recusa JPEG %s', async (_name, make) => {
      await expectInvalidImage(make(), 'foto.jpg', 'image/jpeg');
    });
  });

  describe('WebP com assinatura válida e conteúdo inválido', () => {
    const startCode = validWebp.indexOf(Buffer.from([0x9d, 0x01, 0x2a]));
    const losslessChunk = validLosslessWebp.indexOf(Buffer.from('VP8L', 'latin1'));
    expect(startCode).toBeGreaterThan(0); // guardas: as fixtures têm os trechos procurados
    expect(losslessChunk).toBeGreaterThan(0);

    const cases: [string, () => Buffer][] = [
      ['truncado na metade', () => validWebp.subarray(0, Math.floor(validWebp.length / 2))],
      ['com o tamanho RIFF maior que o arquivo (últimos bytes removidos)', () => validWebp.subarray(0, -4)],
      ['assinatura RIFF/WEBP seguida de zeros', () => Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(32)])],
      ['VP8 com código de início corrompido', () => withByte(validWebp, startCode, () => 0x00)],
      ['VP8L com assinatura do bitstream corrompida', () => withByte(validLosslessWebp, losslessChunk + 8, () => 0x00)],
      [
        'com primeiro chunk desconhecido',
        () => {
          const copy = Buffer.from(validWebp);
          copy.write('ABCD', 12, 'latin1');
          return copy;
        },
      ],
      [
        'com chunk VP8 declarando tamanho maior que o arquivo',
        () => {
          const copy = Buffer.from(validWebp);
          copy.writeUInt32LE(0x7fffffff, 16);
          return copy;
        },
      ],
    ];

    it.each(cases)('recusa WebP %s', async (_name, make) => {
      await expectInvalidImage(make(), 'foto.webp', 'image/webp');
    });
  });
});

// =======================================================================================
// Erros internos não podem expor credenciais, tokens ou detalhes sensíveis
// =======================================================================================

describe('Upload: erros internos não expõem dados sensíveis', () => {
  const failures: [string, () => unknown][] = [
    ['Error com credenciais e token na mensagem', () => new Error(`Invalid signature api_key=teste api_secret=teste cookie=${sessionToken}`)],
    ['objeto simples (formato do SDK do Cloudinary, não é Error)', () => ({ message: 'Must supply api_key teste', http_code: 401 })],
    ['string solta', () => 'falha: api_secret=teste'],
    ['Error com propriedades extras sensíveis', () => Object.assign(new Error('boom'), { api_secret: 'teste', request: { headers: { cookie: sessionToken } } })],
    ['rejeição sem valor (undefined)', () => undefined],
  ];

  it.each(failures)('falha do Cloudinary (%s) vira 502 genérico, sem vazar nada', async (_name, make) => {
    mockedUpload.mockRejectedValueOnce(make());
    const res = await admin.post('/api/admin/uploads').attach('image', validPng, { filename: 'foto.png', contentType: 'image/png' });

    expect(res.status).toBe(502);
    expect(res.body).toEqual({ error: { code: 'UPLOAD_FAILED', message: 'Falha ao enviar a imagem. Tente novamente.' } });

    const exposed = JSON.stringify(res.body) + JSON.stringify(res.headers) + res.text;
    for (const secret of ['teste', process.env.JWT_SECRET!, sessionToken, 'api_secret', 'api_key', 'boom', 'Invalid signature']) {
      expect(exposed).not.toContain(secret);
    }
  });

  it.each(failures)('o log do servidor (%s) não contém credenciais nem tokens', async (_name, make) => {
    mockedUpload.mockRejectedValueOnce(make());
    await admin.post('/api/admin/uploads').attach('image', validPng, { filename: 'foto.png', contentType: 'image/png' });

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const logged = errorSpy.mock.calls.map((call) => call.join(' ')).join('\n');
    for (const secret of ['teste', process.env.JWT_SECRET!, sessionToken]) {
      expect(logged).not.toContain(secret);
    }
  });

  it('o log substitui os segredos por [REDACTED] e mantém o diagnóstico (status HTTP) para o operador', async () => {
    mockedUpload.mockRejectedValueOnce(Object.assign(new Error(`Invalid api_key teste, session ${sessionToken}`), { http_code: 401 }));
    await admin.post('/api/admin/uploads').attach('image', validPng, { filename: 'foto.png', contentType: 'image/png' });

    const logged = errorSpy.mock.calls.map((call) => call.join(' ')).join('\n');
    expect(logged).toContain('[REDACTED]');
    expect(logged).toContain('HTTP 401');
    expect(logged).toContain('Invalid api_key');
  });

  it('erros de validação do arquivo não revelam detalhes internos (CRC, offsets, caminhos)', async () => {
    const res = await admin.post('/api/admin/uploads').attach('image', validPng.subarray(0, -12), { filename: 'foto.png', contentType: 'image/png' });
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toMatch(/IEND|CRC|zlib|offset|\/home|node_modules|stack/i);
  });
});

// =======================================================================================
// Limite de 25 megapixels (o plano Free do Cloudinary recusa imagens acima disso).
// Imagens REAIS de 5000 px de largura geradas pelo Pillow: 4999 (abaixo), 5000 (exatamente 25.000.000 px)
// e 5001 linhas (acima). Veja tests/fixtures/README.md.
// =======================================================================================

describe('Upload: limite de 25 megapixels', () => {
  const formats: [string, string, string][] = [
    ['PNG', 'png', 'image/png'],
    ['JPEG', 'jpg', 'image/jpeg'],
    ['WebP', 'webp', 'image/webp'],
  ];
  const ABOVE_MESSAGE =
    'A imagem tem dimensões acima do permitido: 5.000 × 5.001 px (25.005.000 pixels). ' +
    'O máximo é 25 megapixels (25.000.000 pixels) e 20.000 px por lado. Reduza a imagem e envie novamente.';

  it('o limite configurado é 25.000.000 pixels e 20.000 px por lado', () => {
    expect(MAX_IMAGE_PIXELS).toBe(25_000_000);
    expect(MAX_IMAGE_SIDE).toBe(20_000);
  });

  it.each(formats)('%s abaixo do limite (5000 × 4999 = 24.995.000 px) é aceito e enviado intacto', async (_name, ext, contentType) => {
    const file = fixture(`mp25-abaixo.${ext}`);
    const res = await admin.post('/api/admin/uploads').attach('image', file, { filename: `abaixo.${ext}`, contentType });
    expect(res.status).toBe(201);
    expect(mockedUpload).toHaveBeenCalledTimes(1);
    expect(mockedUpload.mock.calls[0][0].equals(file)).toBe(true);
  });

  it.each(formats)('%s exatamente no limite (5000 × 5000 = 25.000.000 px) é aceito', async (_name, ext, contentType) => {
    const file = fixture(`mp25-limite.${ext}`);
    const res = await admin.post('/api/admin/uploads').attach('image', file, { filename: `limite.${ext}`, contentType });
    expect(res.status).toBe(201);
    expect(mockedUpload).toHaveBeenCalledTimes(1);
  });

  it.each(formats)('%s acima do limite (5000 × 5001 = 25.005.000 px) é recusado com mensagem clara, sem chamar o Cloudinary', async (_name, ext, contentType) => {
    const res = await expectInvalidImage(fixture(`mp25-acima.${ext}`), `acima.${ext}`, contentType);
    expect(res.body.error.message).toBe(ABOVE_MESSAGE);
  });

  it('o log do servidor registra as dimensões da imagem recusada', async () => {
    await expectInvalidImage(fixture('mp25-acima.png'), 'acima.png', 'image/png');
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('dimensões acima do permitido (5000x5001)'));
  });

  it('o limite por lado continua valendo mesmo com poucos pixels: 20.001 × 1 (PNG real) é recusado', async () => {
    const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(20_001 * 3)]); // filtro 0 + 1 linha RGB
    const file = buildPng([
      { type: 'IHDR', data: makeIhdr(20_001, 1) },
      { type: 'IDAT', data: deflateSync(row) },
      { type: 'IEND', data: Buffer.alloc(0) },
    ]);
    const res = await expectInvalidImage(file, 'faixa.png', 'image/png');
    expect(res.body.error.message).toContain('20.001 × 1 px (20.001 pixels)');
    expect(res.body.error.message).toContain('20.000 px por lado');
  });

  it('controle positivo do limite por lado: 20.000 × 1 (PNG real) é aceito', async () => {
    const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(20_000 * 3)]);
    const file = buildPng([
      { type: 'IHDR', data: makeIhdr(20_000, 1) },
      { type: 'IDAT', data: deflateSync(row) },
      { type: 'IEND', data: Buffer.alloc(0) },
    ]);
    const res = await admin.post('/api/admin/uploads').attach('image', file, { filename: 'faixa.png', contentType: 'image/png' });
    expect(res.status).toBe(201);
  });
});
