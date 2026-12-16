import type { Prisma } from '@prisma/client';
import type { Db } from '../lib/prisma';

export const list = (db: Db) => db.driver.findMany({ orderBy: [{ orderIndex: 'asc' }, { id: 'asc' }] });
export const findById = (db: Db, id: number) => db.driver.findUnique({ where: { id } });
export const maxOrderIndex = async (db: Db): Promise<number> =>
  (await db.driver.aggregate({ _max: { orderIndex: true } }))._max.orderIndex ?? 0;
export const create = (db: Db, data: Prisma.DriverUncheckedCreateInput) => db.driver.create({ data });
export const update = (db: Db, id: number, data: Prisma.DriverUncheckedUpdateInput) =>
  db.driver.update({ where: { id }, data });
