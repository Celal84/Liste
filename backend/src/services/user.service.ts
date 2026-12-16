import { env } from '../config/env';
import { prisma, type Db } from '../lib/prisma';
import { badRequest, conflict, notFound } from '../lib/errors';
import * as userRepo from '../repositories/user.repository';
import * as auditRepo from '../repositories/audit.repository';
import { hashPassword } from './auth.service';
import type { Role } from '../schemas';
import type { AuthUser } from '../types';

export const listUsers = () => userRepo.list(prisma);

export const limits = () => ({ maxAdmins: env.MAX_ADMINS, maxViewers: env.MAX_VIEWERS });

async function assertRoleCapacity(db: Db, role: Role, excludeId?: number) {
  const max = role === 'ADMIN' ? env.MAX_ADMINS : env.MAX_VIEWERS;
  const current = await userRepo.countActiveByRole(db, role, excludeId);
  if (current >= max) {
    const label = role === 'ADMIN' ? 'yönetici' : 'izleyici';
    throw conflict(`En fazla ${max} aktif ${label} hesabı olabilir.`, 'USER_LIMIT');
  }
}

export async function createUser(
  input: { username: string; fullName: string; password: string; role: Role },
  actor: AuthUser,
) {
  const passwordHash = await hashPassword(input.password);
  return prisma.$transaction(async (tx) => {
    if (await userRepo.findByUsername(tx, input.username)) {
      throw conflict('Bu kullanıcı adı zaten kullanılıyor.', 'USERNAME_TAKEN');
    }
    await assertRoleCapacity(tx, input.role);
    const user = await userRepo.create(tx, {
      username: input.username,
      fullName: input.fullName,
      role: input.role,
      passwordHash,
    });
    await auditRepo.record(tx, {
      userId: actor.id,
      action: 'USER_CREATE',
      entity: 'User',
      entityId: user.id,
      after: user,
    });
    return user;
  });
}

export async function updateUser(
  id: number,
  input: { fullName?: string; password?: string; role?: Role; active?: boolean },
  actor: AuthUser,
) {
  const passwordHash = input.password ? await hashPassword(input.password) : undefined;
  return prisma.$transaction(async (tx) => {
    const before = await userRepo.findById(tx, id);
    if (!before) throw notFound('Kullanıcı bulunamadı.');

    const nextRole = (input.role ?? before.role) as Role;
    const nextActive = input.active ?? before.active;

    if (id === actor.id && (nextRole !== 'ADMIN' || !nextActive)) {
      throw badRequest('Kendi yönetici yetkinizi kaldıramaz veya hesabınızı pasifleştiremezsiniz.');
    }
    // Hesap aktif bir role giriyorsa (rol değişimi ya da yeniden aktifleştirme) sınırı denetle.
    const entersRole = nextActive && (!before.active || nextRole !== before.role);
    if (entersRole) await assertRoleCapacity(tx, nextRole, id);

    const after = await userRepo.update(tx, id, {
      fullName: input.fullName,
      role: input.role,
      active: input.active,
      passwordHash,
    });
    await auditRepo.record(tx, {
      userId: actor.id,
      action: passwordHash && Object.keys(input).length === 1 ? 'USER_PASSWORD_RESET' : 'USER_UPDATE',
      entity: 'User',
      entityId: id,
      before: { fullName: before.fullName, role: before.role, active: before.active },
      after: { fullName: after.fullName, role: after.role, active: after.active, passwordReset: !!passwordHash },
    });
    return after;
  });
}
