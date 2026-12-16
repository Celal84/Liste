import path from 'node:path';
import PDFDocument from 'pdfkit';
import { formatDateTr, formatIstanbul } from '../lib/time';
import type { Report } from '../services/report.service';
import { DUTY_STATUS_LABEL } from './labels';

// Türkçe karakterler (ş, ğ, ı, İ, ö, ü, ç) için gömülü DejaVu Sans kullanılır.
const FONT_DIR = path.join(__dirname, '..', '..', 'assets', 'fonts');
const REGULAR = path.join(FONT_DIR, 'DejaVuSans.ttf');
const BOLD = path.join(FONT_DIR, 'DejaVuSans-Bold.ttf');

const MARGIN = 36;
const PAD = 4;

interface Column {
  title: string;
  width: number; // toplam genişliğe oran
  align?: 'left' | 'right';
}

function drawTable(doc: PDFKit.PDFDocument, columns: Column[], rows: string[][], boldLast = false) {
  const tableWidth = doc.page.width - MARGIN * 2;
  const total = columns.reduce((n, c) => n + c.width, 0);
  const widths = columns.map((c) => (c.width / total) * tableWidth);
  const bottom = () => doc.page.height - MARGIN - 16;

  const rowHeight = (cells: string[]) =>
    Math.max(...cells.map((t, i) => doc.heightOfString(t || ' ', { width: (widths[i] ?? 0) - PAD * 2 }))) + PAD * 2;

  const drawRow = (cells: string[], opts: { header?: boolean; bold?: boolean; shade?: boolean }) => {
    doc.font(opts.header || opts.bold ? 'bold' : 'regular').fontSize(8);
    const h = rowHeight(cells);
    if (doc.y + h > bottom()) {
      doc.addPage();
      if (!opts.header) drawRow(columns.map((c) => c.title), { header: true });
      doc.font(opts.bold ? 'bold' : 'regular').fontSize(8);
    }
    const y = doc.y;
    if (opts.header) doc.rect(MARGIN, y, tableWidth, h).fill('#1e3a5f');
    else if (opts.shade) doc.rect(MARGIN, y, tableWidth, h).fill('#f1f5f9');
    doc.fillColor(opts.header ? '#ffffff' : '#0f172a');
    let x = MARGIN;
    cells.forEach((text, i) => {
      const w = widths[i] ?? 0;
      doc.text(text, x + PAD, y + PAD, { width: w - PAD * 2, align: columns[i]?.align ?? 'left' });
      x += w;
    });
    doc.moveTo(MARGIN, y + h).lineTo(MARGIN + tableWidth, y + h).lineWidth(0.5).strokeColor('#cbd5e1').stroke();
    doc.x = MARGIN;
    doc.y = y + h;
  };

  drawRow(columns.map((c) => c.title), { header: true });
  rows.forEach((r, i) => drawRow(r, { shade: i % 2 === 1, bold: boldLast && i === rows.length - 1 }));
}

export function reportToPdf(report: Report, generatedAt: Date = new Date()): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: MARGIN, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.registerFont('regular', REGULAR);
    doc.registerFont('bold', BOLD);

    const { filter, rows, drivers, totals } = report;
    const filterDriver = filter.driverId ? drivers.find((d) => d.driverId === filter.driverId)?.fullName : null;

    doc.font('bold').fontSize(16).fillColor('#1e3a5f').text('Şoför Görev Raporu');
    doc.moveDown(0.3);
    doc.font('regular').fontSize(9).fillColor('#475569');
    doc.text(`Tarih aralığı: ${formatDateTr(filter.from)} – ${formatDateTr(filter.to)}`);
    doc.text(`Şoför: ${filterDriver ?? 'Tümü'}    Durum: ${filter.status ? DUTY_STATUS_LABEL[filter.status] : 'Tümü'}`);
    doc.text(`Oluşturulma: ${formatIstanbul(generatedAt)} (Europe/Istanbul)`);
    doc.moveDown(0.8);

    doc.font('bold').fontSize(11).fillColor('#0f172a').text('Özet');
    doc.moveDown(0.3);
    drawTable(
      doc,
      [
        { title: 'Şoför', width: 5 },
        { title: 'Sicil No', width: 2 },
        { title: 'Görev Sayısı', width: 2, align: 'right' },
        { title: 'İptal Edilen', width: 2, align: 'right' },
        { title: 'İzinli Gün', width: 2, align: 'right' },
        { title: 'Raporlu Gün', width: 2, align: 'right' },
        { title: 'Son Görev', width: 3 },
      ],
      [
        ...drivers.map((d) => [
          d.fullName,
          d.code ?? '',
          String(d.completed),
          String(d.cancelled),
          String(d.leaveDays),
          String(d.sickDays),
          d.lastDutyAt ? formatIstanbul(d.lastDutyAt) : '—',
        ]),
        ['TOPLAM', '', String(totals.completed), String(totals.cancelled), String(totals.leaveDays), String(totals.sickDays), ''],
      ],
      true,
    );
    doc.moveDown(1);

    doc.font('bold').fontSize(11).fillColor('#0f172a').text(`Görev Kayıtları (${rows.length})`);
    doc.moveDown(0.3);
    if (rows.length === 0) {
      doc.font('regular').fontSize(9).fillColor('#475569').text('Seçilen ölçütlere uyan görev kaydı yok.');
    } else {
      drawTable(
        doc,
        [
          { title: 'Tarih-Saat', width: 3 },
          { title: 'Şoför', width: 4 },
          { title: 'Sicil No', width: 2 },
          { title: 'Durum', width: 2 },
          { title: 'Görevi Veren', width: 3 },
          { title: 'Not', width: 5 },
          { title: 'İptal Nedeni', width: 4 },
        ],
        rows.map((r) => [
          formatIstanbul(r.assignedAt),
          r.driver.fullName,
          r.driver.code ?? '',
          DUTY_STATUS_LABEL[r.status] ?? r.status,
          r.assignedByName ?? r.assignedByUser.fullName,
          r.note ?? '',
          r.cancelledReason ?? '',
        ]),
      );
    }

    // Sayfa numaraları
    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(range.start + i);
      // Alt kenar boşluğuna yazarken pdfkit yeni sayfa açmasın.
      doc.page.margins.bottom = 0;
      doc.font('regular').fontSize(8).fillColor('#64748b');
      doc.text(`Sayfa ${i + 1} / ${range.count}`, MARGIN, doc.page.height - MARGIN - 8, {
        width: doc.page.width - MARGIN * 2,
        align: 'right',
        lineBreak: false,
      });
    }
    doc.end();
  });
}
