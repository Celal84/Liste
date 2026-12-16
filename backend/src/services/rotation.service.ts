import { prisma, type Db } from '../lib/prisma';
import { badRequest, conflict, notFound } from '../lib/errors';
import { istanbulDate } from '../lib/time';
import { assignNext, driverStatus, findCurrent, ringFrom } from '../domain/rotation';
import { onLeaveDriverIds } from '../domain/leave';
import * as driverRepo from '../repositories/driver.repository';
import * as rotationRepo from '../repositories/rotation.repository';
import * as leaveRepo from '../repositories/leave.repository';
import * as dutyRepo from '../repositories/duty.repository';
import * as auditRepo from '../repositories/audit.repository';
import type { AuthUser } from '../types';

async function loadContext(db: Db, now: Date) {
  const today = istanbulDate(now);
  const [drivers, state, leaves] = await Promise.all([
    driverRepo.list(db),
    rotationRepo.ensure(db),
    leaveRepo.activeOverlapping(db, today, today),
  ]);
  return { today, drivers, state, leaves, onLeave: onLeaveDriverIds(leaves, today) };
}

/** Ana ekran verisi: sıradaki şoför ve ondan başlayan sıra listesi. */
export async function getRotation(now: Date = new Date()) {
  const { today, drivers, state, leaves, onLeave } = await loadContext(prisma, now);
  const current = findCurrent(drivers, state.currentDriverId, onLeave);
  const queue = ringFrom(drivers, current?.id ?? state.currentDriverId)
    .filter((d) => d.active)
    .map((d) => {
      const leave = leaves.find((l) => l.driverId === d.id);
      return {
        driver: { id: d.id, fullName: d.fullName, code: d.code, orderIndex: d.orderIndex },
        status: driverStatus(d, onLeave),
        isCurrent: d.id === current?.id,
        leave: leave ? { id: leave.id, type: leave.type, startDate: leave.startDate, endDate: leave.endDate } : null,
      };
    });
  return {
    today,
    version: state.version,
    current: queue.find((q) => q.isCurrent) ?? null,
    queue,
  };
}

/**
 * Görev Ver: sıradaki şoföre görev kaydı açar ve sırayı ilerletir.
 * Eşzamanlılık: transaction önce rotasyon satırını kilitler; ikinci istek kilit
 * açılınca güncel sırayı okur ve ekranındaki şoförle (expectedDriverId)
 * uyuşmadığı için 409 alır. Böylece aynı sıra için iki görev açılamaz.
 */
export async function assignDuty(
  input: { expectedDriverId: number; note: string | null; assignedByName: string | null },
  actor: AuthUser,
  now: Date = new Date(),
) {
  return prisma.$transaction(async (tx) => {
    await rotationRepo.lock(tx);
    const { drivers, state, onLeave } = await loadContext(tx, now);
    const result = assignNext(drivers, state.currentDriverId, onLeave);
    if (!result) throw conflict('Görev verilebilecek uygun şoför yok.', 'NO_ELIGIBLE_DRIVER');
    if (result.assigned.id !== input.expectedDriverId) {
      throw conflict(
        `Sıra değişti: şu an sıradaki şoför ${result.assigned.fullName}. Ekran güncellendi, lütfen tekrar deneyin.`,
        'ROTATION_CHANGED',
      );
    }
    const duty = await dutyRepo.create(tx, {
      driverId: result.assigned.id,
      assignedAt: now,
      note: input.note,
      assignedByName: input.assignedByName,
      assignedByUserId: actor.id,
    });
    await rotationRepo.setPointer(tx, result.nextPointerId);
    await auditRepo.record(tx, {
      userId: actor.id,
      action: 'DUTY_ASSIGN',
      entity: 'Duty',
      entityId: duty.id,
      before: { pointerDriverId: state.currentDriverId },
      after: { driverId: duty.driverId, driverName: result.assigned.fullName, pointerDriverId: result.nextPointerId },
    });
    return duty;
  });
}

/** Manuel sıra değişikliği: sıradaki şoförü elle belirler. Neden zorunludur ve loglanır. */
export async function setCurrentDriver(
  input: { driverId: number; reason: string },
  actor: AuthUser,
  now: Date = new Date(),
) {
  await prisma.$transaction(async (tx) => {
    await rotationRepo.lock(tx);
    const { drivers, state, onLeave } = await loadContext(tx, now);
    const target = drivers.find((d) => d.id === input.driverId);
    if (!target) throw notFound('Şoför bulunamadı.');
    const status = driverStatus(target, onLeave);
    if (status !== 'ELIGIBLE') {
      throw badRequest(
        status === 'PASSIVE'
          ? 'Pasif şoföre sıra verilemez.'
          : 'İzinli/raporlu şoföre sıra verilemez. Önce izni iptal edin.',
        'DRIVER_NOT_ELIGIBLE',
      );
    }
    const previous = findCurrent(drivers, state.currentDriverId, onLeave);
    await rotationRepo.setPointer(tx, target.id);
    await auditRepo.record(tx, {
      userId: actor.id,
      action: 'ROTATION_MANUAL_SET',
      entity: 'RotationState',
      entityId: 1,
      reason: input.reason,
      before: { driverId: previous?.id ?? null, driverName: previous?.fullName ?? null },
      after: { driverId: target.id, driverName: target.fullName },
    });
  });
  return getRotation(now);
}
