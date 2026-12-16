// Testler ve yerel deneme için GitHub REST API'sinin küçük bir taklidi.
// Uygulamanın kullandığı uçları gerçek GitHub'daki davranışla uygular:
//   ref okuma (ETag / 304), commit, ağaç (recursive), blob, ağaç/commit oluşturma,
//   dalı "yalnızca ileri sarma" ile güncelleme (aksi hâlde 422), dal oluşturma,
//   okuma/yazma anahtarı ayrımı (401 / 403).
import { createHash } from 'node:crypto';

type Access = 'read' | 'write' | 'none';

interface Commit {
  tree: string;
  parents: string[];
  message: string;
  date: string;
}

export interface FakeRequest {
  method: string;
  url: string; // /repos/... ile başlayan yol (+ sorgu)
  headers: Record<string, string | undefined>;
  body?: string;
}

export interface FakeResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

const sha1 = (s: string) => createHash('sha1').update(s).digest('hex');

export class FakeGitHub {
  readonly blobs = new Map<string, string>();
  readonly trees = new Map<string, Map<string, string>>();
  readonly commits = new Map<string, Commit>();
  readonly refs = new Map<string, string>();
  /** Yanıt verilen istek sayısı (yöntem + yol kalıbı), testlerde kullanılır. */
  readonly calls: string[] = [];
  /** Anahtar → sahibi olan hesap (GET /user). Verilmezse depo sahibi. */
  readonly logins: Record<string, string> = {};
  /** Herkese açık depo: anahtarsız GET istekleri okunabilir. */
  public = false;

  readonly owner: string;
  readonly repo: string;
  private readonly tokens: Record<string, Access>;

  constructor(owner: string, repo: string, tokens: Record<string, Access>) {
    this.owner = owner;
    this.repo = repo;
    this.tokens = tokens;
    const tree = this.makeTree(new Map([['README.md', this.makeBlob('# Liste\n')]]));
    this.refs.set('main', this.makeCommit({ tree, parents: [], message: 'Initial commit', date: new Date().toISOString() }));
  }

  private makeBlob(content: string): string {
    const sha = sha1(`blob:${content}`);
    this.blobs.set(sha, content);
    return sha;
  }

  private makeTree(files: Map<string, string>): string {
    const sha = sha1(`tree:${JSON.stringify([...files].sort())}`);
    this.trees.set(sha, files);
    return sha;
  }

  private makeCommit(c: Commit): string {
    const sha = sha1(`commit:${JSON.stringify(c)}:${Math.random()}`);
    this.commits.set(sha, c);
    return sha;
  }

  private isAncestor(ancestor: string, sha: string): boolean {
    const stack = [sha];
    const seen = new Set<string>();
    while (stack.length) {
      const s = stack.pop()!;
      if (s === ancestor) return true;
      if (seen.has(s)) continue;
      seen.add(s);
      stack.push(...(this.commits.get(s)?.parents ?? []));
    }
    return false;
  }

  /** Testler için: bir daldaki dosyayı okur. */
  readFile(branch: string, path: string): string | null {
    const head = this.refs.get(branch);
    if (!head) return null;
    const blob = this.trees.get(this.commits.get(head)!.tree)!.get(path);
    return blob ? this.blobs.get(blob)! : null;
  }

