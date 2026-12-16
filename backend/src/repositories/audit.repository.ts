import type { Db } from '../lib/prisma';

export interface AuditEntry {
  userId: number | null;
  action: string;
  entity: string;
  entityId?: number | null;
  reason?: string | null;
  before?: unknown;
  after?: unknown;
}

const json = (v: unknown) => (v === undefined ? null : JSON.stringify(v));

export const record = (db: Db, e: AuditEntry) =>
  db.auditLog.create({
    data: {
      userId: e.userId,
      action: e.action,
      entity: e.entity,
      entityId: e.entityId ?? null,
      reason: e.reason ?? null,
      beforeJson: json(e.before),
      afterJson: json(e.after),
    },
  });

export const count = (db: Db) => db.auditLog.count();
export const list = (db: Db, skip: number, take: number) =>
  db.auditLog.findMany({
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    skip,
    take,
    include: { user: { select: { id: true, fullName: true, username: true } } },
  });
