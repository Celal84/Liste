import type { Db } from '../lib/prisma';

const ID = 1;

export const get = (db: Db) => db.rotationState.findUnique({ where: { id: ID } });

export const ensure = (db: Db) =>
  db.rotationState.upsert({ where: { id: ID }, update: {}, create: { id: ID } });

/**
 * Rotasyon satırını kilitler ve sürümü artırır. Transaction'ın İLK yazma işlemi
 * olarak çağrılmalıdır: PostgreSQL'de satır kilidi, SQLite'ta yazma kilidi alınır;
 * böylece eşzamanlı rotasyon işlemleri sıraya girer ve kilit açıldıktan sonra
 * yapılan okumalar güncel durumu görür.
 */
export async function lock(db: Db): Promise<void> {
  const res = await db.rotationState.updateMany({ where: { id: ID }, data: { version: { increment: 1 } } });
  if (res.count === 0) await db.rotationState.create({ data: { id: ID, version: 1 } });
}

export const setPointer = (db: Db, currentDriverId: number | null) =>
  db.rotationState.update({ where: { id: ID }, data: { currentDriverId } });
