import { useAuth } from '../store/auth';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Sunucu kök adresi. Öncelik: Ayarlar'dan girilen adres > derleme zamanı VITE_API_URL > aynı origin. */
export function apiBase(): string {
  const custom = useAuth.getState().apiUrl;
  const built = (import.meta.env.VITE_API_URL as string | undefined) ?? '';
  return (custom || built).replace(/\/+$/, '');
}

type Query = Record<string, string | number | undefined | null>;

export function buildUrl(path: string, query?: Query): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
  }
  const qs = params.toString();
  return `${apiBase()}/api${path}${qs ? `?${qs}` : ''}`;
}

async function send(path: string, init: RequestInit & { query?: Query } = {}): Promise<Response> {
  const { token, logout } = useAuth.getState();
  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (init.body) headers.set('Content-Type', 'application/json');

  let res: Response;
  try {
    res = await fetch(buildUrl(path, init.query), { ...init, headers });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Sunucuya ulaşılamıyor. İnternet bağlantınızı ve sunucu adresini kontrol edin.');
  }
  if (res.ok) return res;

  const body = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
  const error = new ApiError(
    res.status,
    body?.error?.code ?? 'ERROR',
    body?.error?.message ?? `İstek başarısız oldu (${res.status}).`,
  );
  // Oturum düştüyse (giriş isteği hariç) çıkış yap; giriş ekranı gösterilir.
  if (res.status === 401 && path !== '/auth/login') logout();
  throw error;
}

async function json<T>(path: string, init?: RequestInit & { query?: Query }): Promise<T> {
  const res = await send(path, init);
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

export const api = {
  get: <T>(path: string, query?: Query) => json<T>(path, { query }),
  post: <T>(path: string, body?: unknown) => json<T>(path, { method: 'POST', body: JSON.stringify(body ?? {}) }),
  patch: <T>(path: string, body: unknown) => json<T>(path, { method: 'PATCH', body: JSON.stringify(body) }),
  put: <T>(path: string, body: unknown) => json<T>(path, { method: 'PUT', body: JSON.stringify(body) }),

  /** Yetkili istekle dosya indirir (CSV/PDF). */
  async download(path: string, query: Query, fallbackName: string): Promise<void> {
    const res = await send(path, { query });
    const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? fallbackName;
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  },
};

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : 'Beklenmeyen bir hata oluştu.');
