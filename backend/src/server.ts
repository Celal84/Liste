import { createApp } from './app';
import { env } from './config/env';
import { pingClients } from './lib/events';
import { prisma } from './lib/prisma';
import * as rotationRepo from './repositories/rotation.repository';

async function main() {
  await rotationRepo.ensure(prisma);
  const server = createApp().listen(env.PORT, () => {
    console.log(`API hazır: http://localhost:${env.PORT}/api  (${env.NODE_ENV})`);
  });
  // Vekil sunucuların boşta kalan SSE bağlantılarını kapatmaması için.
  const ping = setInterval(pingClients, 25_000);

  const shutdown = () => {
    clearInterval(ping);
    server.close(() => void prisma.$disconnect().then(() => process.exit(0)));
    server.closeAllConnections();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
