import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { config } from '../config';
import { DomainError, type Actor } from '../domain/model';
import { GitHubClient } from '../github/client';
import { GitStore } from '../github/store';
import type { Session } from './auth';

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
    { name: 'sofor-sira-oturum', partialize: (s) => ({ session: s.session }) },
  ),
);

export const useIsAdmin = () => useSession((s) => s.session?.role === 'ADMIN');

const stores = new Map<string, GitStore>();
export function storeFor(token: string): GitStore {
  let store = stores.get(token);
  if (!store) {
    store = new GitStore(new GitHubClient({ apiUrl: config.apiUrl, owner: config.owner, repo: config.repo, token }));
    stores.set(token, store);
  }
  return store;
}

function current(): Session {
  const s = useSession.getState().session;
  if (!s) throw new DomainError('NO_SESSION', 'Oturum açmanız gerekiyor.');
  return s;
}

export const readStore = () => storeFor(current().readToken);

export function writeStore(): GitStore {
  const s = current();
  if (!s.writeToken) throw new DomainError('FORBIDDEN', 'Bu işlem için yönetici olmalısınız.');
  return storeFor(s.writeToken);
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
  set: (patch: Partial<Omit<SyncState, 'set'>>) => void;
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
    useSync.getState().set({ head, missing: head === null, lastSync: Date.now(), error: null });
  } catch (error) {
    useSync.getState().set({ error });
  }
}
