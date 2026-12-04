import multer from 'multer';
import { AppError } from '../lib/errors';

export const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB (a Vercel limita o corpo da requisição a 4,5 MB)
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

// memoryStorage: o arquivo fica só na memória e vai direto ao Cloudinary (a Vercel não tem disco permanente).
export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 0 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME.has(file.mimetype)) {
      return cb(new AppError(400, 'INVALID_FILE_TYPE', 'Formato não permitido. Envie JPG, PNG ou WebP.'));
    }
    cb(null, true);
  },
}).single('image');
