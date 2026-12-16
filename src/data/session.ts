import { create } from "zustand";
import { persist } from "zustand/middleware";
import { config } from "../config";
import { DomainError, type Actor } from "../domain/model";
import { GitHubClient } from "../github/client";
import { GitStore } from "../github/store";
import type { Session } from "./auth";

interface SessionState {
  session: Session | null;
  /** Giriş ekranında gösterilecek bilgi (ör. oturumun neden kapandığı). */
  notice: string | null;
  login: (session: Session) => void;
  update: (session: Session) => void;
  logout: (notice?: string) => void;
}

export const useSession = create<SessionState>()(
  persist(
    (set) => ({
      session: null,
      notice: null,
      login: (session) => set({ session, notice: null }),
      update: (session) => set({ session }),
      logout: (notice) => set({ session: null, notice: notice ?? null }),
    }),
    { name: "sofor-sira-oturum", partialize: (s) => ({ session: s.session }) },
  ),
);

export const useIsAdmin = () => useSession((s) => s.session?.role === "ADMIN");

/** 'data': kayıt deposu (özel). 'app': uygulama deposu (kullanıcı dosyası burada). */
export type Target = "data" | "app";

const stores = new Map<string, GitStore>();
export function storeFor(token: string, target: Target = "data"): GitStore {
  const key = `${target}:${token}`;
  let store = stores.get(key);
  if (!store) {
    const [owner, repo] =
      target === "data"
        ? [config.dataOwner, config.dataRepo]
        : [config.owner, config.repo];
    store = new GitStore(
      new GitHubClient({ apiUrl: config.apiUrl, owner, repo, token }),
    );
    stores.set(key, store);
  }
  return store;
}

/** Yeni anahtarların iki depoya da eriştiğini denetler. */
export async function checkTokens(
  readToken: string,
  writeToken: string,
): Promise<void> {
  const label = (t: string, which: string) => (err: unknown) => {
    throw new DomainError(
      `${which}_TOKEN`,
      `${t}: ${err instanceof Error ? err.message : String(err)}`,
    );
  };
  for (const target of ["app", "data"] as const) {
    await storeFor(readToken, target)
      .checkAccess()
      .catch(label("Okuma anahtarı", "READ"));
    await storeFor(writeToken, target)
      .checkAccess()
      .catch(label("Yazma anahtarı", "WRITE"));
  }
}

function current(): Session {
  const s = useSession.getState().session;
  if (!s) throw new DomainError("NO_SESSION", "Oturum açmanız gerekiyor.");
  return s;
}

export const readStore = (target: Target = "data") =>
  storeFor(current().readToken, target);

export function writeStore(target: Target = "data"): GitStore {
  const s = current();
  if (!s.writeToken)
    throw new DomainError("FORBIDDEN", "Bu işlem için yönetici olmalısınız.");
  return storeFor(s.writeToken, target);
}

export const actor = (): Actor => {
  const s = current();
  return { username: s.username, fullName: s.fullName };
};

// --- Eşitleme durumu (kalıcı değil) ---

interface SyncState {
  /** Veri dalının ekranda gösterilen ucu (commit). */
  head: string | null;
  /** Veri dalı yok: kurulum tamamlanmamış. */
  missing: boolean;
  lastSync: number | null;
  error: unknown;
  set: (patch: Partial<Omit<SyncState, "set">>) => void;
}

export const useSync = create<SyncState>()((set) => ({
  head: null,
  missing: false,
  lastSync: null,
  error: null,
  set: (patch) => set(patch),
}));

/** Veri dalının ucunu hemen yeniden okur (yazma işleminden sonra). */
export async function refreshHead(): Promise<void> {
  try {
    const head = await readStore().getHead(config.dataBranch);
    useSync
      .getState()
      .set({ head, missing: head === null, lastSync: Date.now(), error: null });
  } catch (error) {
    useSync.getState().set({ error });
  }
}
