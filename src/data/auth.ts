// Kullanıcılar ve giriş.
//
// public/auth.json (GitHub Pages'te herkese açık yayınlanır):
//   tokens.read  = GitHub okuma anahtarı,  "okuma grup anahtarı" (kRead) ile şifreli
//   tokens.write = GitHub yazma anahtarı,  "yazma grup anahtarı" (kWrite) ile şifreli
//   users[id]    = id: kullanıcı adının özeti (ad açıkta durmaz)
//     wrap: kullanıcının şifresinden türetilen anahtarla şifreli {ad, rol, kRead, kWrite?}
//           izleyicide kWrite yoktur, yani izleyici yazma anahtarını hiçbir şekilde açamaz
//     meta: kWrite ile şifreli kullanıcı bilgisi (yalnızca yöneticiler listeyi görür)
//
// Erişim anahtarı yenilendiğinde grup anahtarları aynı kaldığı için kullanıcıların
// şifreleri değişmez; açık oturumlar yeni anahtarı kendiliğinden alır.
import { config } from "../config";
import { DomainError, type Role } from "../domain/model";
import type { GitStore } from "../github/store";
import {
  deriveKey,
  importKey,
  KDF_ITERATIONS,
  open,
  randomBase64,
  seal,
  userIdFor,
  normalizeUsername,
  type Sealed,
} from "../lib/crypto";

export const LIMITS: Record<Role, number> = { ADMIN: 3, VIEWER: 7 };
/** Şifre uzunluğu sınırı yok (yalnızca boş olamaz); kullanıcı isteği. */
export const PASSWORD_MIN = 1;
export const USERNAME_RE = /^[a-z0-9._-]{3,50}$/;

export interface AuthFile {
  version: 1;
  kdf: { name: "PBKDF2-SHA256"; iterations: number };
  tokens: { read: Sealed; write: Sealed };
  users: Record<string, UserEntry>;
}

interface UserEntry {
  salt: string;
  wrap: Sealed;
  meta: Sealed;
}

interface WrapPayload {
  username: string;
  fullName: string;
  role: Role;
  kRead: string;
  kWrite: string | null;
}

export interface UserInfo {
  id: string;
  username: string;
  fullName: string;
  role: Role;
  createdAt: string;
  updatedAt: string;
}

export interface Session {
  id: string;
  username: string;
  fullName: string;
  role: Role;
  readToken: string;
  writeToken: string | null;
  kRead: string;
  kWrite: string | null;
  /** Giriş anındaki kayıt; şifre değişirse ya da kullanıcı kaldırılırsa oturum kapanır. */
  fingerprint: string;
  tokensFingerprint: string;
}

const BAD_LOGIN = () =>
  new DomainError("BAD_LOGIN", "Kullanıcı adı veya şifre hatalı.");

export function validatePassword(password: string): void {
  if (password.length < PASSWORD_MIN)
    throw new DomainError("WEAK_PASSWORD", "Şifre boş olamaz.");
}

function validateUser(input: {
  username: string;
  fullName: string;
  password: string;
}): void {
  if (!USERNAME_RE.test(normalizeUsername(input.username))) {
    throw new DomainError(
      "BAD_USERNAME",
      "Kullanıcı adı 3–50 karakter olmalı; yalnızca küçük harf, rakam, nokta, tire ve alt çizgi içerebilir.",
    );
  }
  if (input.fullName.trim().length < 2)
    throw new DomainError("BAD_NAME", "Ad soyad zorunludur.");
  validatePassword(input.password);
}

/** Yayınlanmış siteden kullanıcı dosyasını okur. Henüz kurulum yapılmadıysa null. */
export async function fetchPublishedAuth(
  fetchImpl: typeof fetch = (...a) => fetch(...a),
  url = config.authUrl,
): Promise<AuthFile | null> {
  let res: Response;
  try {
    res = await fetchImpl(
      `${url}${url.includes("?") ? "&" : "?"}t=${Date.now()}`,
      { cache: "no-store" },
    );
  } catch {
    throw new DomainError(
      "NETWORK",
      "Sunucuya ulaşılamıyor. İnternet bağlantınızı kontrol edin.",
    );
  }
  if (res.status === 404) return null;
  if (!res.ok)
    throw new DomainError(
      "NETWORK",
      `Kullanıcı dosyası okunamadı (${res.status}).`,
    );
  try {
    const data = (await res.json()) as AuthFile;
    return data && data.version === 1 ? data : null;
  } catch {
    return null;
  }
}

export async function unlock(
  auth: AuthFile,
  username: string,
  password: string,
): Promise<Session> {
  const id = await userIdFor(username);
  const entry = auth.users[id];
  if (!entry) throw BAD_LOGIN();
  let payload: WrapPayload;
  try {
    payload = await open<WrapPayload>(
      await deriveKey(password, entry.salt, auth.kdf.iterations),
      entry.wrap,
    );
  } catch {
    throw BAD_LOGIN();
  }
  const tokens = await openTokens(auth, payload.kRead, payload.kWrite);
  return {
    id,
    username: payload.username,
    fullName: payload.fullName,
    role: payload.role,
    kRead: payload.kRead,
    kWrite: payload.kWrite,
    ...tokens,
    fingerprint: entry.wrap.ct,
  };
}

