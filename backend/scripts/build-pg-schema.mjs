// prisma/schema.prisma (SQLite) dosyasından PostgreSQL şemasını üretir.
// --check ile çalıştırılırsa yalnızca güncel olup olmadığını denetler.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(root, 'prisma/schema.prisma'), 'utf8');
const header =
  '// OTOMATİK ÜRETİLDİ — elle düzenlemeyin. Kaynak: prisma/schema.prisma (npm run pg:schema)\n';
const out =
  header +
  src
    .replace(/^\/\/ Geliştirme[\s\S]*?\n\n/, '')
    .replace('provider = "sqlite"', 'provider = "postgresql"');
const target = join(root, 'prisma/postgres/schema.prisma');

if (process.argv.includes('--check')) {
  if (!existsSync(target) || readFileSync(target, 'utf8') !== out) {
    console.error('prisma/postgres/schema.prisma güncel değil. `npm run pg:schema` çalıştırın.');
    process.exit(1);
  }
  console.log('PostgreSQL şeması güncel.');
} else {
  writeFileSync(target, out);
  console.log('prisma/postgres/schema.prisma yazıldı.');
}
