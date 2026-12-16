import bcrypt from 'bcryptjs';
import { prisma } from '../lib/prisma';
import { badRequest, unauthorized } from '../lib/errors';
import { signToken } from '../middleware/auth';
import * as userRepo from '../repositories/user.repository';
import * as auditRepo from '../repositories/audit.repository';

export const hashPassword = (plain: string) => bcrypt.hash(plain, 10);

export async function login(username: string, password: string) {
  const user = await userRepo.findByUsername(prisma, username);
  // Kullanıcı yoksa da aynı mesaj: kullanıcı adı tahmini engellenir.
  const ok = user ? await bcrypt.compare(password, user.passwordHash) : false;
  if (!user || !ok) throw unauthorized('Kullanıcı adı veya şifre hatalı.');
  if (!user.active) throw unauthorized('Hesabınız pasif durumda. Yöneticinize başvurun.');
  return {
    token: signToken(user.id),
    user: { id: user.id, username: user.username, fullName: user.fullName, role: user.role },
  };
}

export async function changePassword(userId: number, currentPassword: string, newPassword: string) {
  const user = await userRepo.findById(prisma, userId);
  if (!user || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw badRequest('Mevcut şifre hatalı.', 'WRONG_PASSWORD');
  }
  const passwordHash = await hashPassword(newPassword);
  await prisma.$transaction(async (tx) => {
    await userRepo.update(tx, userId, { passwordHash });
    await auditRepo.record(tx, { userId, action: 'USER_PASSWORD_CHANGE', entity: 'User', entityId: userId });
  });
}
