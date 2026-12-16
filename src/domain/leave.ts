import { inclusiveDays } from "../lib/time";

export interface DateRange {
  startDate: string; // YYYY-AA-GG, dahil
  endDate: string; // YYYY-AA-GG, dahil
}

// YYYY-AA-GG biçimi sözlük sırasıyla karşılaştırılabilir.
export function isValidRange(r: DateRange): boolean {
  return r.startDate <= r.endDate;
}

export function coversDate(r: DateRange, date: string): boolean {
  return r.startDate <= date && date <= r.endDate;
}

export function rangesOverlap(a: DateRange, b: DateRange): boolean {
  return a.startDate <= b.endDate && b.startDate <= a.endDate;
}

/** İznin [from, to] aralığına düşen gün sayısı (uçlar dahil). */
export function daysWithin(leave: DateRange, from: string, to: string): number {
  const start = leave.startDate > from ? leave.startDate : from;
  const end = leave.endDate < to ? leave.endDate : to;
  return inclusiveDays(start, end);
}

/** Bugün izinli/raporlu olan şoför id'leri. */
export function onLeaveDriverIds(
  leaves: readonly (DateRange & { driverId: number; status: string })[],
  today: string,
): Set<number> {
  const ids = new Set<number>();
  for (const l of leaves)
    if (l.status === "ACTIVE" && coversDate(l, today)) ids.add(l.driverId);
  return ids;
}
