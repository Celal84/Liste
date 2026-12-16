// İlk kurulum: yönetici hesabı ve (istenirse) örnek şoförler.
// Tekrar çalıştırmak güvenlidir; var olan kayıtlara dokunmaz.
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const username = process.env.ADMIN_USERNAME ?? 'admin';
  const password = process.env.ADMIN_PASSWORD;
  const fullName = process.env.ADMIN_FULL_NAME ?? 'Yönetici';

  await prisma.rotationState.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });

  if ((await prisma.user.count()) === 0) {
    if (!password || password.length < 8) {
      throw new Error('İlk yönetici için ADMIN_PASSWORD (en az 8 karakter) ortam değişkenini tanımlayın.');
    }
    await prisma.user.create({
      data: { username, fullName, role: 'ADMIN', passwordHash: await bcrypt.hash(password, 10) },
    });
    console.log(`Yönetici oluşturuldu: ${username}`);
  } else {
    console.log('Kullanıcı zaten var; yönetici oluşturulmadı.');
  }

  const names = (process.env.SEED_DRIVERS ?? '')
    .split(',')
    .map((n) => n.trim())
    .filter(Boolean);
  if (names.length > 0 && (await prisma.driver.count()) === 0) {
    for (const [i, name] of names.entries()) {
      await prisma.driver.create({ data: { fullName: name, orderIndex: i + 1 } });
    }
    const first = await prisma.driver.findFirst({ orderBy: { orderIndex: 'asc' } });
    await prisma.rotationState.update({ where: { id: 1 }, data: { currentDriverId: first?.id ?? null } });
    console.log(`${names.length} şoför eklendi.`);
  }
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
