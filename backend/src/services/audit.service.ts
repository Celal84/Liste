import { prisma } from '../lib/prisma';
import * as auditRepo from '../repositories/audit.repository';

const parse = (v: string | null): unknown => (v === null ? null : JSON.parse(v));

export async function listAudit(page: number, pageSize: number) {
  const [total, rows] = await Promise.all([
    auditRepo.count(prisma),
    auditRepo.list(prisma, (page - 1) * pageSize, pageSize),
  ]);
  return {
    total,
    page,
    pageSize,
    items: rows.map(({ beforeJson, afterJson, ...r }) => ({
      ...r,
      before: parse(beforeJson),
      after: parse(afterJson),
    })),
  };
}
