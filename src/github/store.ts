// Bir git dalını JSON dosyalarından oluşan, sürümlü bir veritabanı gibi kullanır.
//
// Okuma: dalın ucu (commit) → ağaç → dosyalar. Commit, ağaç ve dosya içerikleri
// SHA ile adreslenir ve hiç değişmez; bu yüzden bellekte kalıcı önbelleğe alınır.
//
// Yazma (transact): işlem dalın o anki ucuna göre hesaplanır, yeni commit oluşturulur ve
// dal "yalnızca ileri sarma" (force:false) ile güncellenir. Bu arada başka biri yazdıysa
// GitHub güncellemeyi reddeder (422); işlem en güncel veriyle baştan çalıştırılır. İş
// kuralı yeni veride artık geçerli değilse (ör. sıra değişti) işlem hata verir. Böylece
// iki yönetici aynı anda "Görev Ver"e bassa da aynı sıra için iki görev yazılamaz.
import { decodeBase64Utf8, GitHubClient, GitHubError } from "./client";

const commitTree = new Map<string, string>(); // commit sha -> ağaç sha
const treeFiles = new Map<string, Map<string, string>>(); // ağaç sha -> (yol -> blob sha)
const blobJson = new Map<string, unknown>(); // blob sha -> ayrıştırılmış JSON

export interface Tx {
  /** İşlemin dayandığı commit. */
  readonly head: string;
  read<T>(path: string): Promise<T | null>;
  write(path: string, value: unknown): void;
  /** İşlemin dayandığı commit'teki (ve bu işlemde yazılan) dosya yolları. */
  list(prefix: string): Promise<string[]>;
  setMessage(message: string): void;
}

export interface TxResult<R> {
  result: R;
  /** Yeni commit; hiçbir şey yazılmadıysa null. */
  commitSha: string | null;
}

export type HeadPoll =
  | { changed: false }
  | { changed: true; sha: string | null; etag: string | null };

export const serialize = (value: unknown) =>
  `${JSON.stringify(value, null, 2)}\n`;

export class GitStore {
  constructor(private readonly gh: GitHubClient) {}

  /** Dalın güncel ucu; dal yoksa null. */
  async getHead(branch: string): Promise<string | null> {
    try {
      const res = await this.gh.request<{ object: { sha: string } }>(
        "GET",
        `/git/ref/heads/${branch}`,
      );
      return res.data.object.sha;
    } catch (e) {
      if (e instanceof GitHubError && e.status === 404) return null;
      throw e;
    }
  }

  /**
   * Dalın değişip değişmediğini sorar. Değişmediyse GitHub 304 döner ve bu yanıt
   * istek sınırından düşülmez; ekranlar bu sayede birkaç saniyede bir yoklama yapabilir.
   */
  async pollHead(branch: string, etag: string | null): Promise<HeadPoll> {
    try {
      const res = await this.gh.request<{ object: { sha: string } }>(
        "GET",
        `/git/ref/heads/${branch}`,
        { etag },
      );
      if (res.status === 304) return { changed: false };
      return { changed: true, sha: res.data.object.sha, etag: res.etag };
    } catch (e) {
      if (e instanceof GitHubError && e.status === 404)
        return { changed: true, sha: null, etag: null };
      throw e;
    }
  }

  /** Commit'teki tüm dosyalar: yol -> blob sha. */
  async files(commitSha: string): Promise<Map<string, string>> {
    let tree = commitTree.get(commitSha);
    if (!tree) {
      const res = await this.gh.request<{ tree: { sha: string } }>(
        "GET",
        `/git/commits/${commitSha}`,
      );
      tree = res.data.tree.sha;
      commitTree.set(commitSha, tree);
    }
    let files = treeFiles.get(tree);
    if (!files) {
      const res = await this.gh.request<{
        tree: { path: string; type: string; sha: string }[];
      }>("GET", `/git/trees/${tree}?recursive=1`);
      files = new Map(
        res.data.tree
          .filter((e) => e.type === "blob")
          .map((e) => [e.path, e.sha]),
      );
      treeFiles.set(tree, files);
    }
    return files;
  }

  /** Commit'teki bir JSON dosyası (yoksa null). Dönen nesne güvenle değiştirilebilir. */
  async readJson<T>(commitSha: string, path: string): Promise<T | null> {
    const blob = (await this.files(commitSha)).get(path);
    return blob ? this.blob<T>(blob) : null;
  }

  /** Bir klasördeki tüm JSON dosyaları, yola göre sıralı. */
  async listJson<T>(
    commitSha: string,
    prefix: string,
  ): Promise<{ path: string; data: T }[]> {
    const files = await this.files(commitSha);
    const paths = [...files.keys()]
      .filter((p) => p.startsWith(prefix) && p.endsWith(".json"))
      .sort();
    return Promise.all(
      paths.map(async (path) => ({
        path,
        data: await this.blob<T>(files.get(path)!),
      })),
    );
  }