async function openTokens(
  auth: AuthFile,
  kRead: string,
  kWrite: string | null,
) {
  return {
    readToken: await open<string>(await importKey(kRead), auth.tokens.read),
    writeToken: kWrite
      ? await open<string>(await importKey(kWrite), auth.tokens.write)
      : null,
    tokensFingerprint: auth.tokens.read.ct + auth.tokens.write.ct,
  };
}

async function buildEntry(
  keys: { kRead: string; kWrite: string },
  user: { username: string; fullName: string; role: Role },
  password: string,
  dates: { createdAt: string; updatedAt: string },
  iterations: number,
): Promise<UserEntry> {
  const salt = randomBase64(16);
  const username = normalizeUsername(user.username);
  const fullName = user.fullName.trim();
  const wrap = await seal(await deriveKey(password, salt, iterations), {
    username,
    fullName,
    role: user.role,
    kRead: keys.kRead,
    kWrite: user.role === "ADMIN" ? keys.kWrite : null,
  } satisfies WrapPayload);
  const meta = await seal(await importKey(keys.kWrite), {
    username,
    fullName,
    role: user.role,
    ...dates,
  });
  return { salt, wrap, meta };
}

/** İlk kurulum: grup anahtarlarını üretir, erişim anahtarlarını şifreler, ilk yöneticiyi ekler. */
export async function createAuthFile(input: {
  readToken: string;
  writeToken: string;
  admin: { username: string; fullName: string; password: string };
  now?: Date;
  iterations?: number;
}): Promise<{ auth: AuthFile; session: Session }> {
  validateUser(input.admin);
  const iterations = input.iterations ?? KDF_ITERATIONS;
  const kRead = randomBase64(32);
  const kWrite = randomBase64(32);
  const at = (input.now ?? new Date()).toISOString();
  const auth: AuthFile = {
    version: 1,
    kdf: { name: "PBKDF2-SHA256", iterations },
    tokens: {
      read: await seal(await importKey(kRead), input.readToken.trim()),
      write: await seal(await importKey(kWrite), input.writeToken.trim()),
    },
    users: {},
  };
  const id = await userIdFor(input.admin.username);
  auth.users[id] = await buildEntry(
    { kRead, kWrite },
    { ...input.admin, role: "ADMIN" },
    input.admin.password,
    { createdAt: at, updatedAt: at },
    iterations,
  );
  return {
    auth,
    session: await unlock(auth, input.admin.username, input.admin.password),
  };
}

function adminKeys(session: Session): { kRead: string; kWrite: string } {
  if (session.role !== "ADMIN" || !session.kWrite)
    throw new DomainError("FORBIDDEN", "Bu işlem için yönetici olmalısınız.");
  return { kRead: session.kRead, kWrite: session.kWrite };
}

export async function listUsers(
  auth: AuthFile,
  session: Session,
): Promise<UserInfo[]> {
  const key = await importKey(adminKeys(session).kWrite);
  const users = await Promise.all(
    Object.entries(auth.users).map(async ([id, e]) => ({
      id,
      ...(await open<Omit<UserInfo, "id">>(key, e.meta)),
    })),
  );
  return users.sort((a, b) =>
    a.role === b.role
      ? a.fullName.localeCompare(b.fullName, "tr")
      : a.role === "ADMIN"
        ? -1
        : 1,
  );
}

/**
 * Oturum hâlâ geçerli mi? Kullanıcı kaldırıldıysa ya da şifresi değiştiyse 'revoked'.
 * Erişim anahtarları yenilendiyse yeni anahtarlarla güncellenmiş oturumu döndürür.
 */
export async function refreshSession(
  auth: AuthFile,
  session: Session,
): Promise<Session | "revoked"> {
  const entry = auth.users[session.id];
  if (!entry || entry.wrap.ct !== session.fingerprint) return "revoked";
  if (auth.tokens.read.ct + auth.tokens.write.ct === session.tokensFingerprint)
    return session;
  return {
    ...session,
    ...(await openTokens(auth, session.kRead, session.kWrite)),
  };
}

// --- Kullanıcı dosyasını değiştiren işlemler (yönetici, ana dalda tek commit) ---

async function editAuth<R>(
  store: GitStore,
  message: string,
  fn: (auth: AuthFile) => Promise<R>,
): Promise<R> {
  const { result } = await store.transact(config.authBranch, async (tx) => {
    const auth = await tx.read<AuthFile>(config.authPath);
    if (!auth)
      throw new DomainError("NOT_SETUP", "Kullanıcı dosyası bulunamadı.");
    const r = await fn(auth);
    tx.setMessage(message);
    tx.write(config.authPath, auth);
    return r;
  });
  return result;
}

