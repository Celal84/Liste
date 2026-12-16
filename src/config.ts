// Derleme zamanı ayarları. GitHub Pages iş akışı VITE_REPO'yu deponun adıyla doldurur.
const env = import.meta.env;

const repo = (env.VITE_REPO as string | undefined) ?? "Celal84/Liste";
const [owner = "", name = ""] = repo.split("/");
// Kayıtlar ayrı, özel bir depoda tutulur; uygulama deposu herkese açık olabilir.
const dataRepo =
  (env.VITE_DATA_REPO as string | undefined) ?? `${owner}/${name}-veri`;
const [dataOwner = "", dataName = ""] = dataRepo.split("/");

export const config = {
  apiUrl: (
    (env.VITE_GITHUB_API as string | undefined) ?? "https://api.github.com"
  ).replace(/\/+$/, ""),
  /** Uygulama deposu: kod ve kullanıcı dosyası (public/auth.json). */
  owner,
  repo: name,
  /** Kayıt deposu (özel): şoförler, sıra, görevler, izinler, işlem geçmişi. */
  dataOwner,
  dataRepo: dataName,
  /** Kullanıcı dosyasının (auth.json) bulunduğu, GitHub Pages'in yayınlandığı dal. */
  authBranch: (env.VITE_AUTH_BRANCH as string | undefined) ?? "main",
  authPath: "public/auth.json",
  /** Yayınlanmış sitedeki kullanıcı dosyası (girişten önce, anahtarsız okunur). */
  authUrl:
    (env.VITE_AUTH_URL as string | undefined) ?? `${env.BASE_URL}auth.json`,
  /** Kayıt deposunda tüm kayıtların tutulduğu dal. */
  dataBranch: "veri",
  /** Ekranların yeni değişiklik için GitHub'ı yoklama aralığı. */
  pollMs: 5_000,
};