  private async blob<T>(sha: string): Promise<T> {
    if (!blobJson.has(sha)) {
      const res = await this.gh.request<{ content: string }>(
        "GET",
        `/git/blobs/${sha}`,
      );
      blobJson.set(sha, JSON.parse(decodeBase64Utf8(res.data.content)));
    }
    return structuredClone(blobJson.get(sha)) as T;
  }

  /** Dalın ucuna göre işlemi çalıştırır ve sonucu tek commit olarak yazar (çakışmada yeniden dener). */
  async transact<R>(
    branch: string,
    fn: (tx: Tx) => Promise<R>,
    maxAttempts = 5,
  ): Promise<TxResult<R>> {
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const head = await this.getHead(branch);
      if (!head)
        throw new GitHubError(
          404,
          "NO_BRANCH",
          `"${branch}" dalı bulunamadı. Kurulum tamamlanmamış olabilir.`,
        );

      const writes = new Map<string, unknown>();
      let message = "Güncelleme";
      const tx: Tx = {
        head,
        read: async <T>(path: string) =>
          writes.has(path)
            ? (structuredClone(writes.get(path)) as T)
            : this.readJson<T>(head, path),
        write: (path, value) => void writes.set(path, structuredClone(value)),
        list: async (prefix) => {
          const paths = new Set([
            ...(await this.files(head)).keys(),
            ...writes.keys(),
          ]);
          return [...paths].filter((p) => p.startsWith(prefix)).sort();
        },
        setMessage: (m) => void (message = m),
      };
      const result = await fn(tx);
      if (writes.size === 0) return { result, commitSha: null };

      const treeSha =
        commitTree.get(head) ?? (await this.files(head), commitTree.get(head)!);
      const tree = await this.gh.request<{ sha: string }>(
        "POST",
        "/git/trees",
        {
          body: {
            base_tree: treeSha,
            tree: [...writes].map(([path, value]) => ({
              path,
              mode: "100644",
              type: "blob",
              content: serialize(value),
            })),
          },
        },
      );
      const commit = await this.gh.request<{ sha: string }>(
        "POST",
        "/git/commits",
        {
          body: { message, tree: tree.data.sha, parents: [head] },
        },
      );
      try {
        await this.gh.request("PATCH", `/git/refs/heads/${branch}`, {
          body: { sha: commit.data.sha, force: false },
        });
        return { result, commitSha: commit.data.sha };
      } catch (e) {
        // Dal bu arada ilerledi: en güncel veriyle yeniden dene.
        if (e instanceof GitHubError && e.code === "CONFLICT") continue;
        throw e;
      }
    }
    throw new GitHubError(
      409,
      "BUSY",
      "Aynı anda çok sayıda değişiklik yapılıyor. Lütfen tekrar deneyin.",
    );
  }

  /** Verilen dosyalarla, geçmişi olmayan yeni bir dal oluşturur. */
  async createBranch(
    branch: string,
    files: Record<string, unknown>,
    message: string,
  ): Promise<string> {
    const tree = await this.gh.request<{ sha: string }>("POST", "/git/trees", {
      body: {
        tree: Object.entries(files).map(([path, value]) => ({
          path,
          mode: "100644",
          type: "blob",
          content: serialize(value),
        })),
      },
    });
    const commit = await this.gh.request<{ sha: string }>(
      "POST",
      "/git/commits",
      {
        body: { message, tree: tree.data.sha, parents: [] },
      },
    );
    await this.gh.request("POST", "/git/refs", {
      body: { ref: `refs/heads/${branch}`, sha: commit.data.sha },
    });
    return commit.data.sha;
  }

  /** Anahtarın depoyu okuyabildiğini doğrular. */
  /** Anahtarın depoyu görebildiğini denetler. GitHub, göremediği özel depo için 404 döndürür. */
  async checkAccess(): Promise<void> {
    try {
      await this.gh.request("GET", "");
    } catch (e) {
      if (e instanceof GitHubError && e.code === "NOT_FOUND") {
        const { owner, repo } = this.gh;
        const login = await this.gh.tokenLogin();
        const otherAccount =
          login !== null && login.toLowerCase() !== owner.toLowerCase();
        throw new GitHubError(
          404,
          "NO_REPO_ACCESS",
          otherAccount
            ? `Bu anahtar GitHub'da "${login}" hesabına ait, ${owner} hesabına değil; bu yüzden ${owner}/${repo} deposunu göremiyor. ` +
                `GitHub'dan çıkıp ${owner} hesabıyla girin ve anahtarı o hesapta oluşturun.`
            : `Bu anahtar${login ? ` ("${login}" hesabının)` : ""} ${owner}/${repo} deposunu göremiyor. GitHub'da anahtarı düzenleyip "Repository access" bölümünde ` +
                `"Only select repositories" seçin ve listeden ${repo} deposunu işaretleyin (anahtar iki depoyu da kapsamalı), sonra en alttaki "Update" ile kaydedin. ` +
                `("Public repositories" seçeneği özel depoyu kapsamaz.) "Resource owner" olarak da ${owner} seçili olmalı. ` +
                `Düzenleme işe yaramazsa eski anahtarı silip aynı ayarlarla yeni bir anahtar oluşturun.`,
        );
      }
      throw e;
    }
  }
}