async function assertCapacity(
  auth: AuthFile,
  session: Session,
  role: Role,
  excludeId?: string,
): Promise<void> {
  const users = await listUsers(auth, session);
  const count = users.filter(
    (u) => u.role === role && u.id !== excludeId,
  ).length;
  if (count >= LIMITS[role]) {
    throw new DomainError(
      "USER_LIMIT",
      `En fazla ${LIMITS[role]} ${role === "ADMIN" ? "yönetici" : "izleyici"} hesabı olabilir.`,
    );
  }
}

export async function addUser(
  store: GitStore,
  session: Session,
  input: { username: string; fullName: string; role: Role; password: string },
  now = new Date(),
): Promise<UserInfo> {
  validateUser(input);
  const keys = adminKeys(session);
  const id = await userIdFor(input.username);
  return editAuth(store, "Kullanıcı eklendi", async (auth) => {
    if (auth.users[id])
      throw new DomainError(
        "USERNAME_TAKEN",
        "Bu kullanıcı adı zaten kullanılıyor.",
      );
    await assertCapacity(auth, session, input.role);
    const at = now.toISOString();
    auth.users[id] = await buildEntry(
      keys,
      input,
      input.password,
      { createdAt: at, updatedAt: at },
      auth.kdf.iterations,
    );
    return {
      id,
      username: normalizeUsername(input.username),
      fullName: input.fullName.trim(),
      role: input.role,
      createdAt: at,
      updatedAt: at,
    };
  });
}

/** Ad ve rol şifreli kayıtta durduğu için her düzenlemede yeni şifre belirlenir. */
export async function updateUser(
  store: GitStore,
  session: Session,
  id: string,
  input: { fullName: string; role: Role; password: string },
  now = new Date(),
): Promise<UserInfo> {
  const keys = adminKeys(session);
  if (id === session.id)
    throw new DomainError(
      "SELF_EDIT",
      "Kendi hesabınızı buradan düzenleyemezsiniz; şifrenizi “Şifre Değiştir” bölümünden değiştirin.",
    );
  return editAuth(store, "Kullanıcı güncellendi", async (auth) => {
    const user = (await listUsers(auth, session)).find((u) => u.id === id);
    if (!user) throw new DomainError("NOT_FOUND", "Kullanıcı bulunamadı.");
    validateUser({
      username: user.username,
      fullName: input.fullName,
      password: input.password,
    });
    if (input.role !== user.role)
      await assertCapacity(auth, session, input.role, id);
    const updatedAt = now.toISOString();
    auth.users[id] = await buildEntry(
      keys,
      { ...user, fullName: input.fullName, role: input.role },
      input.password,
      { createdAt: user.createdAt, updatedAt },
      auth.kdf.iterations,
    );
    return {
      ...user,
      fullName: input.fullName.trim(),
      role: input.role,
      updatedAt,
    };
  });
}

export async function removeUser(
  store: GitStore,
  session: Session,
  id: string,
): Promise<UserInfo> {
  adminKeys(session);
  if (id === session.id)
    throw new DomainError("SELF_REMOVE", "Kendi hesabınızı kaldıramazsınız.");
  return editAuth(store, "Kullanıcı kaldırıldı", async (auth) => {
    const user = (await listUsers(auth, session)).find((u) => u.id === id);
    if (!user) throw new DomainError("NOT_FOUND", "Kullanıcı bulunamadı.");
    delete auth.users[id];
    return user;
  });
}

/** Kendi şifresini değiştirir (yalnızca yöneticiler; izleyicinin yazma yetkisi yoktur). */
export async function changeOwnPassword(
  store: GitStore,
  session: Session,
  current: string,
  next: string,
  now = new Date(),
): Promise<Session> {
  const keys = adminKeys(session);
  validatePassword(next);
  return editAuth(store, "Şifre değiştirildi", async (auth) => {
    await unlock(auth, session.username, current).catch(() => {
      throw new DomainError("WRONG_PASSWORD", "Mevcut şifre hatalı.");
    });
    const me = (await listUsers(auth, session)).find(
      (u) => u.id === session.id,
    )!;
    const entry = await buildEntry(
      keys,
      me,
      next,
      { createdAt: me.createdAt, updatedAt: now.toISOString() },
      auth.kdf.iterations,
    );
    auth.users[session.id] = entry;
    return { ...session, fingerprint: entry.wrap.ct };
  });
}

/**
 * GitHub erişim anahtarlarını yeniler (süresi dolduğunda ya da birinin erişimi kesilmek
 * istendiğinde). Yazma yeni anahtarla yapılır; eski anahtarın süresi dolmuş olabilir.
 */
export async function rotateTokens(
  newWriteStore: GitStore,
  session: Session,
  tokens: { readToken: string; writeToken: string },
): Promise<Session> {
  const keys = adminKeys(session);
  return editAuth(
    newWriteStore,
    "Erişim anahtarları yenilendi",
    async (auth) => {
      auth.tokens = {
        read: await seal(await importKey(keys.kRead), tokens.readToken.trim()),
        write: await seal(
          await importKey(keys.kWrite),
          tokens.writeToken.trim(),
        ),
      };
      return {
        ...session,
        ...(await openTokens(auth, keys.kRead, keys.kWrite)),
      };
    },
  );
}
