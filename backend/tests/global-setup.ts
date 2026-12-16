import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import path from 'node:path';

// Test veritabanını hazırlar.
//  - Varsayılan: her çalıştırmada sıfırdan kurulan SQLite dosyası.
//  - TEST_DATABASE_URL (postgresql://...) verilirse PostgreSQL şeması uygulanır.
export default function setup() {
  const root = path.join(__dirname, '..');
  const pgUrl = process.env.TEST_DATABASE_URL;
  const run = (cmd: string, url: string) =>
    execSync(cmd, { cwd: root, stdio: 'pipe', env: { ...process.env, DATABASE_URL: url } });

  if (pgUrl) {
    const schema = '--schema prisma/postgres/schema.prisma';
    run(`npx prisma generate ${schema}`, pgUrl);
    run(`npx prisma migrate deploy ${schema}`, pgUrl);
    // Sonraki SQLite çalıştırmaları için istemciyi geri üret.
    return () => void run('npx prisma generate', 'file:./test.db');
  }
  for (const f of ['test.db', 'test.db-journal']) rmSync(path.join(root, 'prisma', f), { force: true });
  run('npx prisma generate', 'file:./test.db');
  run('npx prisma migrate deploy', 'file:./test.db');
  return undefined;
}
