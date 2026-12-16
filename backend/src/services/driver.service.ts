import type { Driver } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { badRequest, notFound } from '../lib/errors';
import * as driverRepo from '../repositories/driver.repository';
import * as rotationRepo from '../repositories/rotation.repository';
import * as auditRepo from '../repositories/audit.repository';
import type { AuthUser } from '../types';

const snapshot = (d: Driver) => ({
  fullName: d.fullName,
  phone: d.phone,
  code: d.code,
  active: d.active,
  orderIndex: d.orderIndex,
});

export const listDrivers = () => driverRepo.list(prisma);

/** Yeni şoför her zaman sıranın sonuna eklenir. */
export async function createDriver(
  input: { fullName: string; phone: string | null; code: string | null },
  actor: AuthUser,
) {
  return prisma.$transaction(async (tx) => {
    await rotationRepo.lock(tx);
    const orderIndex = (await driverRepo.maxOrderIndex(tx)) + 1;
    const driver = await driverRepo.create(tx, { ...input, orderIndex });
    const state = await rotationRepo.get(tx);
    if (state && state.currentDriverId === null) await rotationRepo.setPointer(tx, driver.id);
    await auditRepo.record(tx, {
      userId: actor.id,
      action: 'DRIVER_CREATE',
      entity: 'Driver',
      entityId: driver.id,
      after: snapshot(driver),
    });
    return driver;
  });
}

/** Şoför silinmez; active=false ile arşivlenir ve rotasyondan çıkar. */
export async function updateDriver(
  id: number,
  input: { fullName?: string; phone?: string | null; code?: string | null; active?: boolean },
  actor: AuthUser,
) {
  return prisma.$transaction(async (tx) => {
    await rotationRepo.lock(tx);
    const before = await driverRepo.findById(tx, id);
    if (!before) throw notFound('Şoför bulunamadı.');
    const after = await driverRepo.update(tx, id, input);
    const action =
      input.active === undefined || input.active === before.active
        ? 'DRIVER_UPDATE'
        : input.active
          ? 'DRIVER_ACTIVATE'
          : 'DRIVER_DEACTIVATE';
    await auditRepo.record(tx, {
      userId: actor.id,
      action,
      entity: 'Driver',
      entityId: id,
      before: snapshot(before),
      after: snapshot(after),
    });
    return after;
  });
}

/** Halkadaki sıralamayı (orderIndex) yeniden belirler. Manuel müdahaledir, neden zorunludur. */
export async function reorderDrivers(driverIds: number[], reason: string, actor: AuthUser) {
  return prisma.$transaction(async (tx) => {
    await rotationRepo.lock(tx);
    const drivers = await driverRepo.list(tx);
    const existing = new Set(drivers.map((d) => d.id));
    const unique = new Set(driverIds);
    if (unique.size !== driverIds.length || unique.size !== existing.size || driverIds.some((i) => !existing.has(i))) {
      throw badRequest('Sıralama listesi tüm şoförleri birer kez içermelidir.', 'INVALID_ORDER');
    }
    for (const [i, id] of driverIds.entries()) await driverRepo.update(tx, id, { orderIndex: i + 1 });
    await auditRepo.record(tx, {
      userId: actor.id,
      action: 'ROTATION_REORDER',
      entity: 'RotationState',
      entityId: 1,
      reason,
      before: { order: drivers.map((d) => ({ id: d.id, fullName: d.fullName })) },
      after: {
        order: driverIds.map((id) => ({ id, fullName: drivers.find((d) => d.id === id)?.fullName })),
      },
    });
    return driverRepo.list(tx);
  });
}
