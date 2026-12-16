export type Role = 'ADMIN' | 'VIEWER';
export type DriverStatus = 'ELIGIBLE' | 'ON_LEAVE' | 'PASSIVE';
export type LeaveType = 'LEAVE' | 'SICK';
export type DutyStatus = 'COMPLETED' | 'CANCELLED';

export interface User {
  id: number;
  username: string;
  fullName: string;
  role: Role;
  active?: boolean;
  createdAt?: string;
}

export interface Driver {
  id: number;
  fullName: string;
  phone: string | null;
  code: string | null;
  active: boolean;
  orderIndex: number;
}

interface PersonRef {
  id: number;
  fullName: string;
}
interface DriverRef extends PersonRef {
  code: string | null;
}

export interface QueueItem {
  driver: DriverRef & { orderIndex: number };
  status: DriverStatus;
  isCurrent: boolean;
  leave: { id: number; type: LeaveType; startDate: string; endDate: string } | null;
}

export interface Rotation {
  today: string;
  version: number;
  current: QueueItem | null;
  queue: QueueItem[];
}

export interface Duty {
  id: number;
  driverId: number;
  driver: DriverRef;
  assignedAt: string;
  note: string | null;
  assignedByName: string | null;
  assignedByUser: PersonRef;
  status: DutyStatus;
  cancelledAt: string | null;
  cancelledByUser: PersonRef | null;
  cancelledReason: string | null;
}

export interface Leave {
  id: number;
  driverId: number;
  driver: DriverRef;
  type: LeaveType;
  startDate: string;
  endDate: string;
  note: string | null;
  status: 'ACTIVE' | 'CANCELLED';
  createdByUser: PersonRef;
  createdAt: string;
  cancelledAt: string | null;
  cancelledByUser: PersonRef | null;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AuditItem {
  id: number;
  action: string;
  entity: string;
  entityId: number | null;
  reason: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  createdAt: string;
  user: { id: number; fullName: string; username: string } | null;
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

export interface Report {
  filter: ReportFilter;
  rows: Duty[];
  drivers: DriverStat[];
  totals: { completed: number; cancelled: number; leaveDays: number; sickDays: number };
}

export interface ReportFilter {
  from: string;
  to: string;
  driverId?: number;
  status?: DutyStatus;
}
