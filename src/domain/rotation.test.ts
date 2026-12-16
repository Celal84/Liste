import { describe, expect, it } from "vitest";
import {
  assignNext,
  driverStatus,
  findCurrent,
  pointerAfter,
  ringFrom,
  sortRing,
} from "./rotation";

const A = { id: 1, orderIndex: 1, active: true, name: "A" };
const B = { id: 2, orderIndex: 2, active: true, name: "B" };
const C = { id: 3, orderIndex: 3, active: true, name: "C" };
const ring = [A, B, C];
const none = new Set<number>();

/** n kez görev verip görevi alanların adlarını döndürür. */
function run(
  drivers: typeof ring,
  pointer: number | null,
  n: number,
  leaveByStep: (i: number) => Set<number> = () => none,
) {
  const names: string[] = [];
  for (let i = 0; i < n; i++) {
    const r = assignNext(drivers, pointer, leaveByStep(i));
    if (!r) break;
    names.push(r.assigned.name);
    pointer = r.nextPointerId;
  }
  return { names, pointer };
}

describe("rotasyon", () => {
  it("halka şeklinde döner: 1 → 2 → 3 → 1", () => {
    expect(run(ring, 1, 7).names).toEqual(["A", "B", "C", "A", "B", "C", "A"]);
  });

  it("orderIndex sırasına göre dizer, veri sırasından bağımsızdır", () => {
    expect(sortRing([C, A, B]).map((d) => d.name)).toEqual(["A", "B", "C"]);
    expect(run([C, A, B], 1, 3).names).toEqual(["A", "B", "C"]);
  });

  it("izinli şoförü atlar", () => {
    expect(findCurrent(ring, 2, new Set([2]))?.name).toBe("C");
    expect(run(ring, 1, 4, () => new Set([2])).names).toEqual([
      "A",
      "C",
      "A",
      "C",
    ]);
  });

  it("izin bitince şoför orijinal konumuna döner", () => {
    // İlk 4 görevde B izinli, sonra dönüyor: A C A C | B C A B ... değil, halkadaki yerinden devam eder.
    const { names } = run(ring, 1, 8, (i) => (i < 4 ? new Set([2]) : none));
    expect(names).toEqual(["A", "C", "A", "C", "A", "B", "C", "A"]);
  });

  it("sırası gelmişken izne çıkan şoför, kimse görev almadan dönerse sırasını korur", () => {
    expect(findCurrent(ring, 2, new Set([2]))?.name).toBe("C");
    expect(findCurrent(ring, 2, none)?.name).toBe("B");
  });

  it("pasif şoförü atlar", () => {
    const drivers = [A, { ...B, active: false }, C];
    expect(driverStatus(drivers[1]!, none)).toBe("PASSIVE");
    expect(run(drivers, 1, 4).names).toEqual(["A", "C", "A", "C"]);
  });

  it('aynı anda yalnızca bir "sıradaki" vardır', () => {
    for (const pointer of [1, 2, 3, null, 99]) {
      for (const leave of [none, new Set([1]), new Set([1, 2])]) {
        const current = findCurrent(ring, pointer, leave);
        const eligible = ring.filter(
          (d) => driverStatus(d, leave) === "ELIGIBLE",
        );
        expect(eligible.filter((d) => d.id === current?.id)).toHaveLength(1);
      }
    }
  });

  it("uygun şoför yoksa null döner", () => {
    expect(findCurrent(ring, 1, new Set([1, 2, 3]))).toBeNull();
    expect(assignNext(ring, 1, new Set([1, 2, 3]))).toBeNull();
    expect(assignNext([], null, none)).toBeNull();
  });

  it("tek uygun şoför kalırsa hep ona verir", () => {
    expect(run(ring, 1, 3, () => new Set([1, 3])).names).toEqual([
      "B",
      "B",
      "B",
    ]);
  });

  it("işaretçi boş ya da bilinmeyen ise halkanın başından başlar", () => {
    expect(findCurrent(ring, null, none)?.name).toBe("A");
    expect(findCurrent(ring, 99, none)?.name).toBe("A");
  });

  it("yeni şoför sona eklenir ve turun sonunda sıra alır", () => {
    const D = { id: 4, orderIndex: 4, active: true, name: "D" };
    expect(run([...ring, D], 2, 5).names).toEqual(["B", "C", "D", "A", "B"]);
  });

  it("pointerAfter halkayı sarar", () => {
    expect(pointerAfter(ring, 3)).toBe(1);
    expect(pointerAfter(ring, 1)).toBe(2);
    expect(pointerAfter([], 1)).toBeNull();
  });

  it("ringFrom işaretçiden başlayan sırayı verir", () => {
    expect(ringFrom(ring, 3).map((d) => d.name)).toEqual(["C", "A", "B"]);
  });
});
