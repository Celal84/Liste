import type { Prisma } from '@prisma/client';
import type { Db } from '../lib/prisma';

export const publicSelect = {
  id: true,
  username: true,
  fullName: true,
  role: true,
  active: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

export const findById = (db: Db, id: number) => db.user.findUnique({ where: { id } });
export const findByUsername = (db: Db, username: string) => db.user.findUnique({ where: { username } });
export const list = (db: Db) => db.user.findMany({ select: publicSelect, orderBy: { id: 'asc' } });
export const countActiveByRole = (db: Db, role: string, excludeId?: number) =>
  db.user.count({ where: { role, active: true, ...(excludeId ? { id: { not: excludeId } } : {}) } });
export const create = (db: Db, data: Prisma.UserUncheckedCreateInput) =>
  db.user.create({ data, select: publicSelect });
export const update = (db: Db, id: number, data: Prisma.UserUncheckedUpdateInput) =>
  db.user.update({ where: { id }, data, select: publicSelect });
