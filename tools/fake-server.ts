// Yerel deneme sunucusu: GitHub'a hiç bağlanmadan uygulamayı tarayıcıda çalıştırır.
//   npm run dev:fake  →  http://localhost:4010
// Sahte GitHub API'si /gh altında, uygulama dist/ klasöründen sunulur.
// Kurulum ekranında kullanılacak anahtarlar: okuma "oku-anahtari", yazma "yaz-anahtari"
// (anahtar yenileme denemesi için ayrıca "oku-anahtari-2" / "yaz-anahtari-2").
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { FakeGitHub } from './fake-github.ts';

const PREFIX = '/gh';
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.ttf': 'font/ttf',
};

export function startFakeServer(port = Number(process.env.PORT ?? 4010), root = join(process.cwd(), 'dist')) {
  const tokens = {
    'oku-anahtari': 'read',
    'yaz-anahtari': 'write',
    'oku-anahtari-2': 'read',
    'yaz-anahtari-2': 'write',
  } as const;
  // Uygulama deposu (kod + public/auth.json) ve özel kayıt deposu.
  const gh = new FakeGitHub('Celal84', 'Liste', { ...tokens });
  const data = new FakeGitHub('Celal84', 'Liste-veri', { ...tokens });
  gh.public = true; // kod deposu herkese açık, kayıt deposu özel
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'authorization, content-type, if-none-match, accept, x-github-api-version',
    'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
    'access-control-expose-headers': 'etag',
  };

  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const url = req.url ?? '/';
    if (url.startsWith(PREFIX)) {
      if (req.method === 'OPTIONS') return void res.writeHead(204, cors).end();
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const headers: Record<string, string | undefined> = {};
      for (const [k, v] of Object.entries(req.headers)) headers[k] = Array.isArray(v) ? v[0] : v;
      const repo = data.owns(url.slice(PREFIX.length)) ? data : gh;
      const r = repo.handle({ method: req.method ?? 'GET', url: url.slice(PREFIX.length), headers, body: Buffer.concat(chunks).toString('utf8') || undefined });
      res.writeHead(r.status, { ...r.headers, ...cors });
      return void res.end(r.status === 304 ? undefined : r.body);
    }
    const path = url.split('?')[0]!;
    if (path === '/auth.json') {
      // GitHub Pages main dalındaki public/auth.json'u yayınlar.
      const auth = gh.readFile('main', 'public/auth.json');
      if (!auth) return void res.writeHead(404).end('Not Found');
      return void res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(auth);
    }
    const file = normalize(join(root, path === '/' ? 'index.html' : decodeURIComponent(path)));
    if (!file.startsWith(root)) return void res.writeHead(403).end();
    try {
      const data = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(data);
    } catch {
      res.writeHead(404).end('Not Found');
    }
  });

  return new Promise<{ gh: FakeGitHub; data: FakeGitHub; close: () => Promise<void>; url: string }>((resolve) =>
    server.listen(port, () =>
      resolve({ gh, data, url: `http://localhost:${port}`, close: () => new Promise<void>((r) => server.close(() => r())) }),
    ),
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { url } = await startFakeServer();
  console.log(`Sahte GitHub ile uygulama: ${url}`);
  console.log('Önce derleyin: VITE_GITHUB_API=http://localhost:4010/gh npm run build');
}
