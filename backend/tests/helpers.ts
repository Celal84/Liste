import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';

export const app = createApp();
export const PASSWORD = 'Sifre1234';

/** Tüm tabloları boşaltır; bir yönetici ve bir izleyici oluşturup token'larını döndürür. */
export async function resetDb() {
  await prisma.auditLog.deleteMany();
  await prisma.duty.deleteMany();
  await prisma.leave.deleteMany();
  await prisma.rotationState.deleteMany();
  await prisma.driver.deleteMany();
  await prisma.user.deleteMany();
  await prisma.rotationState.create({ data: { id: 1 } });

  const passwordHash = await bcrypt.hash(PASSWORD, 4);
  await prisma.user.createMany({
    data: [
      { username: 'yonetici', fullName: 'Yönetici Bir', role: 'ADMIN', passwordHash },
      { username: 'izleyici', fullName: 'İzleyici Bir', role: 'VIEWER', passwordHash },
    ],
  });
  return { admin: await tokenFor('yonetici'), viewer: await tokenFor('izleyici') };
}

export async function tokenFor(username: string, password = PASSWORD): Promise<string> {
  const res = await request(app).post('/api/auth/login').send({ username, password });
  if (res.status !== 200) throw new Error(`Giriş başarısız: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.token as string;
}

export const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

export async function addDrivers(token: string, names: string[]) {
  const ids: number[] = [];
  for (const fullName of names) {
    const res = await request(app).post('/api/drivers').set(auth(token)).send({ fullName });
    ids.push(res.body.id as number);
  }
  return ids;
}

export async function currentDriverName(token: string): Promise<string | null> {
  const res = await request(app).get('/api/rotation').set(auth(token));
  return res.body.current?.driver.fullName ?? null;
}

/** Sıradaki şoföre görev verir; görevi alan şoförün adını döndürür. */
export async function assign(token: string, note?: string) {
  const state = await request(app).get('/api/rotation').set(auth(token));
  const res = await request(app)
    .post('/api/rotation/assign')
    .set(auth(token))
    .send({ expectedDriverId: state.body.current.driver.id, note });
  return res;
}
