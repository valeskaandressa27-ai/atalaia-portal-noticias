import { config } from '../config';
import { uploadImageBuffer } from '../lib/cloudinary';
import { AppError } from '../lib/errors';
import { MAX_IMAGE_PIXELS, MAX_IMAGE_SIDE, validateImageIntegrity } from '../lib/imageIntegrity';

const formatInt = (value: number) => value.toLocaleString('pt-BR');

/** Mensagem para o usuário: mostra o tamanho da imagem enviada e o limite, para ele saber quanto reduzir. */
export function tooLargeMessage(width: number, height: number): string {
  return (
    `A imagem tem dimensões acima do permitido: ${formatInt(width)} × ${formatInt(height)} px ` +
    `(${formatInt(width * height)} pixels). O máximo é ${MAX_IMAGE_PIXELS / 1_000_000} megapixels ` +
    `(${formatInt(MAX_IMAGE_PIXELS)} pixels) e ${formatInt(MAX_IMAGE_SIDE)} px por lado. Reduza a imagem e envie novamente.`
  );
}

/** Confere os "magic bytes" do arquivo: o Content-Type enviado pelo cliente pode ser falsificado. */
export function hasImageSignature(buf: Buffer): boolean {
  const isJpeg = buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng =
    buf.length > 8 &&
    buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isWebp =
    buf.length > 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  return isJpeg || isPng || isWebp;
}

const REDACTED = '[REDACTED]';

/** Remove credenciais e tokens de um texto antes de ele ir para o log do servidor. */
function redactSecrets(text: string): string {
  let safe = text.replace(/eyJ[\w-]+\.[\w-]+\.[\w-]*/g, REDACTED); // qualquer JWT (cookie de sessão)
  const secrets = [config.CLOUDINARY_API_SECRET, config.CLOUDINARY_API_KEY, config.CLOUDINARY_CLOUD_NAME, config.JWT_SECRET];
  for (const secret of secrets) {
    if (secret) safe = safe.split(secret).join(REDACTED);
  }
  return safe;
}

/**
 * Resumo seguro de um erro do Cloudinary para o log: só nome, status HTTP e mensagem (nunca o objeto
 * inteiro, que poderia carregar opções de requisição), já sem credenciais.
 * O cliente da API NUNCA recebe esse texto: ele só vê a mensagem genérica do UPLOAD_FAILED.
 */
function describeUploadError(error: unknown): string {
  const info = (typeof error === 'object' && error !== null ? error : {}) as { name?: unknown; message?: unknown; http_code?: unknown };
  const name = typeof info.name === 'string' ? info.name : typeof error;
  const message = typeof info.message === 'string' ? info.message : typeof error === 'string' ? error : 'sem mensagem';
  const http = typeof info.http_code === 'number' ? ` (HTTP ${info.http_code})` : '';
  return redactSecrets(`${name}${http}: ${message}`).slice(0, 300);
}

export const uploadService = {
  async uploadImage(file: Express.Multer.File | undefined) {
    if (!file) {
      throw new AppError(400, 'FILE_REQUIRED', 'Envie uma imagem no campo "image".');
    }
    if (!hasImageSignature(file.buffer)) {
      throw new AppError(400, 'INVALID_IMAGE', 'O arquivo não é uma imagem válida (JPG, PNG ou WebP).');
    }

    // Assinatura correta não basta: o conteúdo precisa estar íntegro ANTES de gastar uma chamada ao Cloudinary.
    const integrity = validateImageIntegrity(file.buffer);
    if (!integrity.ok) {
      console.warn(`[upload] imagem rejeitada: ${integrity.reason}`); // ajuda a diagnosticar falsas rejeições
      if (integrity.tooLarge) {
        throw new AppError(400, 'INVALID_IMAGE', tooLargeMessage(integrity.tooLarge.width, integrity.tooLarge.height));
      }
      throw new AppError(400, 'INVALID_IMAGE', 'A imagem está corrompida ou incompleta. Gere o arquivo novamente e tente de novo.');
    }

    try {
      return await uploadImageBuffer(file.buffer);
    } catch (error) {
      if (error instanceof AppError) throw error; // ex.: 503 "não configurado"
      console.error(`[upload] falha ao enviar para o Cloudinary: ${describeUploadError(error)}`);
      throw new AppError(502, 'UPLOAD_FAILED', 'Falha ao enviar a imagem. Tente novamente.');
    }
  },
};
