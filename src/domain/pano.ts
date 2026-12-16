// Şoför panosu: giriş gerektirmeyen, herkese açık okuma ekranının verisi.
// Herkese açık depoda durduğu için yalnızca şoförlerin ihtiyaç duyduğu bilgiyi taşır:
//   - aktif şoförlerin adı ve sıradaki konumu (telefon, sicil no yok)
//   - izin aralıkları, türü OLMADAN (izin/rapor ayrımı sağlık bilgisi sayılır)
//   - son görevlerin kime ve ne zaman verildiği (not, görevi veren kişi yok)
import { addDays } from "../lib/time";
import type { Duty, Leave, State } from "./model";
import { rotationView, type RotationView } from "./views";

export const PANO_BRANCH = "pano";
export const PANO_PATH = "pano.json";
const RECENT = 10;

export interface Pano {
  surum: 1;
  /** Panonun üretildiği kayıt commit'i: aynı veriyle yeniden yazmamak için. */
  veriSurumu: string;
  guncellendi: string;
  siradakiId: number | null;
  soforler: { id: number; ad: string; sira: number }[];
  /** Bugün ve sonrası için iptal edilmemiş izinler (türü yok). */
  izinler: { soforId: number; baslangic: string; bitis: string }[];
  sonGorevler: { ad: string; zaman: string }[];
  /** Görevde olan (dönüşü beklenen) şoförler. */
  gorevde?: number[];
}

export function buildPano(
  state: State,
  duties: readonly Duty[],
  veriSurumu: string,
  today: string,
  now: Date,
): Pano {
  const active = state.drivers.filter((d) => d.active);
  const ids = new Set(active.map((d) => d.id));
  return {
    surum: 1,
    veriSurumu,
    guncellendi: now.toISOString(),
    siradakiId: state.rotation.currentDriverId,
    soforler: active.map((d) => ({
      id: d.id,
      ad: d.fullName,
      sira: d.orderIndex,
    })),
    izinler: state.leaves
      // Dünü de tut: pano bir gün güncellenmese bile bugünü doğru gösterir.
      .filter(
        (l) =>
          l.status === "ACTIVE" &&
          ids.has(l.driverId) &&
          l.endDate >= addDays(today, -1),
      )
      .map((l) => ({
        soforId: l.driverId,
        baslangic: l.startDate,
        bitis: l.endDate,
      })),
    gorevde: (state.rotation.onDuty ?? [])
      .map((x) => x.driverId)
      .filter((id) => ids.has(id)),
    sonGorevler: duties
      .filter((d) => d.status !== "CANCELLED")
      .sort((a, b) => b.assignedAt.localeCompare(a.assignedAt))
      .slice(0, RECENT)
      .map((d) => ({ ad: d.driverName, zaman: d.assignedAt })),
  };
}

/** Panodaki sırayı, uygulamanın sıra kurallarıyla bugüne göre hesaplar. */
export function panoRotation(pano: Pano, today: string): RotationView {
  const at = pano.guncellendi;
  const state: State = {
    schemaVersion: 1,
    drivers: pano.soforler.map((s) => ({
      id: s.id,
      fullName: s.ad,
      phone: null,
      code: null,
      active: true,
      orderIndex: s.sira,
      createdAt: at,
      updatedAt: at,
    })),
    rotation: {
      currentDriverId: pano.siradakiId,
      onDuty: (pano.gorevde ?? []).map((driverId) => ({
        driverId,
        dutyId: 0,
        since: at,
      })),
    },
    leaves: pano.izinler.map(
      (l, i): Leave => ({
        id: i + 1,
        driverId: l.soforId,
        type: "LEAVE",
        startDate: l.baslangic,
        endDate: l.bitis,
        note: null,
        status: "ACTIVE",
        createdBy: { username: "", fullName: "" },
        createdAt: at,
        cancelledBy: null,
        cancelledAt: null,
      }),
    ),
    nextId: { driver: 0, leave: 0, duty: 0 },
  };
  return rotationView(state, today);
}
