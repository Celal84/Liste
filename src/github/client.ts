// GitHub REST API için ince istemci. Tarayıcıdan doğrudan çağrılır (GitHub CORS'a izin verir).

export class GitHubError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "GitHubError";
  }
}

export interface GitHubClientOptions {
  apiUrl: string;
  owner: string;
  repo: string;
  token: string;
  fetch?: typeof fetch;
}

export interface GitHubResponse<T> {
  status: number;
  data: T;
  etag: string | null;
}

type Method = "GET" | "POST" | "PATCH";

export class GitHubClient {
  readonly owner: string;
  readonly repo: string;
  private readonly doFetch: typeof fetch;

  constructor(private readonly opts: GitHubClientOptions) {
    this.owner = opts.owner;
    this.repo = opts.repo;
    this.doFetch = opts.fetch ?? ((...args) => fetch(...args));
  }

  /** Bu anahtarın ait olduğu GitHub hesabı (bulunamazsa null). */
  tokenLogin(): Promise<string | null> {
    return tokenOwner(this.opts);
  }

  /** Depo altındaki bir yola istek atar: path örn. '/git/ref/heads/veri'. */
  async request<T>(
    method: Method,
    path: string,
    options: { body?: unknown; etag?: string | null } = {},
  ): Promise<GitHubResponse<T>> {
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${this.opts.token}`,
    };
    if (options.body !== undefined)
      headers["Content-Type"] = "application/json";
    if (options.etag) headers["If-None-Match"] = options.etag;

    const url = `${this.opts.apiUrl}/repos/${this.opts.owner}/${this.opts.repo}${path}`;
    let res: Response;
    try {
      res = await this.doFetch(url, {
        method,
        headers,
        body:
          options.body === undefined ? undefined : JSON.stringify(options.body),
        // Tarayıcı önbelleği 60 sn eski veri verebilir; tazelik ETag ile elle sağlanır.
        cache: "no-store",
      });
    } catch {
      throw new GitHubError(
        0,
        "NETWORK",
        "GitHub’a ulaşılamıyor. İnternet bağlantınızı kontrol edin.",
      );
    }

    const etag = res.headers.get("ETag");
    if (res.status === 304) return { status: 304, data: undefined as T, etag };
    if (res.ok)
      return { status: res.status, data: (await res.json()) as T, etag };

    const body = (await res.json().catch(() => null)) as {
      message?: string;
    } | null;
    throw toError(
      res.status,
      body?.message ?? "",
      res.headers.get("X-RateLimit-Remaining"),
      method,
    );
  }
}

/** Anahtarın sahibi olan GitHub hesabının adı (bulunamazsa null). Tanı mesajları için. */
export async function tokenOwner(
  opts: Pick<GitHubClientOptions, "apiUrl" | "token" | "fetch">,
): Promise<string | null> {
  try {
    const doFetch =
      opts.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
    const res = await doFetch(`${opts.apiUrl}/user`, {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${opts.token}`,
      },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { login?: string };
    return body.login ?? null;
  } catch {
    return null;
  }
}

function toError(
  status: number,
  message: string,
  rateRemaining: string | null,
  method: Method,
): GitHubError {
  if (status === 401) {
    return new GitHubError(
      401,
      "UNAUTHORIZED",
      "Erişim anahtarı geçersiz veya süresi dolmuş. Bir yöneticinin Ayarlar’dan anahtarları yenilemesi gerekiyor.",
    );
  }
  if (
    (status === 403 || status === 429) &&
    (rateRemaining === "0" || /rate limit/i.test(message))
  ) {
    return new GitHubError(
      status,
      "RATE_LIMIT",
      "GitHub istek sınırı aşıldı. Birkaç dakika sonra tekrar deneyin.",
    );
  }
  if (status === 403 || (status === 404 && method !== "GET")) {
    return new GitHubError(
      status,
      "FORBIDDEN",
      "Bu işlem için erişim anahtarının yazma yetkisi yok.",
    );
  }
  if (status === 404)
    return new GitHubError(404, "NOT_FOUND", "Kayıt bulunamadı.");
  if (status === 409 || status === 422)
    return new GitHubError(status, "CONFLICT", message || "Çakışma");
  return new GitHubError(
    status,
    "GITHUB_ERROR",
    `GitHub hatası (${status})${message ? `: ${message}` : ""}`,
  );
}

// --- UTF-8 <-> base64 (GitHub blob içerikleri base64 gelir) ---
export function decodeBase64Utf8(b64: string): string {
  const bin = atob(b64.replace(/\s/g, ""));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}
