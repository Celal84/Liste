import { prisma } from '../lib/prisma';
import { conflict, notFound } from '../lib/errors';
import { formatDateTr } from '../lib/time';
import * as leaveRepo from '../repositories/leave.repository';
import * as driverRepo from '../repositories/driver.repository';
import * as rotationRepo from '../repositories/rotation.repository';
import * as auditRepo from '../repositories/audit.repository';
import type { AuthUser } from '../types';

export const LEAVE_LABEL: Record<string, string> = { LEAVE: 'İzinli', SICK: 'Raporlu' };

export const listLeaves = (q: { driverId?: number; status?: string }) =>
  leaveRepo.list(prisma, {
    ...(q.driverId ? { driverId: q.driverId } : {}),
    ...(q.status ? { status: q.status } : {}),
  });

export async function createLeave(
  input: { driverId: number; type: string; startDate: string; endDate: string; note: string | null },
  actor: AuthUser,
) {
  return prisma.$transaction(async (tx) => {
    // Kilit, aynı şoföre eşzamanlı girilen çakışan izinleri de sıraya sokar.
    await rotationRepo.lock(tx);
    const driver = await driverRepo.findById(tx, input.driverId);
    if (!driver) throw notFound('Şoför bulunamadı.');

    const [clash] = await leaveRepo.activeOverlapping(tx, input.startDate, input.endDate, input.driverId);
    if (clash) {
      throw conflict(
        `${driver.fullName} için ${formatDateTr(clash.startDate)} – ${formatDateTr(clash.endDate)} ` +
          `tarihlerinde zaten "${LEAVE_LABEL[clash.type] ?? clash.type}" kaydı var.`,
        'LEAVE_OVERLAP',
      );
    }
    const leave = await leaveRepo.create(tx, { ...input, createdByUserId: actor.id });
    await auditRepo.record(tx, {
      userId: actor.id,
      action: 'LEAVE_CREATE',
      entity: 'Leave',
      entityId: leave.id,
      after: {
        driverName: driver.fullName,
        type: leave.type,
        startDate: leave.startDate,
        endDate: leave.endDate,
        note: leave.note,
      },
    });
    return leave;
  });
}

export async function cancelLeave(id: number, actor: AuthUser, now: Date = new Date()) {
  return prisma.$transaction(async (tx) => {
    await rotationRepo.lock(tx);
    const before = await leaveRepo.findById(tx, id);
    if (!before) throw notFound('İzin kaydı bulunamadı.');
    if (before.status === 'CANCELLED') throw conflict('Bu izin zaten iptal edilmiş.', 'ALREADY_CANCELLED');
    const after = await leaveRepo.update(tx, id, {
      status: 'CANCELLED',
      cancelledAt: now,
      cancelledByUserId: actor.id,
    });
    await auditRepo.record(tx, {
      userId: actor.id,
      action: 'LEAVE_CANCEL',
      entity: 'Leave',
      entityId: id,
      before: {
        driverName: before.driver.fullName,
        type: before.type,
        startDate: before.startDate,
        endDate: before.endDate,
        status: before.status,
      },
      after: { status: after.status },
    });
    return after;
  });
}
