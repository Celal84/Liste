import { describe, expect, it } from "vitest";
import { FakeGitHub } from "../../tools/fake-github.ts";
import { config } from "../config";
import {
  PANO_BRANCH,
  PANO_PATH,
  panoRotation,
  type Pano,
} from "../domain/pano";
import { GitHubClient } from "../github/client";
import { GitStore } from "../github/store";
import { addDays, istanbulDate } from "../lib/time";
import { API, setupData } from "../test/helpers";
import { fetchPano, publishPano } from "./pano";
import * as svc from "./service";

const today = istanbulDate();

/** Uygulama deposu (herkese açık) + kayıt deposu (özel) ile kurulu ortam. */
async function setup() {
  const data = await setupData(["Ahmet Yılmaz", "Mehmet Öztürk", "Ali Kaya"]);
  const appGh = new FakeGitHub(config.owner, config.repo, {
    "yaz-anahtari": "write",
  });
  appGh.public = true;
  const app = new GitStore(
    new GitHubClient({
      apiUrl: API,
      owner: config.owner,
      repo: config.repo,
      token: "yaz-anahtari",
      fetch: appGh.fetchFor(API),
    }),
  );
  const head = async () => (await data.write.getHead(config.dataBranch))!;
  const pano = () =>
    JSON.parse(appGh.readFile(PANO_BRANCH, PANO_PATH)!) as Pano;
  return { ...data, appGh, app, head, pano };
}

describe("şoför panosu", () => {
  it("yalnızca gereken bilgiyi taşır: telefon, sicil, not, izin türü yok", async () => {
    const { ctx, write, app, head, pano } = await setup();
    const ali = (
      await svc.createDriver(ctx, {
        fullName: "Veli Can",
        phone: "0555 111 22 33",
        code: "S-77",
      })
    ).result;
    await svc.createLeave(ctx, {
      driverId: ali.id,
      type: "SICK",
      startDate: today,
      endDate: addDays(today, 2),
      note: "Hastane raporu",
    });
    const s = (await write.readJson<{ rotation: { currentDriverId: number } }>(
      await head(),
      "durum.json",
    ))!;
    await svc.assignDuty(ctx, {
      expectedDriverId: s.rotation.currentDriverId,
      note: "Gizli müşteri adresi",
      assignedByName: "Müdür Bey",
    });

    expect(await publishPano(write, app, await head())).toBe(true);
    const text = JSON.stringify(pano());
    for (const secret of [
      "0555",
      "S-77",
      "SICK",
      "Rapor",
      "rapor",
      "Hastane",
      "Gizli müşteri",
      "Müdür Bey",
      "yonetici",
    ]) {
      expect(text).not.toContain(secret);
    }
    expect(pano().izinler).toEqual([
      { soforId: ali.id, baslangic: today, bitis: addDays(today, 2) },
    ]);
    expect(pano().sonGorevler).toHaveLength(1);
    expect(pano().soforler.map((d) => d.ad)).toContain("Veli Can");
  });

  it("aynı veriyle ikinci kez yazmaz; veri değişince günceller", async () => {
    const { ctx, write, app, appGh, head, pano } = await setup();
    expect(await publishPano(write, app, await head())).toBe(true);
    const commits = appGh.commits.size;
    expect(await publishPano(write, app, await head())).toBe(false);
    expect(appGh.commits.size).toBe(commits);

    const first = pano().siradakiId!;
    await svc.assignDuty(ctx, { expectedDriverId: first });
    expect(await publishPano(write, app, await head())).toBe(true);
    expect(pano().siradakiId).not.toBe(first);
    expect(pano().veriSurumu).toBe(await head());
  });

  it("anahtarsız okunur; değişmediyse 304 ile boş döner", async () => {
    const { write, app, appGh, head } = await setup();
    const f = appGh.fetchFor(config.apiUrl);
    expect(await fetchPano(null, f)).toEqual({
      changed: true,
      pano: null,
      etag: null,
    });
    await publishPano(write, app, await head());
    const first = await fetchPano(null, f);
    expect(first.changed && first.pano?.soforler).toHaveLength(3);
    const again = await fetchPano(first.changed ? first.etag : null, f);
    expect(again).toEqual({ changed: false });
  });

  it("izinli şoför panoda sıradan çıkar; izin bitince geri döner", async () => {
    const { ctx, write, app, head, pano } = await setup();
    const s = (await write.readJson<{
      drivers: { id: number; fullName: string }[];
    }>(await head(), "durum.json"))!;
    const ahmet = s.drivers.find((d) => d.fullName === "Ahmet Yılmaz")!;
    await svc.createLeave(ctx, {
      driverId: ahmet.id,
      type: "LEAVE",
      startDate: today,
      endDate: today,
    });
    await publishPano(write, app, await head());
    expect(panoRotation(pano(), today).current?.driver.fullName).toBe(
      "Mehmet Öztürk",
    );
    expect(
      panoRotation(pano(), today).queue.find((q) => q.driver.id === ahmet.id)
        ?.status,
    ).toBe("ON_LEAVE");
    // Pano yenilenmese bile ertesi gün izin bitmiş sayılır.
    expect(
      panoRotation(pano(), addDays(today, 1)).current?.driver.fullName,
    ).toBe("Ahmet Yılmaz");
  });
});
