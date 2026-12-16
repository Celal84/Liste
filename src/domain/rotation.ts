// Rotasyonun saf iş kuralları (veritabanından bağımsız, birim testli).
//
// Model: Şoförler orderIndex'e göre bir halka oluşturur. Tek bir işaretçi
// (pointer) "sıra kimde" bilgisini tutar. İşaretçinin gösterdiği şoför uygun
// değilse (pasif ya da bugün izinli/raporlu) sıra, halkada ondan sonraki ilk
// uygun şoföre geçer. orderIndex izin nedeniyle hiç değişmediği için şoför
// izinden döndüğünde kendiliğinden eski konumundadır.

export interface RingDriver {
  id: number;
  orderIndex: number;
  active: boolean;
}

export type DriverStatus = "ELIGIBLE" | "ON_DUTY" | "ON_LEAVE" | "PASSIVE";

export function sortRing<T extends RingDriver>(drivers: readonly T[]): T[] {
  return [...drivers].sort(
    (a, b) => a.orderIndex - b.orderIndex || a.id - b.id,
  );
}

export function driverStatus(
  driver: RingDriver,
  onLeaveIds: ReadonlySet<number>,
  onDutyIds: ReadonlySet<number> = new Set(),
): DriverStatus {
  if (!driver.active) return "PASSIVE";
  if (onDutyIds.has(driver.id)) return "ON_DUTY";
  if (onLeaveIds.has(driver.id)) return "ON_LEAVE";
  return "ELIGIBLE";
}

/** Halkayı, işaretçinin gösterdiği şoförden başlayacak şekilde döndürür. */
export function ringFrom<T extends RingDriver>(
  drivers: readonly T[],
  pointerId: number | null,
): T[] {
  const ring = sortRing(drivers);
  const idx =
    pointerId === null ? -1 : ring.findIndex((d) => d.id === pointerId);
  const start = idx < 0 ? 0 : idx;
  return [...ring.slice(start), ...ring.slice(0, start)];
}

/** Şu an sırası olan şoför: işaretçiden itibaren halkadaki ilk uygun şoför. */
export function findCurrent<T extends RingDriver>(
  drivers: readonly T[],
  pointerId: number | null,
  onLeaveIds: ReadonlySet<number>,
): T | null {
  return (
    ringFrom(drivers, pointerId).find(
      (d) => driverStatus(d, onLeaveIds) === "ELIGIBLE",
    ) ?? null
  );
}

/** Verilen şoförden sonra halkada gelen şoförün id'si (görev sonrası yeni işaretçi). */
export function pointerAfter(
  drivers: readonly RingDriver[],
  driverId: number,
): number | null {
  const ring = sortRing(drivers);
  if (ring.length === 0) return null;
  const idx = ring.findIndex((d) => d.id === driverId);
  const next = ring[(idx + 1) % ring.length];
  return next ? next.id : null;
}

/** Görev verme sonucu: görevi alan şoför ve yeni işaretçi. Uygun şoför yoksa null. */
export function assignNext<T extends RingDriver>(
  drivers: readonly T[],
  pointerId: number | null,
  onLeaveIds: ReadonlySet<number>,
): { assigned: T; nextPointerId: number | null } | null {
  const assigned = findCurrent(drivers, pointerId, onLeaveIds);
  if (!assigned) return null;
  return { assigned, nextPointerId: pointerAfter(drivers, assigned.id) };
}

/**
 * Görevden dönen şoförü sıranın sonuna alır: halkada, şu an sırası olan şoförün hemen
 * önüne yerleştirir (böylece bekleyenlerin hepsinden sonra gelir). Yeni orderIndex
 * değerlerini döndürür (id -> orderIndex).
 */
export function moveToQueueEnd(
  drivers: readonly RingDriver[],
  driverId: number,
  currentId: number | null,
  skipped: ReadonlySet<number> = new Set(),
): Map<number, number> {
  const ring = sortRing(drivers).filter((d) => d.id !== driverId);
  const me = drivers.find((d) => d.id === driverId);
  let at = currentId === null ? -1 : ring.findIndex((d) => d.id === currentId);
  if (at < 0) at = ring.length;
  // Sıradakinin hemen önündeki atlanan (pasif/izinli/görevde) şoförlerin önüne gir:
  // böylece onlar geri geldiğinde eski konumları korunur.
  while (at > 0 && skipped.has(ring[at - 1]!.id)) at--;
  if (me) ring.splice(at, 0, me);
  return new Map(ring.map((d, i) => [d.id, i + 1]));
}
