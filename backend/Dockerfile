# Derleme bağlamı depo köküdür (npm workspaces kilit dosyası kökte durur):
#   docker build -f backend/Dockerfile .
FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci -w backend
COPY backend backend
WORKDIR /app/backend
# Prodüksiyon PostgreSQL şemasını kullanır.
RUN npx prisma generate --schema prisma/postgres/schema.prisma && npm run build
ENV NODE_ENV=production PORT=4000
EXPOSE 4000
USER node
# Açılışta: migration'ları uygula, ilk yöneticiyi oluştur (yalnızca hiç kullanıcı yoksa), API'yi başlat.
CMD ["sh", "-c", "npx prisma migrate deploy --schema prisma/postgres/schema.prisma && npx tsx prisma/seed.ts && node dist/server.js"]
