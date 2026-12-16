// Veri dalındaki ('veri') dosyaların biçimi.
//
//   durum.json              şoförler, sıra işaretçisi, izinler, sayaçlar
//   gorevler/<yıl>.json      o yılın görev kayıtları (İstanbul saatine göre)
//   islemler/<yıl-ay>.json   o ayın işlem kayıtları (audit log)
//
// Her değişiklik tek bir git commit'idir; dosyalar asla silinmez.

export type Role = "ADMIN" | "VIEWER";
export type LeaveType = "LEAVE" | "SICK";
/** ACTIVE: şoför görevde (dönüşü bekleniyor). Eski kayıtlar doğrudan COMPLETED'dır. */
export type DutyStatus = "ACTIVE" | "COMPLETED" | "CANCELLED";
export type DriverStatus = "ELIGIBLE" | "ON_DUTY" | "ON_LEAVE" | "PASSIVE";

/** İşlemi yapan kullanıcının o anki kimliği (kayıtlara kopya olarak yazılır). */
export interface Actor {
  username: string;
  fullName: string;
}

export interface Driver {
  id: number;
  fullName: string;
  phone: string | null;
  code: string | null;
  active: boolean;
  /** Halkadaki kalıcı konum. İzin/pasiflik bu değeri değiştirmez. */
  orderIndex: number;
  createdAt: string;
  updatedAt: string;
}

export interface Leave {
  id: number;
  driverId: number;
  type: LeaveType;
  startDate: string; // YYYY-AA-GG, dahil
  endDate: string; // YYYY-AA-GG, dahil
  note: string | null;
  status: "ACTIVE" | "CANCELLED";
  createdBy: Actor;
  createdAt: string;
  cancelledBy: Actor | null;
  cancelledAt: string | null;
}

export interface State {
  schemaVersion: 1;
  drivers: Driver[];
  rotation: {
    currentDriverId: number | null;
    /** Görevde olan (dönüşü beklenen) şoförler; dönene kadar sırada atlanır. */
    onDuty?: { driverId: number; dutyId: number; since: string }[];
  };
  leaves: Leave[];
  nextId: { driver: number; leave: number; duty: number };
}

export interface Duty {
  id: number;
  driverId: number;
  driverName: string; // kayıt anındaki ad
  assignedAt: string; // ISO UTC
  note: string | null;
  assignedByName: string | null; // görevi veren kişi (serbest metin, isteğe bağlı)
  assignedBy: Actor; // kaydı giren kullanıcı
  status: DutyStatus;
  cancelledAt: string | null;
  cancelledBy: Actor | null;
  cancelledReason: string | null;
  completedAt?: string | null;
  completedBy?: Actor | null;
}

export interface DutyFile {
  duties: Duty[];
}

export interface AuditEntry {
  id: string;
  at: string;
  user: Actor | null;
  action: string;
  entity: string;
  entityId: number | null;
  reason: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}

export interface AuditFile {
  entries: AuditEntry[];
}

export const STATE_PATH = "durum.json";
export const dutyPath = (year: string) => `gorevler/${year}.json`;
export const auditPath = (month: string) => `islemler/${month}.json`;

export function emptyState(): State {
  return {
    schemaVersion: 1,
    drivers: [],
    rotation: { currentDriverId: null },
    leaves: [],
    nextId: { driver: 1, leave: 1, duty: 1 },
  };
}

/** İş kuralı ihlali: kullanıcıya gösterilecek Türkçe mesajla. */
export class DomainError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "DomainError";
  }
}
