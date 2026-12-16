// Ekranlar için saf hesaplamalar (veri dosyalarından türetilir).
import { daysWithin, onLeaveDriverIds } from "./leave";
import type {
  Driver,
  DriverStatus,
  Duty,
  DutyStatus,
  Leave,
  LeaveType,
  State,
} from "./model";
import { driverStatus, findCurrent, ringFrom } from "./rotation";
import { addDays, dayStartUtc } from "../lib/time";

export interface QueueItem {
  driver: Pick<Driver, "id" | "fullName" | "code" | "orderIndex">;
  status: DriverStatus;
  isCurrent: boolean;
  leave: {
    id: number;
    type: LeaveType;
    startDate: string;
    endDate: string;
  } | null;
  /** Görevdeyse: görev kaydı ve başladığı an. */
  duty: { id: number; since: string } | null;
}

export interface RotationView {
  today: string;
  current: QueueItem | null;
  queue: QueueItem[];
}

/** Görevde olan şoförler. */
export const onDutyIds = (state: State): Set<number> =>
  new Set((state.rotation.onDuty ?? []).map((x) => x.driverId));

/** Bugün sırada atlanacak şoförler: izinli/raporlu veya görevde. */
export const unavailableIds = (state: State, today: string): Set<number> =>
  new Set([...onLeaveDriverIds(state.leaves, today), ...onDutyIds(state)]);

/** Sıradaki şoför ve ondan başlayan sıra listesi (pasifler gösterilmez). */
export function rotationView(state: State, today: string): RotationView {
  const onLeave = onLeaveDriverIds(state.leaves, today);
  const onDuty = onDutyIds(state);
  const current = findCurrent(
    state.drivers,
    state.rotation.currentDriverId,
    new Set([...onLeave, ...onDuty]),
  );
  const todaysLeaves = state.leaves.filter(
    (l) => l.status === "ACTIVE" && l.startDate <= today && today <= l.endDate,
  );
  const queue = ringFrom(
    state.drivers,
    current?.id ?? state.rotation.currentDriverId,
  )
    .filter((d) => d.active)
    .map((d): QueueItem => {
      const leave = todaysLeaves.find((l) => l.driverId === d.id);
      return {
        driver: {
          id: d.id,
          fullName: d.fullName,
          code: d.code,
          orderIndex: d.orderIndex,
        },
        status: driverStatus(d, onLeave, onDuty),
        duty: ((x) => (x ? { id: x.dutyId, since: x.since } : null))(
          state.rotation.onDuty?.find((x) => x.driverId === d.id),
        ),
        isCurrent: d.id === current?.id,
        leave: leave
          ? {
              id: leave.id,
              type: leave.type,
              startDate: leave.startDate,
              endDate: leave.endDate,
            }
          : null,
      };
    });
  return { today, current: queue.find((q) => q.isCurrent) ?? null, queue };
}

export interface DutyFilter {
  from?: string;
  to?: string;
  driverId?: number;
  status?: DutyStatus;
}

/** Tarihler İstanbul takvim günüdür (uçlar dahil). Sonuç yeniden eskiye sıralıdır. */
export function filterDuties(duties: readonly Duty[], f: DutyFilter): Duty[] {
  const from = f.from ? dayStartUtc(f.from).getTime() : -Infinity;
  const to = f.to ? dayStartUtc(addDays(f.to, 1)).getTime() : Infinity;
  return duties
    .filter((d) => {
      const t = Date.parse(d.assignedAt);
      return (
        t >= from &&
        t < to &&
        (!f.driverId || d.driverId === f.driverId) &&
        (!f.status || d.status === f.status)
      );
    })
    .sort((a, b) => b.assignedAt.localeCompare(a.assignedAt) || b.id - a.id);
}

export interface DriverStat {
  driverId: number;
  fullName: string;
  code: string | null;
  active: boolean;
  completed: number;
  cancelled: number;
  leaveDays: number;
  sickDays: number;
  lastDutyAt: string | null;
}

export interface ReportFilter {
  from: string;
  to: string;
  driverId?: number;
  status?: DutyStatus;
}

export interface Report {
  filter: ReportFilter;
  rows: Duty[];
  drivers: DriverStat[];
  totals: {
    completed: number;
    cancelled: number;
    leaveDays: number;
    sickDays: number;
  };
}

export function buildReport(
  drivers: readonly Driver[],
  duties: readonly Duty[],
  leaves: readonly Leave[],
  filter: ReportFilter,
): Report {
  const rows = filterDuties(duties, filter);
  // İstatistikler durum filtresinden bağımsızdır: tamamlanan ve iptal ayrı sayılır.
  const inRange = filterDuties(duties, { ...filter, status: undefined });

  const stats = new Map<number, DriverStat>();
  for (const d of [...drivers].sort((a, b) => a.orderIndex - b.orderIndex)) {
    if (filter.driverId && d.id !== filter.driverId) continue;
    stats.set(d.id, {
      driverId: d.id,
      fullName: d.fullName,
      code: d.code,
      active: d.active,
      completed: 0,
      cancelled: 0,
      leaveDays: 0,
      sickDays: 0,
      lastDutyAt: null,
    });
  }
  for (const duty of inRange) {
    const s = stats.get(duty.driverId);
    if (!s) continue;
    if (duty.status === "CANCELLED") s.cancelled += 1;
    else {
      s.completed += 1;
      if (!s.lastDutyAt || duty.assignedAt > s.lastDutyAt)
        s.lastDutyAt = duty.assignedAt;
    }
  }
  for (const l of leaves) {
    const s = stats.get(l.driverId);
    if (
      !s ||
      l.status !== "ACTIVE" ||
      l.endDate < filter.from ||
      l.startDate > filter.to
    )
      continue;
    const days = daysWithin(l, filter.from, filter.to);
    if (l.type === "SICK") s.sickDays += days;
    else s.leaveDays += days;
  }
  // Pasif olup aralıkta hiç kaydı olmayan şoförler raporu kalabalıklaştırmasın.
  const list = [...stats.values()].filter(
    (s) => s.active || s.completed + s.cancelled + s.leaveDays + s.sickDays > 0,
  );
  const sum = (fn: (s: DriverStat) => number) =>
    list.reduce((n, s) => n + fn(s), 0);
  return {
    filter,
    rows,
    drivers: list,
    totals: {
      completed: sum((s) => s.completed),
      cancelled: sum((s) => s.cancelled),
      leaveDays: sum((s) => s.leaveDays),
      sickDays: sum((s) => s.sickDays),
    },
  };
}

/** Görevi veren: serbest metin girildiyse o, yoksa kaydı giren kullanıcı. */
export const assignedByLabel = (d: Duty) =>
  d.assignedByName ?? d.assignedBy.fullName;
