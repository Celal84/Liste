import { useEffect } from "react";
import { config } from "../config";
import { refreshSession, type AuthFile } from "../data/auth";
import { publishPano } from "../data/pano";
import { readStore, useSession, useSync, writeStore } from "../data/session";

const AUTH_CHECK_MS = 60_000;

/**
 * Eşitleme: veri dalının ucunu birkaç saniyede bir GitHub'a sorar. Değişmediyse GitHub
 * 304 döner (istek sınırına sayılmaz). Değiştiyse ekrandaki tüm veriler yeni commit'ten
 * okunur. Sekme arka plandayken yoklama durur, öne gelince hemen yapılır.
 *
 * Ayrıca dakikada bir kullanıcı dosyasına bakar: kullanıcı kaldırıldıysa ya da şifresi
 * değiştiyse oturumu kapatır; erişim anahtarları yenilendiyse oturumu günceller.
 */
export function useLiveSync(): void {
  const token = useSession((s) => s.session?.readToken);

  useEffect(() => {
    if (!token) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let dataEtag: string | null = null;
    let authEtag: string | null = null;
    let lastAuthCheck = 0;
    const sync = useSync.getState().set;

    // Açık bir yönetici ekranı, herkese açık şoför panosunu kayıtların son hâliyle tutar.
    // Yazan yönetici kendi yazdığını hemen yayınlar; başka bir yöneticinin yazdığını ise
    // bir sonraki yoklamada görür ve gerekirse yayınlar (pano zaten günceldeyse yazılmaz).
    let panoFor: string | null = null;
    async function syncPano() {
      const head = useSync.getState().head;
      if (
        !head ||
        head === panoFor ||
        !useSession.getState().session?.writeToken
      )
        return;
      try {
        await publishPano(readStore("data"), writeStore("app"), head);
        panoFor = head;
      } catch (e) {
        console.warn(
          "Pano güncellenemedi; bir sonraki yoklamada yeniden denenecek.",
          e,
        );
      }
    }

    async function checkAuth() {
      const store = readStore("app");
      const poll = await store.pollHead(config.authBranch, authEtag);
      if (!poll.changed || !poll.sha) return;
      authEtag = poll.etag;
      const auth = await store.readJson<AuthFile>(poll.sha, config.authPath);
      const { session, update, logout } = useSession.getState();
      if (!auth || !session) return;
      const next = await refreshSession(auth, session);
      if (next === "revoked")
        logout(
          "Hesabınızda değişiklik yapıldı (şifre değişti ya da hesap kaldırıldı). Lütfen yeniden giriş yapın.",
        );
      else if (next !== session) update(next);
    }

    async function tick() {
      if (document.visibilityState === "visible") {
        try {
          const poll = await readStore().pollHead(config.dataBranch, dataEtag);
          if (poll.changed) {
            dataEtag = poll.etag;
            sync({ head: poll.sha, missing: poll.sha === null });
          }
          sync({ lastSync: Date.now(), error: null });
          await syncPano();
          if (Date.now() - lastAuthCheck > AUTH_CHECK_MS) {
            lastAuthCheck = Date.now();
            await checkAuth();
          }
        } catch (error) {
          sync({ error });
        }
      }
      if (!stopped) timer = setTimeout(tick, config.pollMs);
    }

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        clearTimeout(timer);
        void tick();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    void tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [token]);
}
