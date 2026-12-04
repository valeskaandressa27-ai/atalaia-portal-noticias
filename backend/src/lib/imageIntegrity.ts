/**
 * Verificação de integridade de imagens, sem dependências externas (apenas o módulo zlib do Node).
 *
 * Os "magic bytes" só provam que o arquivo COMEÇA como uma imagem. Aqui conferimos se o conteúdo
 * também é coerente do início ao fim:
 *
 * - PNG:  validação completa — cada chunk tem o CRC conferido, o fluxo zlib é descompactado e o
 *         tamanho obtido precisa bater com o que o cabeçalho (IHDR) promete.
 * - JPEG: validação estrutural completa — todos os segmentos são percorridos (tamanhos, tabelas de
 *         quantização/Huffman, frame, scans) e o arquivo precisa terminar com EOI.
 * - WebP: validação estrutural completa — tamanho RIFF, lista de chunks e cabeçalho do bitstream
 *         (VP8, VP8L ou VP8X).
 *
 * LIMITAÇÃO: em JPEG e WebP os dados comprimidos em si NÃO são decodificados. Truncamento, lixo e
 * cabeçalhos inconsistentes são detectados; corrupção isolada no meio dos dados comprimidos, não.
 *
 * Bytes DEPOIS do marcador final (IEND, EOI, ou além do tamanho RIFF) são ignorados, como fazem os
 * decodificadores: fotos de celular (MPF, HDR) costumam trazer dados extras no fim do JPEG.
 * Arquivos sem o marcador final (IEND/EOI) são recusados: normalmente indicam upload interrompido.
 *
 * Qualquer exceção inesperada durante a análise é tratada como "imagem inválida" (falha fechada).
 */
import { inflateSync } from 'node:zlib';

export type ImageFormat = 'png' | 'jpeg' | 'webp';

export type ImageIntegrityResult =
  | { ok: true; format: ImageFormat; width: number; height: number }
  | { ok: false; reason: string; tooLarge?: { width: number; height: number } };

/**
 * Limites de dimensão. Protegem contra "bombas de descompressão" (arquivo pequeno que expande para gigabytes)
 * e acompanham o plano Free do Cloudinary, que recusa imagens acima de 25 megapixels: sem este limite, uma
 * imagem entre 25 e 50 MP passaria aqui e falharia no Cloudinary com uma mensagem genérica.
 * O limite é inclusivo: exatamente 25.000.000 pixels é aceito.
 */
export const MAX_IMAGE_SIDE = 20_000;
export const MAX_IMAGE_PIXELS = 25_000_000;
const MAX_PNG_DECODED_BYTES = 128 * 1024 * 1024;

class InvalidImage extends Error {
  constructor(
    message: string,
    readonly tooLarge?: { width: number; height: number },
  ) {
    super(message);
  }
}

function fail(reason: string): never {
  throw new InvalidImage(reason);
}

function checkDimensions(width: number, height: number) {
  if (width < 1 || height < 1) fail('dimensões inválidas (zero)');
  if (width > MAX_IMAGE_SIDE || height > MAX_IMAGE_SIDE || width * height > MAX_IMAGE_PIXELS) {
    throw new InvalidImage(`dimensões acima do permitido (${width}x${height})`, { width, height });
  }
}

export function validateImageIntegrity(buf: Buffer): ImageIntegrityResult {
  try {
    if (buf.length >= 8 && buf.subarray(0, 8).equals(PNG_SIGNATURE)) {
      return { ok: true, format: 'png', ...validatePng(buf) };
    }
    if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return { ok: true, format: 'jpeg', ...validateJpeg(buf) };
    }
    if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') {
      return { ok: true, format: 'webp', ...validateWebp(buf) };
    }
    return { ok: false, reason: 'assinatura de formato desconhecida' };
  } catch (error) {
    if (error instanceof InvalidImage) return { ok: false, reason: error.message, tooLarge: error.tooLarge };
    return { ok: false, reason: 'falha ao analisar o arquivo' };
  }
}

