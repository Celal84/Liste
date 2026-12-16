import type { Prisma } from '@prisma/client';
import type { Db } from '../lib/prisma';

export const include = {
  driver: { select: { id: true, fullName: true, code: true } },
  assignedByUser: { select: { id: true, fullName: true } },
  cancelledByUser: { select: { id: true, fullName: true } },
} satisfies Prisma.DutyInclude;

export type DutyWithRelations = Prisma.DutyGetPayload<{ include: typeof include }>;

export const create = (db: Db, data: Prisma.DutyUncheckedCreateInput) => db.duty.create({ data, include });
export const findById = (db: Db, id: number) => db.duty.findUnique({ where: { id }, include });
export const update = (db: Db, id: number, data: Prisma.DutyUncheckedUpdateInput) =>
  db.duty.update({ where: { id }, data, include });
export const count = (db: Db, where: Prisma.DutyWhereInput) => db.duty.count({ where });
export const list = (db: Db, where: Prisma.DutyWhereInput, page?: { skip: number; take: number }) =>
  db.duty.findMany({ where, include, orderBy: [{ assignedAt: 'desc' }, { id: 'desc' }], ...page });
