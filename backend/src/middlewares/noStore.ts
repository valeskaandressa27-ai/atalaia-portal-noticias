import type { NextFunction, Request, Response } from 'express';

/** Respostas autenticadas nunca devem ser guardadas em cache (navegador, proxy ou CDN). */
export function noStore(_req: Request, res: Response, next: NextFunction) {
  res.set('Cache-Control', 'no-store');
  next();
}
