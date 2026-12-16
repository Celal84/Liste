import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { conflict, notFound } from '../lib/errors';
import { addDays, dayStartUtc } from '../lib/time';
import * as dutyRepo from '../repositories/duty.repository';
import * as auditRepo from '../repositories/audit.repository';
import type { DutyQuery } from '../schemas';
import type { AuthUser } from '../types';

/** Rapor ve geçmiş için ortak filtre. Tarihler İstanbul takvim günüdür (uçlar dahil). */
export function dutyWhere(q: {
  from?: string;
  to?: string;
  driverId?: number;
  status?: string;
}): Prisma.DutyWhereInput {
  const assignedAt: Prisma.DateTimeFilter = {};
  if (q.from) assignedAt.gte = dayStartUtc(q.from);
  if (q.to) assignedAt.lt = dayStartUtc(addDays(q.to, 1));
  return {
    ...(q.from || q.to ? { assignedAt } : {}),
    ...(q.driverId ? { driverId: q.driverId } : {}),
    ...(q.status ? { status: q.status } : {}),
  };
}

export async function listDuties(q: DutyQuery) {
  const where = dutyWhere(q);
  const [total, items] = await Promise.all([
    dutyRepo.count(prisma, where),
    dutyRepo.list(prisma, where, { skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
  ]);
  return { items, total, page: q.page, pageSize: q.pageSize };
}

/**
 * Görev kayıtları silinemez; yanlış kayıt "iptal" işaretlenir.
 * İptal sırayı geri almaz — gerekiyorsa yönetici sırayı manuel düzeltir.
 */
export async function cancelDuty(id: number, reason: string, actor: AuthUser, now: Date = new Date()) {
  return prisma.$transaction(async (tx) => {
    const before = await dutyRepo.findById(tx, id);
    if (!before) throw notFound('Görev kaydı bulunamadı.');
    if (before.status === 'CANCELLED') throw conflict('Bu görev zaten iptal edilmiş.', 'ALREADY_CANCELLED');
    const after = await dutyRepo.update(tx, id, {
      status: 'CANCELLED',
      cancelledAt: now,
      cancelledByUserId: actor.id,
      cancelledReason: reason,
    });
    await auditRepo.record(tx, {
      userId: actor.id,
      action: 'DUTY_CANCEL',
      entity: 'Duty',
      entityId: id,
      reason,
      before: { status: before.status, driverName: before.driver.fullName },
      after: { status: after.status },
    });
    return after;
  });
}
