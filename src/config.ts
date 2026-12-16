// Derleme zamanı ayarları. GitHub Pages iş akışı VITE_REPO'yu deponun adıyla doldurur.
const env = import.meta.env;

const repo = (env.VITE_REPO as string | undefined) ?? 'Celal84/Liste';
const [owner = '', name = ''] = repo.split('/');

export const config = {
  apiUrl: ((env.VITE_GITHUB_API as string | undefined) ?? 'https://api.github.com').replace(/\/+$/, ''),
  owner,
  repo: name,
  /** Kullanıcı dosyasının (auth.json) bulunduğu, GitHub Pages'in yayınlandığı dal. */
  authBranch: (env.VITE_AUTH_BRANCH as string | undefined) ?? 'main',
  authPath: 'public/auth.json',
  /** Yayınlanmış sitedeki kullanıcı dosyası (girişten önce, anahtarsız okunur). */
  authUrl: (env.VITE_AUTH_URL as string | undefined) ?? `${env.BASE_URL}auth.json`,
  /** Tüm kayıtların tutulduğu dal. */
  dataBranch: 'veri',
  /** Ekranların yeni değişiklik için GitHub'ı yoklama aralığı. */
  pollMs: 5_000,
};