// ======================================================================================
// PNG
// ======================================================================================

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const PNG_COLOR_TYPES: Record<number, { channels: number; depths: number[] }> = {
  0: { channels: 1, depths: [1, 2, 4, 8, 16] }, // tons de cinza
  2: { channels: 3, depths: [8, 16] }, // RGB
  3: { channels: 1, depths: [1, 2, 4, 8] }, // paleta
  4: { channels: 2, depths: [8, 16] }, // cinza + alfa
  6: { channels: 4, depths: [8, 16] }, // RGBA
};

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer, start: number, end: number): number {
  let crc = 0xffffffff;
  for (let i = start; i < end; i++) crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// Adam7: [xInicial, yInicial, passoX, passoY] de cada uma das 7 passagens do PNG entrelaçado.
const ADAM7 = [
  [0, 0, 8, 8],
  [4, 0, 8, 8],
  [0, 4, 4, 8],
  [2, 0, 4, 4],
  [0, 2, 2, 4],
  [1, 0, 2, 2],
  [0, 1, 1, 2],
] as const;

function pngScanlineLayout(width: number, height: number, bitsPerPixel: number, interlaced: boolean) {
  const rowBytes = (w: number) => Math.ceil((w * bitsPerPixel) / 8);
  if (!interlaced) return [{ rows: height, rowBytes: rowBytes(width) }];
  const layout: { rows: number; rowBytes: number }[] = [];
  for (const [xStart, yStart, xStep, yStep] of ADAM7) {
    const passWidth = width > xStart ? Math.ceil((width - xStart) / xStep) : 0;
    const passHeight = height > yStart ? Math.ceil((height - yStart) / yStep) : 0;
    if (passWidth > 0 && passHeight > 0) layout.push({ rows: passHeight, rowBytes: rowBytes(passWidth) });
  }
  return layout;
}

function validatePng(buf: Buffer) {
  let pos = PNG_SIGNATURE.length;
  let header: { width: number; height: number; bitDepth: number; colorType: number; interlaced: boolean } | undefined;
  let sawPlte = false;
  let sawIend = false;
  let idatEnded = false;
  const idat: Buffer[] = [];

  while (pos < buf.length && !sawIend) {
    if (pos + 12 > buf.length) fail('PNG truncado (chunk incompleto)');
    const length = buf.readUInt32BE(pos);
    const dataStart = pos + 8;
    const dataEnd = dataStart + length;
    if (length > 0x7fffffff || dataEnd + 4 > buf.length) fail('PNG truncado (chunk maior que o arquivo)');

    const type = buf.toString('latin1', pos + 4, pos + 8);
    if (!/^[A-Za-z]{4}$/.test(type)) fail('PNG com tipo de chunk inválido');
    if (crc32(buf, pos + 4, dataEnd) !== buf.readUInt32BE(dataEnd)) fail(`PNG com CRC inválido no chunk ${type}`);
    const data = buf.subarray(dataStart, dataEnd);

    if (!header) {
      if (type !== 'IHDR' || length !== 13) fail('PNG sem cabeçalho IHDR válido');
      const width = data.readUInt32BE(0);
      const height = data.readUInt32BE(4);
      const bitDepth = data[8];
      const colorType = data[9];
      const colorInfo = PNG_COLOR_TYPES[colorType];
      if (!colorInfo || !colorInfo.depths.includes(bitDepth)) fail('PNG com tipo de cor/profundidade inválidos');
      if (data[10] !== 0 || data[11] !== 0 || data[12] > 1) fail('PNG com método de compressão/filtro/entrelaçamento inválido');
      checkDimensions(width, height); // antes de descompactar: protege contra bombas de descompressão
      header = { width, height, bitDepth, colorType, interlaced: data[12] === 1 };
    } else if (type === 'IDAT') {
      if (idatEnded) fail('PNG com IDAT fora de ordem');
      if (header.colorType === 3 && !sawPlte) fail('PNG indexado sem paleta (PLTE)');
      idat.push(data);
    } else {
      if (idat.length > 0) idatEnded = true;
      if (type === 'IHDR') fail('PNG com IHDR duplicado');
      else if (type === 'PLTE') {
        if (sawPlte || idat.length > 0) fail('PNG com PLTE fora de ordem');
        if (header.colorType === 0 || header.colorType === 4) fail('PNG com paleta não permitida para este tipo de cor');
        const entries = length / 3;
        if (length % 3 !== 0 || entries < 1 || entries > 256 || (header.colorType === 3 && entries > 2 ** header.bitDepth)) {
          fail('PNG com paleta inválida');
        }
        sawPlte = true;
      } else if (type === 'IEND') {
        if (length !== 0) fail('PNG com IEND inválido');
        sawIend = true;
      } else if ((type.charCodeAt(0) & 0x20) === 0) {
        fail(`PNG com chunk crítico desconhecido (${type})`); // letra maiúscula = crítico
      }
    }
    pos = dataEnd + 4;
  }

  if (!header) fail('PNG sem cabeçalho');
  if (!sawIend) fail('PNG sem IEND (arquivo truncado)');
  if (idat.length === 0) fail('PNG sem dados de imagem (IDAT)');

  // Descompacta o fluxo de imagem e confere o tamanho exato prometido pelo cabeçalho.
  const bitsPerPixel = PNG_COLOR_TYPES[header.colorType].channels * header.bitDepth;
  const layout = pngScanlineLayout(header.width, header.height, bitsPerPixel, header.interlaced);
  const expected = layout.reduce((total, pass) => total + pass.rows * (pass.rowBytes + 1), 0);
  if (expected > MAX_PNG_DECODED_BYTES) fail('PNG decodificado seria grande demais');

  let raw: Buffer;
  try {
    raw = inflateSync(Buffer.concat(idat), { maxOutputLength: expected + 1 });
  } catch {
    fail('PNG com dados de imagem corrompidos (fluxo zlib inválido)');
  }
  if (raw.length !== expected) fail('PNG com dados incompatíveis com as dimensões do cabeçalho');

  // Cada linha começa com um byte de filtro (0 a 4).
  let offset = 0;
  for (const pass of layout) {
    for (let row = 0; row < pass.rows; row++) {
      if (raw[offset] > 4) fail('PNG com tipo de filtro inválido');
      offset += pass.rowBytes + 1;
    }
  }

  return { width: header.width, height: header.height };
}

// ======================================================================================
// JPEG
// ======================================================================================

const SOF_SUPPORTED = new Set([0xc0, 0xc1, 0xc2]); // baseline, sequencial estendido, progressivo (Huffman)
const SOF_UNSUPPORTED = new Set([0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

function validateJpeg(buf: Buffer) {
  let pos = 2; // depois do SOI
  let frame: { width: number; height: number } | undefined;
  let sawDqt = false;
  let sawDht = false;
  let scans = 0;
  let sawEoi = false;

  while (!sawEoi) {
    if (pos >= buf.length) fail('JPEG truncado (sem marcador EOI)');
    if (buf[pos] !== 0xff) fail('JPEG inválido (marcador esperado)');
    while (pos < buf.length && buf[pos] === 0xff) pos++; // bytes de preenchimento
    if (pos >= buf.length) fail('JPEG truncado');
    const marker = buf[pos++];

    if (marker === 0xd9) {
      sawEoi = true;
      break;
    }
    if (marker === 0x00 || marker === 0xd8) fail('JPEG inválido (marcador fora de contexto)');
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue; // marcadores sem corpo

    if (pos + 2 > buf.length) fail('JPEG truncado');
    const length = buf.readUInt16BE(pos);
    if (length < 2 || pos + length > buf.length) fail('JPEG com segmento truncado ou de tamanho inválido');
    const segment = buf.subarray(pos + 2, pos + length);

    if (SOF_SUPPORTED.has(marker)) {
      if (frame) fail('JPEG com mais de um frame');
      if (segment.length < 6) fail('JPEG com frame inválido');
      const precision = segment[0];
      const height = segment.readUInt16BE(1);
      const width = segment.readUInt16BE(3);
      const components = segment[5];
      if (precision !== 8) fail('JPEG com precisão não suportada');
      if (components < 1 || components > 4 || segment.length !== 6 + 3 * components) fail('JPEG com componentes inválidos');
      for (let i = 0; i < components; i++) {
        const sampling = segment[7 + 3 * i];
        const h = sampling >> 4;
        const v = sampling & 0x0f;
        if (h < 1 || h > 4 || v < 1 || v > 4 || segment[8 + 3 * i] > 3) fail('JPEG com componente inválido');
      }
      checkDimensions(width, height);
      frame = { width, height };
    } else if (SOF_UNSUPPORTED.has(marker)) {
      fail('JPEG em formato não suportado (sem perdas, hierárquico ou aritmético)');
    } else if (marker === 0xdb) {
      // DQT: sequência de tabelas [Pq/Tq][64 ou 128 bytes]
      let offset = 0;
      while (offset < segment.length) {
        const precisionBits = segment[offset] >> 4;
        const tableId = segment[offset] & 0x0f;
        if (precisionBits > 1 || tableId > 3) fail('JPEG com tabela de quantização inválida');
        offset += 1 + 64 * (precisionBits + 1);
      }
      if (offset !== segment.length) fail('JPEG com tabela de quantização truncada');
      sawDqt = true;
    } else if (marker === 0xc4) {
      // DHT: sequência de tabelas [Tc/Th][16 contagens][símbolos]
      let offset = 0;
      while (offset < segment.length) {
        if (offset + 17 > segment.length) fail('JPEG com tabela de Huffman truncada');
        const tableClass = segment[offset] >> 4;
        const tableId = segment[offset] & 0x0f;
        let symbols = 0;
        for (let i = 1; i <= 16; i++) symbols += segment[offset + i];
        if (tableClass > 1 || tableId > 3 || symbols > 256) fail('JPEG com tabela de Huffman inválida');
        offset += 17 + symbols;
      }
      if (offset !== segment.length) fail('JPEG com tabela de Huffman truncada');
      sawDht = true;
    } else if (marker === 0xdd) {
      if (length !== 4) fail('JPEG com intervalo de reinício inválido');
    } else if (marker === 0xda) {
      if (!frame) fail('JPEG com scan antes do frame');
      const scanComponents = segment[0];
      if (scanComponents < 1 || scanComponents > 4 || segment.length !== 4 + 2 * scanComponents) fail('JPEG com cabeçalho de scan inválido');
      scans++;
      pos += length;
      // Os dados comprimidos vão até o próximo marcador de verdade (FF00 e FFD0-D7 fazem parte dos dados).
      for (;;) {
        pos = buf.indexOf(0xff, pos);
        if (pos === -1 || pos + 1 >= buf.length) fail('JPEG truncado (dados da imagem incompletos)');
        const next = buf[pos + 1];
        if (next === 0x00 || (next >= 0xd0 && next <= 0xd7)) pos += 2;
        else if (next === 0xff) pos += 1;
        else break;
      }
      continue;
    }
    pos += length;
  }

  if (!frame) fail('JPEG sem frame (SOF)');
  if (!sawDqt || !sawDht) fail('JPEG sem tabelas de quantização/Huffman');
  if (scans === 0) fail('JPEG sem dados de imagem (scan)');
  return frame;
}

// ======================================================================================
// WebP
// ======================================================================================

interface RiffChunk {
  type: string;
  start: number; // início dos dados
  size: number;
}

function readRiffChunks(buf: Buffer, start: number, end: number): RiffChunk[] {
  const chunks: RiffChunk[] = [];
  let pos = start;
  while (pos < end) {
    if (pos + 8 > end) fail('WebP com chunk incompleto');
    const size = buf.readUInt32LE(pos + 4);
    const dataEnd = pos + 8 + size;
    if (dataEnd > end) fail('WebP com chunk maior que o arquivo');
    chunks.push({ type: buf.toString('latin1', pos, pos + 4), start: pos + 8, size });
    pos = dataEnd + (size & 1); // chunks têm alinhamento par
  }
  return chunks;
}

function webpBitstreamSize(buf: Buffer, chunk: RiffChunk): { width: number; height: number } {
  const d = chunk.start;
  if (chunk.type === 'VP8 ') {
    if (chunk.size < 10) fail('WebP (VP8) truncado');
    const tag = buf[d] | (buf[d + 1] << 8) | (buf[d + 2] << 16);
    if (tag & 1) fail('WebP (VP8) não é um quadro-chave');
    if (buf[d + 3] !== 0x9d || buf[d + 4] !== 0x01 || buf[d + 5] !== 0x2a) fail('WebP (VP8) com código de início inválido');
    if (((tag >> 5) & 0x7ffff) > chunk.size - 10) fail('WebP (VP8) com partição maior que o chunk');
    return { width: buf.readUInt16LE(d + 6) & 0x3fff, height: buf.readUInt16LE(d + 8) & 0x3fff };
  }
  // VP8L
  if (chunk.size < 5 || buf[d] !== 0x2f) fail('WebP (VP8L) com assinatura inválida');
  const bits = buf.readUInt32LE(d + 1);
  if (bits >>> 29 !== 0) fail('WebP (VP8L) com versão não suportada');
  return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
}

const isBitstream = (c: RiffChunk) => c.type === 'VP8 ' || c.type === 'VP8L';
const u24 = (buf: Buffer, offset: number) => buf[offset] | (buf[offset + 1] << 8) | (buf[offset + 2] << 16);

function validateWebp(buf: Buffer) {
  const riffEnd = buf.readUInt32LE(4) + 8;
  if (riffEnd > buf.length) fail('WebP truncado (o tamanho declarado é maior que o arquivo)');
  if (riffEnd < 20) fail('WebP sem conteúdo');

  const chunks = readRiffChunks(buf, 12, riffEnd);
  const first = chunks[0];

  let size: { width: number; height: number };
  if (isBitstream(first)) {
    size = webpBitstreamSize(buf, first);
  } else if (first.type === 'VP8X') {
    if (first.size < 10) fail('WebP (VP8X) truncado');
    const animated = (buf[first.start] & 0x02) !== 0;
    const canvas = { width: u24(buf, first.start + 4) + 1, height: u24(buf, first.start + 7) + 1 };
    if (animated) {
      const frames = chunks.filter((c) => c.type === 'ANMF');
      if (frames.length === 0) fail('WebP animado sem quadros');
      for (const frame of frames) {
        if (frame.size < 16) fail('WebP (ANMF) truncado');
        const inner = readRiffChunks(buf, frame.start + 16, frame.start + frame.size).find(isBitstream);
        if (!inner) fail('WebP (ANMF) sem dados de imagem');
        const frameSize = webpBitstreamSize(buf, inner);
        if (frameSize.width !== u24(buf, frame.start + 6) + 1 || frameSize.height !== u24(buf, frame.start + 9) + 1) {
          fail('WebP (ANMF) com dimensões incoerentes');
        }
      }
    } else {
      const bitstreams = chunks.filter(isBitstream);
      if (bitstreams.length !== 1) fail('WebP deve ter exatamente um bitstream de imagem');
      const frameSize = webpBitstreamSize(buf, bitstreams[0]);
      if (frameSize.width !== canvas.width || frameSize.height !== canvas.height) fail('WebP com dimensões incoerentes com o canvas');
    }
    size = canvas;
  } else {
    fail('WebP com primeiro chunk desconhecido');
  }

  checkDimensions(size.width, size.height);
  return size;
}
