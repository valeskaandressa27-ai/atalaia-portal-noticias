import { Prisma } from '../generated/prisma/client';
import type { ErrorRequestHandler, RequestHandler, Response } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';
import { config } from '../config';
import { AppError } from '../lib/errors';

function send(res: Response, status: number, code: string, message: string, details?: unknown) {
  res.status(status).json({ error: { code, message, ...(details ? { details } : {}) } });
}

export const notFoundHandler: RequestHandler = (_req, res) => {
  send(res, 404, 'ROUTE_NOT_FOUND', 'Rota não encontrada.');
};

/**
 * Único ponto de saída de erros. Erros esperados viram respostas claras; qualquer outro erro
 * vira um 500 GENÉRICO (sem stack trace, sem SQL, sem caminhos internos). O detalhe vai só para o log do servidor.
 */
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof AppError) return send(res, err.status, err.code, err.message, err.details);

  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message }));
    return send(res, 400, 'VALIDATION_ERROR', 'Dados inválidos. Verifique os campos informados.', details);
  }

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') return send(res, 413, 'FILE_TOO_LARGE', 'A imagem excede o limite de 4 MB.');
    return send(res, 400, 'UPLOAD_ERROR', 'Não foi possível processar o arquivo enviado.');
  }

  const type = (err as { type?: string } | null)?.type;
  if (type === 'entity.parse.failed') return send(res, 400, 'INVALID_JSON', 'Corpo da requisição não é um JSON válido.');
  if (type === 'entity.too.large') return send(res, 413, 'PAYLOAD_TOO_LARGE', 'Corpo da requisição muito grande.');

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') return send(res, 409, 'CONFLICT', 'Já existe um registro com esses dados.');
    if (err.code === 'P2025') return send(res, 404, 'NOT_FOUND', 'Registro não encontrado.');
    if (err.code === 'P2003') return send(res, 409, 'CONFLICT', 'Operação bloqueada por registros relacionados.');
  }

  if (config.NODE_ENV !== 'test') {
    console.error(`[erro] ${req.method} ${req.path}`, err);
  }
  send(res, 500, 'INTERNAL_ERROR', 'Erro interno do servidor. Tente novamente mais tarde.');
};
