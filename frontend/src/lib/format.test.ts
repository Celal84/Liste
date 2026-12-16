import { describe, expect, it } from 'vitest';
import { addDays, formatDate, formatDateTime, todayIstanbul } from './format';

describe('biçimlendirme (Europe/Istanbul)', () => {
  it('saatleri cihazdan bağımsız İstanbul saatiyle gösterir', () => {
    expect(formatDateTime('2026-03-10T21:30:00.000Z')).toBe('11.03.2026 00:30');
  });
  it('tarihleri GG.AA.YYYY gösterir', () => {
    expect(formatDate('2026-12-16')).toBe('16.12.2026');
  });
  it('bugünü İstanbul gününe göre hesaplar', () => {
    expect(todayIstanbul(new Date('2026-03-10T21:00:00Z'))).toBe('2026-03-11');
  });
  it('gün ekler', () => {
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
  });
});
