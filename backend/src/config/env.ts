import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL zorunludur'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET en az 16 karakter olmalıdır'),
  JWT_EXPIRES_IN: z.string().default('12h'),
  // Virgülle ayrılmış izinli origin listesi; "*" hepsine izin verir.
  CORS_ORIGIN: z.string().default('*'),
  MAX_ADMINS: z.coerce.number().int().positive().default(3),
  MAX_VIEWERS: z.coerce.number().int().nonnegative().default(7),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
  throw new Error(`Ortam değişkenleri hatalı: ${msg}`);
}

export const env = parsed.data;
