import { z } from 'zod';
import { isValidDate } from '../lib/time';

const trimmed = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) =>
  trimmed(max)
    .nullish()
    .transform((v) => (v ? v : null));
const dateStr = z.string().refine(isValidDate, 'Tarih YYYY-AA-GG biçiminde ve geçerli olmalıdır');
const id = z.coerce.number().int().positive();
const reason = trimmed(500).min(3, 'Neden en az 3 karakter olmalıdır');

export const ROLES = ['ADMIN', 'VIEWER'] as const;
export type Role = (typeof ROLES)[number];
export const LEAVE_TYPES = ['LEAVE', 'SICK'] as const;
export const DUTY_STATUSES = ['COMPLETED', 'CANCELLED'] as const;

export const idParam = z.object({ id });

export const loginSchema = z.object({
  username: trimmed(50).min(1, 'Kullanıcı adı zorunludur'),
  password: z.string().min(1, 'Şifre zorunludur'),
});

const password = z.string().min(8, 'Şifre en az 8 karakter olmalıdır').max(100);

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: password,
});

export const createUserSchema = z.object({
  username: trimmed(50)
    .min(3, 'Kullanıcı adı en az 3 karakter olmalıdır')
    .regex(/^[a-zA-Z0-9._-]+$/, 'Kullanıcı adında yalnızca harf, rakam, nokta, tire kullanılabilir'),
  fullName: trimmed(100).min(2, 'Ad soyad zorunludur'),
  password,
  role: z.enum(ROLES),
});

export const updateUserSchema = z.object({
  fullName: trimmed(100).min(2).optional(),
  password: password.optional(),
  role: z.enum(ROLES).optional(),
  active: z.boolean().optional(),
});

export const createDriverSchema = z.object({
  fullName: trimmed(100).min(2, 'Ad soyad zorunludur'),
  phone: optionalText(30),
  code: optionalText(30),
});

export const updateDriverSchema = z.object({
  fullName: trimmed(100).min(2).optional(),
  phone: optionalText(30).optional(),
  code: optionalText(30).optional(),
  active: z.boolean().optional(),
});

export const reorderSchema = z.object({
  driverIds: z.array(id).min(1),
  reason,
});

export const assignSchema = z.object({
  // Ekranda görünen "sıradaki" şoför. Sunucudaki ile aynı değilse işlem reddedilir.
  expectedDriverId: id,
  note: optionalText(500),
  assignedByName: optionalText(100),
});

export const setCurrentSchema = z.object({ driverId: id, reason });

export const cancelDutySchema = z.object({ reason });

export const createLeaveSchema = z
  .object({
    driverId: id,
    type: z.enum(LEAVE_TYPES),
    startDate: dateStr,
    endDate: dateStr,
    note: optionalText(500),
  })
  .refine((v) => v.startDate <= v.endDate, {
    message: 'Bitiş tarihi başlangıçtan önce olamaz',
    path: ['endDate'],
  });

export const leaveQuerySchema = z.object({
  driverId: id.optional(),
  status: z.enum(['ACTIVE', 'CANCELLED']).optional(),
});

export const dutyQuerySchema = z
  .object({
    from: dateStr.optional(),
    to: dateStr.optional(),
    driverId: id.optional(),
    status: z.enum(DUTY_STATUSES).optional(),
    page: z.coerce.number().int().positive().default(1),
    pageSize: z.coerce.number().int().positive().max(200).default(50),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, {
    message: 'Bitiş tarihi başlangıçtan önce olamaz',
    path: ['to'],
  });

export const reportQuerySchema = z
  .object({
    from: dateStr,
    to: dateStr,
    driverId: id.optional(),
    status: z.enum(DUTY_STATUSES).optional(),
  })
  .refine((v) => v.from <= v.to, { message: 'Bitiş tarihi başlangıçtan önce olamaz', path: ['to'] });

export const auditQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(200).default(50),
});

export type ReportQuery = z.infer<typeof reportQuerySchema>;
export type DutyQuery = z.infer<typeof dutyQuerySchema>;