  handle(req: FakeRequest): FakeResponse {
    const json = (status: number, data: unknown, extra: Record<string, string> = {}): FakeResponse => ({
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8', ...extra },
      body: data === undefined ? '' : JSON.stringify(data),
    });
    const fail = (status: number, message: string) => json(status, { message });

    const [pathname = '', query = ''] = req.url.split('?');
    if (pathname === '/user') {
      const token = (req.headers['authorization'] ?? '').replace(/^(Bearer|token)\s+/i, '');
      if (!this.tokens[token]) return fail(401, 'Bad credentials');
      return json(200, { login: this.logins[token] ?? this.owner });
    }
    const prefix = `/repos/${this.owner}/${this.repo}`;
    if (pathname !== prefix && !pathname.startsWith(`${prefix}/`)) return fail(404, 'Not Found');
    const path = pathname.slice(prefix.length);

    const auth = req.headers['authorization'] ?? '';
    const anonymous = !auth;
    const access = anonymous ? (this.public && req.method === 'GET' ? 'read' : undefined) : this.tokens[auth.replace(/^(Bearer|token)\s+/i, '')];
    if (!access) return anonymous ? fail(404, 'Not Found') : fail(401, 'Bad credentials');
    // Geçerli ama bu depoyu kapsamayan anahtar: GitHub özel depoyu "yok" gösterir.
    if (access === 'none') return fail(404, 'Not Found');
    const write = req.method !== 'GET';
    if (write && access !== 'write') return fail(403, 'Resource not accessible by personal access token');
    this.calls.push(`${req.method} ${path.replace(/[0-9a-f]{40}/g, ':sha').replace(/heads\/[^/]+$/, 'heads/:b')}`);

    let body: Record<string, unknown> = {};
    try {
      body = req.body ? (JSON.parse(req.body) as Record<string, unknown>) : {};
    } catch {
      return fail(400, 'Problems parsing JSON');
    }
    let m: RegExpMatchArray | null;

    if (req.method === 'GET' && path === '') {
      return json(200, { full_name: `${this.owner}/${this.repo}`, private: true, default_branch: 'main' });
    }
    if (req.method === 'GET' && (m = path.match(/^\/contents\/(.+)$/))) {
      // Ham içerik (Accept: application/vnd.github.raw+json), ETag = blob sha.
      const ref = new URLSearchParams(query).get('ref') ?? 'main';
      const head = this.refs.get(ref);
      const blob = head ? this.trees.get(this.commits.get(head)!.tree)!.get(decodeURIComponent(m[1]!)) : undefined;
      if (!blob) return fail(404, 'Not Found');
      const etag = `"${blob}"`;
      if (req.headers['if-none-match'] === etag) return { status: 304, headers: { ETag: etag }, body: '' };
      return { status: 200, headers: { 'Content-Type': 'application/vnd.github.raw+json', ETag: etag }, body: this.blobs.get(blob)! };
    }
    if (req.method === 'GET' && (m = path.match(/^\/git\/ref\/heads\/(.+)$/))) {
      const sha = this.refs.get(m[1]!);
      if (!sha) return fail(404, 'Not Found');
      const etag = `W/"${sha}"`;
      if (req.headers['if-none-match'] === etag) return { status: 304, headers: { ETag: etag }, body: '' };
      return json(200, { ref: `refs/heads/${m[1]}`, object: { sha, type: 'commit' } }, { ETag: etag });
    }
    if (req.method === 'GET' && (m = path.match(/^\/git\/commits\/(\w+)$/))) {
      const c = this.commits.get(m[1]!);
      return c ? json(200, { sha: m[1], tree: { sha: c.tree }, parents: c.parents.map((sha) => ({ sha })), message: c.message, committer: { date: c.date } }) : fail(404, 'Not Found');
    }
    if (req.method === 'GET' && (m = path.match(/^\/git\/trees\/(\w+)$/))) {
      const t = this.trees.get(m[1]!);
      if (!t) return fail(404, 'Not Found');
      if (!query.includes('recursive=1')) return fail(400, 'fake: recursive=1 bekleniyor');
      return json(200, { sha: m[1], truncated: false, tree: [...t].map(([p, sha]) => ({ path: p, mode: '100644', type: 'blob', sha })) });
    }
    if (req.method === 'GET' && (m = path.match(/^\/git\/blobs\/(\w+)$/))) {
      const b = this.blobs.get(m[1]!);
      return b === undefined ? fail(404, 'Not Found') : json(200, { sha: m[1], encoding: 'base64', content: Buffer.from(b, 'utf8').toString('base64').replace(/(.{60})/g, '$1\n') });
    }
    if (req.method === 'POST' && path === '/git/trees') {
      const base = body.base_tree ? this.trees.get(String(body.base_tree)) : new Map<string, string>();
      if (!base) return fail(422, 'Invalid base_tree');
      const files = new Map(base);
      for (const e of body.tree as { path: string; content?: string; sha?: string | null }[]) {
        if (e.content !== undefined) files.set(e.path, this.makeBlob(e.content));
        else if (e.sha === null) files.delete(e.path);
        else if (e.sha) files.set(e.path, e.sha);
      }
      return json(201, { sha: this.makeTree(files) });
    }
    if (req.method === 'POST' && path === '/git/commits') {
      const parents = (body.parents as string[]) ?? [];
      if (!this.trees.has(String(body.tree)) || parents.some((p) => !this.commits.has(p))) return fail(422, 'Invalid tree or parent');
      return json(201, { sha: this.makeCommit({ tree: String(body.tree), parents, message: String(body.message), date: new Date().toISOString() }) });
    }
    if (req.method === 'PATCH' && (m = path.match(/^\/git\/refs\/heads\/(.+)$/))) {
      const current = this.refs.get(m[1]!);
      const next = String(body.sha);
      if (!current) return fail(422, 'Reference does not exist');
      if (!this.commits.has(next)) return fail(422, 'Object does not exist');
      if (!body.force && !this.isAncestor(current, next)) return fail(422, 'Update is not a fast forward');
      this.refs.set(m[1]!, next);
      return json(200, { ref: `refs/heads/${m[1]}`, object: { sha: next } });
    }
    if (req.method === 'POST' && path === '/git/refs') {
      const name = String(body.ref).replace(/^refs\/heads\//, '');
      if (this.refs.has(name)) return fail(422, 'Reference already exists');
      if (!this.commits.has(String(body.sha))) return fail(422, 'Object does not exist');
      this.refs.set(name, String(body.sha));
      return json(201, { ref: body.ref, object: { sha: body.sha } });
    }
    return fail(404, 'Not Found');
  }

  /** Bu isteğin yolu bu depoya mı ait? */
  owns(url: string): boolean {
    const prefix = `/repos/${this.owner}/${this.repo}`;
    const pathname = url.split('?')[0] ?? '';
    return pathname === prefix || pathname.startsWith(`${prefix}/`);
  }

  /** Uygulamaya verilecek fetch: apiUrl ile başlayan istekleri bu taklide yönlendirir. */
  fetchFor(apiUrl: string): typeof fetch {
    return (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const headers: Record<string, string> = {};
      new Headers(init?.headers).forEach((v, k) => (headers[k] = v));
      // Gerçek ağda olduğu gibi istekler birbirinin arasına girebilsin.
      await new Promise((r) => setTimeout(r, 0));
      const res = this.handle({ method: init?.method ?? 'GET', url: url.slice(apiUrl.length), headers, body: init?.body as string | undefined });
      return new Response(res.status === 304 ? null : res.body || null, { status: res.status, headers: res.headers });
    }) as typeof fetch;
  }
}
