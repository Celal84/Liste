import { describe, expect, it } from 'vitest';
import { coversDate, daysWithin, onLeaveDriverIds, rangesOverlap } from '../../src/domain/leave';
import { addDays, dayStartUtc, formatIstanbul, inclusiveDays, isValidDate, istanbulDate } from '../../src/lib/time';
import { createLeaveSchema } from '../../src/schemas';

const r = (startDate: string, endDate: string) => ({ startDate, endDate });

describe('izin kuralları', () => {
  it('başlangıç ve bitiş günleri dahildir', () => {
    const leave = r('2026-03-10', '2026-03-12');
    expect(coversDate(leave, '2026-03-09')).toBe(false);
    expect(coversDate(leave, '2026-03-10')).toBe(true);
    expect(coversDate(leave, '2026-03-12')).toBe(true);
    expect(coversDate(leave, '2026-03-13')).toBe(false);
  });

  it('çakışmayı algılar (uç günler dahil)', () => {
    const base = r('2026-03-10', '2026-03-12');
    expect(rangesOverlap(base, r('2026-03-12', '2026-03-15'))).toBe(true);
    expect(rangesOverlap(base, r('2026-03-01', '2026-03-10'))).toBe(true);
    expect(rangesOverlap(base, r('2026-03-11', '2026-03-11'))).toBe(true);
    expect(rangesOverlap(base, r('2026-03-13', '2026-03-15'))).toBe(false);
    expect(rangesOverlap(base, r('2026-03-01', '2026-03-09'))).toBe(false);
  });

  it('rapor aralığına düşen izin gününü sayar', () => {
    const leave = r('2026-02-25', '2026-03-05');
    expect(daysWithin(leave, '2026-03-01', '2026-03-31')).toBe(5);
    expect(daysWithin(leave, '2026-01-01', '2026-12-31')).toBe(9);
    expect(daysWithin(leave, '2026-04-01', '2026-04-30')).toBe(0);
  });

  it('yalnızca aktif ve bugünü kapsayan izinler şoförü rotasyondan çıkarır', () => {
    const leaves = [
      { driverId: 1, status: 'ACTIVE', ...r('2026-03-10', '2026-03-12') },
      { driverId: 2, status: 'CANCELLED', ...r('2026-03-10', '2026-03-12') },
      { driverId: 3, status: 'ACTIVE', ...r('2026-03-13', '2026-03-14') },
    ];
    expect([...onLeaveDriverIds(leaves, '2026-03-11')]).toEqual([1]);
    expect([...onLeaveDriverIds(leaves, '2026-03-13')]).toEqual([3]);
  });

  it('bitişi başlangıçtan önce olan izni reddeder', () => {
    const bad = createLeaveSchema.safeParse({ driverId: 1, type: 'LEAVE', startDate: '2026-03-12', endDate: '2026-03-10' });
    expect(bad.success).toBe(false);
  });
});

describe('zaman (Europe/Istanbul)', () => {
  it('UTC gece yarısına yakın anı İstanbul gününe çevirir', () => {
    expect(istanbulDate(new Date('2026-03-10T20:59:59Z'))).toBe('2026-03-10');
    expect(istanbulDate(new Date('2026-03-10T21:00:00Z'))).toBe('2026-03-11');
  });

  it('İstanbul gününün başlangıcı UTC 21:00 (önceki gün) olur', () => {
    expect(dayStartUtc('2026-03-11').toISOString()).toBe('2026-03-10T21:00:00.000Z');
  });

  it('saatleri İstanbul saatiyle biçimlendirir', () => {
    expect(formatIstanbul(new Date('2026-03-10T21:30:00Z'))).toBe('11.03.2026 00:30');
  });

  it('gün hesapları', () => {
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(inclusiveDays('2026-03-10', '2026-03-10')).toBe(1);
    expect(inclusiveDays('2026-03-10', '2026-03-09')).toBe(0);
  });

  it('geçersiz tarihleri reddeder', () => {
    expect(isValidDate('2026-02-30')).toBe(false);
    expect(isValidDate('10.03.2026')).toBe(false);
    expect(isValidDate('2024-02-29')).toBe(true);
  });
});
