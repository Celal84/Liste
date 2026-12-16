import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Driver, Duty } from "../domain/model";
import { buildReport } from "../domain/views";
import { reportToCsv } from "./csv";
import { reportToPdf } from "./pdf";

const font = (name: string) =>
  readFileSync(new URL(`../../public/fonts/${name}`, import.meta.url)).toString(
    "base64",
  );
const actor = { username: "yonetici", fullName: "Yönetici Bir" };
const driver: Driver = {
  id: 1,
  fullName: "Şükrü Çağığöz",
  phone: null,
  code: "S-01",
  active: true,
  orderIndex: 1,
  createdAt: "",
  updatedAt: "",
};
const duty = (id: number, extra: Partial<Duty> = {}): Duty => ({
  id,
  driverId: 1,
  driverName: "Şükrü Çağığöz",
  assignedAt: "2026-12-16T09:00:00.000Z",
  note: null,
  assignedByName: null,
  assignedBy: actor,
  status: "COMPLETED",
  cancelledAt: null,
  cancelledBy: null,
  cancelledReason: null,
  ...extra,
});

describe("rapor çıktıları", () => {
  const report = buildReport(
    [driver],
    [
      duty(1, { assignedByName: 'Öğle; "acil" iş' }),
      duty(2, { status: "CANCELLED", cancelledReason: "=yanlış" }),
    ],
    [],
    { from: "2026-12-16", to: "2026-12-16" },
  );

  it("CSV: Excel uyumlu, Türkçe karakterler korunur, formül enjeksiyonu engellenir", () => {
    const csv = reportToCsv(report);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain("Şükrü Çağığöz;1;1;0;0;16.12.2026 12:00");
    expect(csv).toContain('"Öğle; ""acil"" iş"');
    expect(csv).toContain("'=yanlış");
  });

  it("PDF: geçerli dosya, font gömülü, çok sayfada sayfa numarası", () => {
    const many = buildReport(
      [driver],
      Array.from({ length: 120 }, (_, i) => duty(i + 1)),
      [],
      { from: "2026-12-16", to: "2026-12-16" },
    );
    const pdf = Buffer.from(
      reportToPdf(many, {
        regular: font("DejaVuSans.ttf"),
        bold: font("DejaVuSans-Bold.ttf"),
      }),
    );
    const text = pdf.toString("latin1");
    expect(text.startsWith("%PDF-")).toBe(true);
    expect(text).toContain("DejaVu");
    expect(text).toContain("/FontFile2"); // TTF gömülü
    expect((text.match(/\/Type \/Page\b/g) ?? []).length).toBeGreaterThan(1);
  });
});
