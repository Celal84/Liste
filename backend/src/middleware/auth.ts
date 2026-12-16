import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { forbidden, unauthorized } from '../lib/errors';
import * as userRepo from '../repositories/user.repository';
import { prisma } from '../lib/prisma';
import type { Role } from '../schemas';
import type { AuthUser } from '../types';

export function signToken(userId: number): string {
  return jwt.sign({ sub: String(userId) }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

function readToken(req: Request, allowQuery: boolean): string | null {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7);
  // EventSource başlık gönderemediği için yalnızca SSE ucunda sorgu parametresi kabul edilir.
  if (allowQuery && typeof req.query.token === 'string') return req.query.token;
  return null;
}

/** JWT'yi doğrular ve kullanıcıyı veritabanından yükler (pasifleştirme anında etkili olur). */
export function authenticate(options: { allowQueryToken?: boolean } = {}) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const token = readToken(req, options.allowQueryToken ?? false);
    if (!token) throw unauthorized();
    let userId: number;
    try {
      const payload = jwt.verify(token, env.JWT_SECRET);
      userId = Number(typeof payload === 'string' ? NaN : payload.sub);
    } catch {
      throw unauthorized('Oturumunuzun süresi doldu. Lütfen tekrar giriş yapın.');
    }
    const user = Number.isInteger(userId) ? await userRepo.findById(prisma, userId) : null;
    if (!user || !user.active) throw unauthorized('Hesabınız bulunamadı veya pasif durumda.');
    req.user = { id: user.id, username: user.username, fullName: user.fullName, role: user.role as Role };
    next();
  };
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) throw unauthorized();
    if (!roles.includes(req.user.role)) throw forbidden();
    next();
  };
}

export const requireAdmin = requireRole('ADMIN');

export function currentUser(req: Request): AuthUser {
  if (!req.user) throw unauthorized();
  return req.user;
}
