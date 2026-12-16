// Tüm tarih/saatler Europe/Istanbul saat dilimiyle gösterilir (cihazın saat diliminden bağımsız).
const TZ = 'Europe/Istanbul';

const dateTimeFmt = new Intl.DateTimeFormat('tr-TR', {
  timeZone: TZ,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
const isoDateFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });

/** ISO an -> "16.12.2026 14:05" */
export function formatDateTime(iso: string | Date): string {
  return dateTimeFmt.format(typeof iso === 'string' ? new Date(iso) : iso).replace(',', '');
}

/** "2026-12-16" -> "16.12.2026" */
export function formatDate(date: string): string {
  const [y, m, d] = date.split('-');
  return `${d}.${m}.${y}`;
}

/** İstanbul'a göre bugünün tarihi (YYYY-AA-GG). */
export function todayIstanbul(at: Date = new Date()): string {
  return isoDateFmt.format(at);
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const LEAVE_LABEL = { LEAVE: 'İzinli', SICK: 'Raporlu' } as const;
export const DUTY_STATUS_LABEL = { COMPLETED: 'Tamamlandı', CANCELLED: 'İptal' } as const;
export const ROLE_LABEL = { ADMIN: 'Yönetici', VIEWER: 'İzleyici' } as const;

export const AUDIT_LABEL: Record<string, string> = {
  DUTY_ASSIGN: 'Görev verildi',
  DUTY_CANCEL: 'Görev iptal edildi',
  ROTATION_MANUAL_SET: 'Sıra elle değiştirildi',
  ROTATION_REORDER: 'Sıralama yeniden düzenlendi',
  LEAVE_CREATE: 'İzin/rapor girildi',
  LEAVE_CANCEL: 'İzin/rapor iptal edildi',
  DRIVER_CREATE: 'Şoför eklendi',
  DRIVER_UPDATE: 'Şoför güncellendi',
  DRIVER_ACTIVATE: 'Şoför aktifleştirildi',
  DRIVER_DEACTIVATE: 'Şoför pasifleştirildi',
  USER_CREATE: 'Kullanıcı eklendi',
  USER_UPDATE: 'Kullanıcı güncellendi',
  USER_PASSWORD_RESET: 'Kullanıcı şifresi sıfırlandı',
  USER_PASSWORD_CHANGE: 'Şifre değiştirildi',
};
