import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../lib/errors';
import { env } from '../config/env';

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: `Adres bulunamadı: ${req.method} ${req.path}` } });
}

// Express hata işleyicisi dört parametreli olmak zorundadır.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    return;
  }
  if (err instanceof ZodError) {
    const details = err.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
    const first = details[0];
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: first ? `Geçersiz veri: ${first.message}` : 'Geçersiz veri.',
        details,
      },
    });
    return;
  }
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({ error: { code: 'BAD_JSON', message: 'İstek gövdesi geçerli JSON değil.' } });
    return;
  }
  if (env.NODE_ENV !== 'test') console.error(err);
  res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Beklenmeyen bir sunucu hatası oluştu.' },
  });
}
