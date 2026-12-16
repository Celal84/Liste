import type { Prisma } from '@prisma/client';
import type { Db } from '../lib/prisma';

export const include = {
  driver: { select: { id: true, fullName: true, code: true } },
  createdByUser: { select: { id: true, fullName: true } },
  cancelledByUser: { select: { id: true, fullName: true } },
} satisfies Prisma.LeaveInclude;

export const create = (db: Db, data: Prisma.LeaveUncheckedCreateInput) => db.leave.create({ data, include });
export const findById = (db: Db, id: number) => db.leave.findUnique({ where: { id }, include });
export const update = (db: Db, id: number, data: Prisma.LeaveUncheckedUpdateInput) =>
  db.leave.update({ where: { id }, data, include });
export const list = (db: Db, where: Prisma.LeaveWhereInput) =>
  db.leave.findMany({ where, include, orderBy: [{ startDate: 'desc' }, { id: 'desc' }] });

/** [from, to] aralığıyla kesişen aktif izinler. */
export const activeOverlapping = (db: Db, from: string, to: string, driverId?: number) =>
  db.leave.findMany({
    where: {
      status: 'ACTIVE',
      startDate: { lte: to },
      endDate: { gte: from },
      ...(driverId ? { driverId } : {}),
    },
    orderBy: { startDate: 'asc' },
  });
