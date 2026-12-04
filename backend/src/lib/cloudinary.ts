import { v2 as cloudinary } from 'cloudinary';
import { config } from '../config';
import { AppError } from './errors';

/** Nomes (nunca valores) das variáveis do Cloudinary que estão ausentes ou em branco. */
export function missingCloudinaryVariables(): string[] {
  const variables = {
    CLOUDINARY_CLOUD_NAME: config.CLOUDINARY_CLOUD_NAME,
    CLOUDINARY_API_KEY: config.CLOUDINARY_API_KEY,
    CLOUDINARY_API_SECRET: config.CLOUDINARY_API_SECRET,
  };
  return Object.entries(variables)
    .filter(([, value]) => !value)
    .map(([name]) => name);
}

export function isCloudinaryConfigured(): boolean {
  return missingCloudinaryVariables().length === 0;
}

/** Envia o buffer da imagem para o Cloudinary (nada é gravado em disco) e devolve a URL https. */
export async function uploadImageBuffer(buffer: Buffer): Promise<string> {
  const missing = missingCloudinaryVariables();
  if (missing.length > 0) {
    // O operador vê QUAL variável falta (configuração parcial inclusive); o cliente da API recebe só a mensagem genérica.
    console.error(`[upload] Cloudinary não configurado. Variáveis ausentes ou em branco: ${missing.join(', ')}.`);
    throw new AppError(503, 'UPLOAD_NOT_CONFIGURED', 'O envio de imagens não está configurado no servidor.');
  }

  cloudinary.config({
    cloud_name: config.CLOUDINARY_CLOUD_NAME,
    api_key: config.CLOUDINARY_API_KEY,
    api_secret: config.CLOUDINARY_API_SECRET,
    secure: true,
  });

  return new Promise<string>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: 'portal-noticias', resource_type: 'image', allowed_formats: ['jpg', 'png', 'webp'] },
      (error, result) => {
        if (error || !result) return reject(error ?? new Error('Resposta vazia do Cloudinary'));
        resolve(result.secure_url);
      },
    );
    stream.end(buffer);
  });
}
