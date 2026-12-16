import { prisma } from '../lib/prisma';
import { daysWithin } from '../domain/leave';
import * as dutyRepo from '../repositories/duty.repository';
import * as leaveRepo from '../repositories/leave.repository';
import * as driverRepo from '../repositories/driver.repository';
import { dutyWhere } from './duty.service';
import type { ReportQuery } from '../schemas';

export interface DriverStat {
  driverId: number;
  fullName: string;
  code: string | null;
  active: boolean;
  completed: number;
  cancelled: number;
  leaveDays: number;
  sickDays: number;
  lastDutyAt: Date | null;
}

export async function buildReport(q: ReportQuery) {
  const [rows, allInRange, leaves, drivers] = await Promise.all([
    dutyRepo.list(prisma, dutyWhere(q)),
    // İstatistikler durum filtresinden bağımsızdır: tamamlanan ve iptal ayrı sayılır.
    dutyRepo.list(prisma, dutyWhere({ ...q, status: undefined })),
    leaveRepo.activeOverlapping(prisma, q.from, q.to, q.driverId),
    driverRepo.list(prisma),
  ]);

  const stats = new Map<number, DriverStat>();
  for (const d of drivers) {
    if (q.driverId && d.id !== q.driverId) continue;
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
  for (const duty of allInRange) {
    const s = stats.get(duty.driverId);
    if (!s) continue;
    if (duty.status === 'CANCELLED') s.cancelled += 1;
    else {
      s.completed += 1;
      if (!s.lastDutyAt || duty.assignedAt > s.lastDutyAt) s.lastDutyAt = duty.assignedAt;
    }
  }
  for (const leave of leaves) {
    const s = stats.get(leave.driverId);
    if (!s) continue;
    const days = daysWithin(leave, q.from, q.to);
    if (leave.type === 'SICK') s.sickDays += days;
    else s.leaveDays += days;
  }

  // Pasif olup aralıkta hiç kaydı olmayan şoförler raporu kalabalıklaştırmasın.
  const drivers_ = [...stats.values()].filter(
    (s) => s.active || s.completed + s.cancelled + s.leaveDays + s.sickDays > 0,
  );
  const sum = (f: (s: DriverStat) => number) => drivers_.reduce((n, s) => n + f(s), 0);

  return {
    filter: q,
    rows,
    drivers: drivers_,
    totals: {
      completed: sum((s) => s.completed),
      cancelled: sum((s) => s.cancelled),
      leaveDays: sum((s) => s.leaveDays),
      sickDays: sum((s) => s.sickDays),
    },
  };
}

export type Report = Awaited<ReturnType<typeof buildReport>>;
