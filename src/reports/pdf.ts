// PDF raporu tarayıcıda üretilir. Türkçe karakterler (ş, ğ, ı, İ, ö, ü, ç) için
// DejaVu Sans fontu PDF'e gömülür.
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { DUTY_STATUS_LABEL } from "../domain/labels";
import { assignedByLabel, type Report } from "../domain/views";
import { formatDate, formatDateTime } from "../lib/time";

export interface PdfFonts {
  regular: string; // base64 TTF
  bold: string;
}

const NAVY: [number, number, number] = [30, 58, 95];

export function reportToPdf(
  report: Report,
  fonts: PdfFonts,
  ctx: { generatedAt?: Date } = {},
): ArrayBuffer {
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  doc.addFileToVFS("DejaVuSans.ttf", fonts.regular);
  doc.addFont("DejaVuSans.ttf", "DejaVu", "normal");
  doc.addFileToVFS("DejaVuSans-Bold.ttf", fonts.bold);
  doc.addFont("DejaVuSans-Bold.ttf", "DejaVu", "bold");

  const { filter, rows, drivers, totals } = report;
  const margin = 36;
  const driverName = filter.driverId
    ? drivers.find((d) => d.driverId === filter.driverId)?.fullName
    : null;

  doc
    .setFont("DejaVu", "bold")
    .setFontSize(16)
    .setTextColor(...NAVY)
    .text("Şoför Görev Raporu", margin, 48);
  doc.setFont("DejaVu", "normal").setFontSize(9).setTextColor(71, 85, 105);
  doc.text(
    `Tarih aralığı: ${formatDate(filter.from)} – ${formatDate(filter.to)}`,
    margin,
    66,
  );
  doc.text(
    `Şoför: ${driverName ?? "Tümü"}    Durum: ${filter.status ? DUTY_STATUS_LABEL[filter.status] : "Tümü"}`,
    margin,
    78,
  );
  doc.text(
    `Oluşturulma: ${formatDateTime(ctx.generatedAt ?? new Date())} (Europe/Istanbul)`,
    margin,
    90,
  );

  const table = {
    theme: "grid" as const,
    margin: { left: margin, right: margin, bottom: 40 },
    styles: {
      font: "DejaVu",
      fontSize: 8,
      cellPadding: 4,
      lineColor: [203, 213, 225] as [number, number, number],
      lineWidth: 0.5,
      textColor: [15, 23, 42] as [number, number, number],
    },
    headStyles: {
      font: "DejaVu",
      fontStyle: "bold" as const,
      fillColor: NAVY,
      textColor: 255,
    },
    alternateRowStyles: {
      fillColor: [241, 245, 249] as [number, number, number],
    },
  };

  doc
    .setFont("DejaVu", "bold")
    .setFontSize(11)
    .setTextColor(15, 23, 42)
    .text("Özet", margin, 114);
  autoTable(doc, {
    ...table,
    startY: 120,
    head: [
      [
        "Şoför",
        "Görev Sayısı",
        "İptal Edilen",
        "İzinli Gün",
        "Raporlu Gün",
        "Son Görev",
      ],
    ],
    body: [
      ...drivers.map((d) => [
        d.fullName,
        d.completed,
        d.cancelled,
        d.leaveDays,
        d.sickDays,
        d.lastDutyAt ? formatDateTime(d.lastDutyAt) : "—",
      ]),
      [
        "TOPLAM",
        totals.completed,
        totals.cancelled,
        totals.leaveDays,
        totals.sickDays,
        "",
      ],
    ],
    columnStyles: {
      1: { halign: "right" },
      2: { halign: "right" },
      3: { halign: "right" },
      4: { halign: "right" },
    },
    didParseCell: (data) => {
      if (data.section === "body" && data.row.index === drivers.length)
        data.cell.styles.fontStyle = "bold";
    },
  });

  let y =
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
      ?.finalY ?? 120) + 24;
  doc
    .setFont("DejaVu", "bold")
    .setFontSize(11)
    .text(`Görev Kayıtları (${rows.length})`, margin, y);
  if (rows.length === 0) {
    doc
      .setFont("DejaVu", "normal")
      .setFontSize(9)
      .setTextColor(71, 85, 105)
      .text("Seçilen ölçütlere uyan görev kaydı yok.", margin, y + 16);
  } else {
    autoTable(doc, {
      ...table,
      startY: y + 6,
      head: [["Tarih-Saat", "Şoför", "Durum", "Görevi Veren", "İptal Nedeni"]],
      body: rows.map((r) => [
        formatDateTime(r.assignedAt),
        r.driverName,
        DUTY_STATUS_LABEL[r.status],
        assignedByLabel(r),
        r.cancelledReason ?? "",
      ]),
      columnStyles: { 4: { cellWidth: 170 } },
    });
  }

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont("DejaVu", "normal").setFontSize(8).setTextColor(100, 116, 139);
    const w = doc.internal.pageSize.getWidth();
    const h = doc.internal.pageSize.getHeight();
    doc.text(`Sayfa ${i} / ${pages}`, w - margin, h - 20, { align: "right" });
  }
  y = 0;
  return doc.output("arraybuffer");
}
