// Panonun herkese açık depoya yayınlanması ve giriş yapmadan okunması.
import { config } from "../config";
import { buildPano, PANO_BRANCH, PANO_PATH, type Pano } from "../domain/pano";
import { STATE_PATH, type DutyFile, type State } from "../domain/model";
import type { GitStore } from "../github/store";
import { istanbulDate } from "../lib/time";

/**
 * Kayıt deposunun verilen ucundan panoyu üretir ve uygulama deposunun "pano" dalına yazar.
 * Pano zaten bu uca göre üretilmişse bir şey yapmaz. Dönen değer: yazıldı mı.
 */
export async function publishPano(
  data: GitStore,
  app: GitStore,
  head: string,
  now = new Date(),
): Promise<boolean> {
  const state = await data.readJson<State>(head, STATE_PATH);
  if (!state) return false;
  const duties = (await data.listJson<DutyFile>(head, "gorevler/")).flatMap(
    (f) => f.data.duties,
  );
  const pano = buildPano(state, duties, head, istanbulDate(now), now);

  if (!(await app.getHead(PANO_BRANCH))) {
    await app.createBranch(
      PANO_BRANCH,
      { [PANO_PATH]: pano },
      "Pano oluşturuldu",
    );
    return true;
  }
  const { commitSha } = await app.transact(PANO_BRANCH, async (tx) => {
    const current = await tx.read<Pano>(PANO_PATH);
    if (current?.veriSurumu === head) return;
    tx.setMessage("Pano güncellendi");
    tx.write(PANO_PATH, pano);
  });
  return commitSha !== null;
}

export type PanoPoll =
  | { changed: false }
  | { changed: true; pano: Pano | null; etag: string | null };

/**
 * Panoyu anahtarsız okur (herkese açık depo). ETag ile sorulur: değişmediyse GitHub 304 döner.
 * Fetch dışarıdan verilebilir (testler).
 */
export async function fetchPano(
  etag: string | null,
  fetchImpl: typeof fetch = (...a) => fetch(...a),
): Promise<PanoPoll> {
  const url = `${config.apiUrl}/repos/${config.owner}/${config.repo}/contents/${PANO_PATH}?ref=${PANO_BRANCH}`;
  const headers: Record<string, string> = {
    Accept: "application/vnd.github.raw+json",
  };
  if (etag) headers["If-None-Match"] = etag;
  const res = await fetchImpl(url, { headers, cache: "no-store" });
  if (res.status === 304) return { changed: false };
  if (res.status === 404) return { changed: true, pano: null, etag: null };
  if (!res.ok) {
    const limited = res.status === 403 || res.status === 429;
    throw new Error(
      limited
        ? "GitHub kısa süreliğine istek sınırına ulaştı; pano birazdan güncellenecek."
        : `Pano okunamadı (${res.status}).`,
    );
  }
  return {
    changed: true,
    pano: (await res.json()) as Pano,
    etag: res.headers.get("ETag"),
  };
}
