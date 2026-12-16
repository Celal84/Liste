import { formatDateTr, formatIstanbul } from '../lib/time';
import type { Report } from '../services/report.service';
import { DUTY_STATUS_LABEL } from './labels';

// Türkçe Excel ayırıcı olarak noktalı virgül bekler; BOM, UTF-8'in doğru açılmasını sağlar.
const SEP = ';';
const BOM = '﻿';

function cell(value: string | number | null | undefined): string {
  let s = value === null || value === undefined ? '' : String(value);
  // Formül enjeksiyonuna karşı: =, +, -, @ ile başlayan metinleri etkisizleştir.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const line = (values: (string | number | null | undefined)[]) => values.map(cell).join(SEP);

export function reportToCsv(report: Report): string {
  const { filter, rows, drivers, totals } = report;
  const out: string[] = [];
  out.push(line(['Şoför Görev Raporu']));
  out.push(line(['Tarih aralığı', `${formatDateTr(filter.from)} - ${formatDateTr(filter.to)}`]));
  out.push('');
  out.push(line(['ÖZET']));
  out.push(line(['Şoför', 'Sicil No', 'Görev Sayısı', 'İptal Edilen', 'İzinli Gün', 'Raporlu Gün', 'Son Görev']));
  for (const d of drivers) {
    out.push(
      line([
        d.fullName,
        d.code,
        d.completed,
        d.cancelled,
        d.leaveDays,
        d.sickDays,
        d.lastDutyAt ? formatIstanbul(d.lastDutyAt) : '',
      ]),
    );
  }
  out.push(line(['TOPLAM', '', totals.completed, totals.cancelled, totals.leaveDays, totals.sickDays, '']));
  out.push('');
  out.push(line(['GÖREV KAYITLARI']));
  out.push(line(['Tarih-Saat', 'Şoför', 'Sicil No', 'Durum', 'Görevi Veren', 'Kaydı Giren', 'Not', 'İptal Nedeni']));
  for (const r of rows) {
    out.push(
      line([
        formatIstanbul(r.assignedAt),
        r.driver.fullName,
        r.driver.code,
        DUTY_STATUS_LABEL[r.status] ?? r.status,
        r.assignedByName,
        r.assignedByUser.fullName,
        r.note,
        r.cancelledReason,
      ]),
    );
  }
  return BOM + out.join('\r\n') + '\r\n';
}
