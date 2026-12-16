import { describe, expect, it } from "vitest";
import { config } from "../config";
import { serialize } from "../github/store";
import { fakeRepo } from "../test/helpers";
import * as auth from "./auth";

const PW = "cok-gizli-sifre-1";
const ITER = 1_000; // testlerde hız için; gerçekte 600.000

async function setupAuth() {
  const repo = fakeRepo();
  const { auth: file, session } = await auth.createAuthFile({
    readToken: "oku-anahtari",
    writeToken: "yaz-anahtari",
    admin: { username: "Yonetici", fullName: "Yönetici Bir", password: PW },
    iterations: ITER,
  });
  // Kurulum ekranının yaptığı gibi dosyayı ana dala yaz.
  await repo.write.transact(config.authBranch, async (tx) =>
    tx.write(config.authPath, file),
  );
  const published = () =>
    JSON.parse(repo.gh.readFile("main", config.authPath)!) as auth.AuthFile;
  return { ...repo, session, published };
}

describe("giriş ve şifreleme", () => {
  it("yönetici şifresiyle her iki erişim anahtarını açar", async () => {
    const { published } = await setupAuth();
    const s = await auth.unlock(published(), "yonetici", PW);
    expect(s).toMatchObject({
      username: "yonetici",
      fullName: "Yönetici Bir",
      role: "ADMIN",
      readToken: "oku-anahtari",
      writeToken: "yaz-anahtari",
    });
  });

  it("yayınlanan dosyada anahtar, kullanıcı adı ya da ad açıkta durmaz", async () => {
    const { gh } = await setupAuth();
    const raw = gh.readFile("main", config.authPath)!;
    for (const secret of [
      "oku-anahtari",
      "yaz-anahtari",
      "yonetici",
      "Yönetici",
      PW,
    ])
      expect(raw).not.toContain(secret);
  });

  it("yanlış şifre ve bilinmeyen kullanıcı aynı mesajı alır", async () => {
    const { published } = await setupAuth();
    await expect(
      auth.unlock(published(), "yonetici", "yanlis-sifre-123"),
    ).rejects.toMatchObject({
      code: "BAD_LOGIN",
      message: "Kullanıcı adı veya şifre hatalı.",
    });
    await expect(auth.unlock(published(), "kimse", PW)).rejects.toMatchObject({
      code: "BAD_LOGIN",
    });
  });

  it("izleyici yalnızca okuma anahtarını açabilir", async () => {
    const { write, session, published } = await setupAuth();
    await auth.addUser(write, session, {
      username: "izleyici1",
      fullName: "Ayşe Demir",
      role: "VIEWER",
      password: "izleyici-sifre-1",
    });
    const v = await auth.unlock(published(), "izleyici1", "izleyici-sifre-1");
    expect(v).toMatchObject({
      role: "VIEWER",
      readToken: "oku-anahtari",
      writeToken: null,
      kWrite: null,
    });
    await expect(auth.listUsers(published(), v)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("kısa şifre ve geçersiz kullanıcı adı reddedilir", async () => {
    const { write, session } = await setupAuth();
    await expect(
      auth.addUser(write, session, {
        username: "ali",
        fullName: "Ali",
        role: "VIEWER",
        password: "",
      }),
    ).rejects.toMatchObject({ code: "WEAK_PASSWORD" });
    await expect(
      auth.addUser(write, session, {
        username: "a b",
        fullName: "Ali",
        role: "VIEWER",
        password: "yeterince-uzun-1",
      }),
    ).rejects.toMatchObject({ code: "BAD_USERNAME" });
  });

  it("en fazla 3 yönetici ve 7 izleyici olabilir; kullanıcı adı tekildir", async () => {
    const { write, session } = await setupAuth();
    const add = (username: string, role: "ADMIN" | "VIEWER") =>
      auth.addUser(write, session, {
        username,
        fullName: "Deneme Kişi",
        role,
        password: "yeterince-uzun-1",
      });
    await add("yon2", "ADMIN");
    await add("yon3", "ADMIN");
    await expect(add("yon4", "ADMIN")).rejects.toMatchObject({
      code: "USER_LIMIT",
    });
    for (let i = 1; i <= 7; i++) await add(`izl${i}`, "VIEWER");
    await expect(add("izl8", "VIEWER")).rejects.toMatchObject({
      code: "USER_LIMIT",
    });
    await expect(add("YON2", "VIEWER")).rejects.toMatchObject({
      code: "USERNAME_TAKEN",
    });
  });

  it("yönetici kullanıcıları listeler, düzenler ve kaldırır; kaldırılanın oturumu kapanır", async () => {
    const { write, session, published } = await setupAuth();
    const u = await auth.addUser(write, session, {
      username: "izleyici1",
      fullName: "Ayşe Demir",
      role: "VIEWER",
      password: "izleyici-sifre-1",
    });
    const viewer = await auth.unlock(
      published(),
      "izleyici1",
      "izleyici-sifre-1",
    );
    expect(
      (await auth.listUsers(published(), session)).map((x) => x.fullName),
    ).toEqual(["Yönetici Bir", "Ayşe Demir"]);

    await auth.updateUser(write, session, u.id, {
      fullName: "Ayşe Yıldız",
      role: "ADMIN",
      password: "yeni-sifre-12345",
    });
    expect(await auth.refreshSession(published(), viewer)).toBe("revoked"); // şifre değişti
    const promoted = await auth.unlock(
      published(),
      "izleyici1",
      "yeni-sifre-12345",
    );
    expect(promoted).toMatchObject({
      role: "ADMIN",
      fullName: "Ayşe Yıldız",
      writeToken: "yaz-anahtari",
    });

    await auth.removeUser(write, session, u.id);
    expect(await auth.refreshSession(published(), promoted)).toBe("revoked");
    await expect(
      auth.unlock(published(), "izleyici1", "yeni-sifre-12345"),
    ).rejects.toMatchObject({ code: "BAD_LOGIN" });
    await expect(
      auth.removeUser(write, session, session.id),
    ).rejects.toMatchObject({ code: "SELF_REMOVE" });
  });

  it("yönetici kendi şifresini değiştirir", async () => {
    const { write, session, published } = await setupAuth();
    await expect(
      auth.changeOwnPassword(write, session, "yanlis", "yepyeni-sifre-99"),
    ).rejects.toMatchObject({ code: "WRONG_PASSWORD" });
    const next = await auth.changeOwnPassword(
      write,
      session,
      PW,
      "yepyeni-sifre-99",
    );
    expect(await auth.refreshSession(published(), next)).toBe(next);
    await expect(
      auth.unlock(published(), "yonetici", PW),
    ).rejects.toMatchObject({ code: "BAD_LOGIN" });
    await auth.unlock(published(), "yonetici", "yepyeni-sifre-99");
  });

  it("erişim anahtarları yenilenince şifreler değişmez, açık oturumlar yeni anahtarı alır", async () => {
    const { gh, write, storeFor, session, published } = await setupAuth();
    await auth.addUser(write, session, {
      username: "izleyici1",
      fullName: "Ayşe Demir",
      role: "VIEWER",
      password: "izleyici-sifre-1",
    });
    const viewer = await auth.unlock(
      published(),
      "izleyici1",
      "izleyici-sifre-1",
    );
    // Yönetici GitHub'da yeni anahtarlar üretti; eskiler artık geçersiz.
    (gh as unknown as { tokens: Record<string, string> }).tokens = {
      "yeni-oku": "read",
      "yeni-yaz": "write",
    };
    const s2 = await auth.rotateTokens(storeFor("yeni-yaz"), session, {
      readToken: "yeni-oku",
      writeToken: "yeni-yaz",
    });
    expect(s2).toMatchObject({ readToken: "yeni-oku", writeToken: "yeni-yaz" });
    const refreshed = await auth.refreshSession(published(), viewer);
    expect(refreshed).toMatchObject({
      readToken: "yeni-oku",
      writeToken: null,
    });
    expect(
      await auth.unlock(published(), "izleyici1", "izleyici-sifre-1"),
    ).toMatchObject({ readToken: "yeni-oku" });
  });

  it("yayınlanmış dosyayı okur; kurulum yoksa null döner", async () => {
    const { published } = await setupAuth();
    const file = published();
    const ok = await auth.fetchPublishedAuth(
      (async () =>
        new Response(serialize(file), { status: 200 })) as typeof fetch,
      "./auth.json",
    );
    expect(ok?.version).toBe(1);
    const missing = await auth.fetchPublishedAuth(
      (async () =>
        new Response("<html>404</html>", { status: 404 })) as typeof fetch,
      "./auth.json",
    );
    expect(missing).toBeNull();
  });
});
