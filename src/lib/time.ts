// Zaman kuralları:
//  - Anlık zamanlar (görev saati vb.) ISO-8601 UTC olarak saklanır, Europe/Istanbul ile gösterilir.
//  - Takvim günleri (izin başlangıç/bitiş, rapor aralığı) Europe/Istanbul gününe göre
//    'YYYY-AA-GG' metni olarak tutulur.
//  - Türkiye 2016'dan beri kalıcı olarak UTC+03:00'tedir.
export const TIME_ZONE = "Europe/Istanbul";
const OFFSET = "+03:00";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const dateFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const dateTimeFmt = new Intl.DateTimeFormat("tr-TR", {
  timeZone: TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** Verilen anın İstanbul takvim günü (YYYY-AA-GG). */
export function istanbulDate(at: Date = new Date()): string {
  return dateFmt.format(at);
}

/** Geçerli bir takvim günü mü? (2026-02-30 gibi değerleri reddeder) */
export function isValidDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** İstanbul gününün başladığı an (UTC). */
export function dayStartUtc(date: string): Date {
  return new Date(`${date}T00:00:00${OFFSET}`);
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** İki gün dahil gün sayısı; bitiş başlangıçtan önceyse 0. */
export function inclusiveDays(start: string, end: string): number {
  const ms = Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`);
  return ms < 0 ? 0 : Math.round(ms / 86_400_000) + 1;
}

/** GG.AA.YYYY SS:dd (İstanbul saati). */
export function formatDateTime(at: string | Date): string {
  return dateTimeFmt
    .format(typeof at === "string" ? new Date(at) : at)
    .replace(",", "");
}

/** YYYY-AA-GG -> GG.AA.YYYY */
export function formatDate(date: string): string {
  const [y, m, d] = date.split("-");
  return `${d}.${m}.${y}`;
}

/** Bir anın İstanbul'a göre yılı ve ayı: görev/işlem dosyalarının bölümlenmesi için. */
export function istanbulYear(at: Date | string): string {
  return istanbulDate(typeof at === "string" ? new Date(at) : at).slice(0, 4);
}
export function istanbulMonth(at: Date | string): string {
  return istanbulDate(typeof at === "string" ? new Date(at) : at).slice(0, 7);
}
