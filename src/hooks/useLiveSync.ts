import { useEffect } from 'react';
import { config } from '../config';
import { refreshSession, type AuthFile } from '../data/auth';
import { readStore, useSession, useSync } from '../data/session';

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

    async function checkAuth() {
      const store = readStore('app');
      const poll = await store.pollHead(config.authBranch, authEtag);
      if (!poll.changed || !poll.sha) return;
      authEtag = poll.etag;
      const auth = await store.readJson<AuthFile>(poll.sha, config.authPath);
      const { session, update, logout } = useSession.getState();
      if (!auth || !session) return;
      const next = await refreshSession(auth, session);
      if (next === 'revoked') logout('Hesabınızda değişiklik yapıldı (şifre değişti ya da hesap kaldırıldı). Lütfen yeniden giriş yapın.');
      else if (next !== session) update(next);
    }

    async function tick() {
      if (document.visibilityState === 'visible') {
        try {
          const poll = await readStore().pollHead(config.dataBranch, dataEtag);
          if (poll.changed) {
            dataEtag = poll.etag;
            sync({ head: poll.sha, missing: poll.sha === null });
          }
          sync({ lastSync: Date.now(), error: null });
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
      if (document.visibilityState === 'visible') {
        clearTimeout(timer);
        void tick();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    void tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [token]);
}
