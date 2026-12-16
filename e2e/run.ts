// Uçtan uca deneme: sahte GitHub sunucusu + gerçek tarayıcı (Playwright).
// İki ayrı tarayıcı bağlamı (yönetici ve izleyici) aynı anda açık; yöneticinin
// girdiği kayıtların izleyici ekranına yoklama ile geldiği doğrulanır.
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { startFakeServer } from "../tools/fake-server.ts";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright") as typeof import("playwright");

const PORT = 4011;
const OUT = "e2e/out";
mkdirSync(OUT, { recursive: true });
execSync("npx vite build --logLevel error", {
  stdio: "inherit",
  env: { ...process.env, VITE_GITHUB_API: `http://localhost:${PORT}/gh` },
});

const server = await startFakeServer(PORT);
const browser = await chromium.launch();
let step = "";
const t0 = Date.now();
const check = (name: string) => {
  step = name;
  console.log(`  ✓ ${name} (${((Date.now() - t0) / 1000).toFixed(1)} sn)`);
};

try {
  const adminCtx = await browser.newContext({ acceptDownloads: true });
  const admin = await adminCtx.newPage();
  admin.on("pageerror", (e) => console.error("Sayfa hatası:", e.message));
  await admin.goto(server.url);

  // 1) İlk kurulum
  await admin.getByText("İlk kurulum").waitFor();
  await admin.getByLabel("Okuma anahtarı").fill("oku-anahtari");
  await admin.getByLabel("Yazma anahtarı").fill("yaz-anahtari");
  await admin.getByLabel("Yönetici kullanıcı adı").fill("celal");
  await admin.getByLabel("Ad soyad").fill("Celal Yönetici");
  await admin.locator("input[type=password]").nth(0).fill("cok-gizli-sifre-1");
  await admin.locator("input[type=password]").nth(1).fill("cok-gizli-sifre-1");
  await admin
    .getByLabel("Şoförler (isteğe bağlı)")
    .fill("Ahmet Yılmaz\nMehmet Öztürk\nAli Kaya");
  await admin.getByRole("button", { name: "Kurulumu Tamamla" }).click();
  await admin
    .getByTestId("current-driver")
    .filter({ hasText: "Ahmet Yılmaz" })
    .waitFor({ timeout: 60_000 });
  if (!server.data.readFile("veri", "durum.json") || server.gh.refs.has("veri"))
    throw new Error("Kayıtlar özel depoya yazılmadı");
  const authText = server.gh.readFile("main", "public/auth.json")!;
  if (authText.includes("yaz-anahtari") || authText.includes("celal"))
    throw new Error("auth.json içinde açık bilgi var");
  check(
    "kurulum yapıldı, kayıtlar özel depoda; yayınlanan auth.json içinde açık anahtar/kullanıcı adı yok",
  );

  // 2) İzleyici ekle
  await admin.getByRole("link", { name: "Ayarlar" }).click();
  await admin.getByRole("button", { name: "Kullanıcı Ekle" }).click();
  const dlg = admin.getByRole("dialog");
  await dlg.getByLabel("Kullanıcı adı").fill("izleyici1");
  await dlg.getByLabel("Ad soyad").fill("Veli İzleyici");
  await dlg.locator("input[type=password]").fill("izleyici-sifresi-1");
  await dlg.getByRole("button", { name: "Kaydet" }).click();
  await admin.getByText("Veli İzleyici").waitFor();
  await admin.getByText("İzleyici 1 / 7").waitFor();
  check("izleyici kullanıcı eklendi (Yönetici 1/3 · İzleyici 1/7)");

  // 3) İzleyici girişi
  const viewerCtx = await browser.newContext();
  const viewer = await viewerCtx.newPage();
  await viewer.goto(server.url);
  await viewer.getByLabel("Kullanıcı adı").fill("izleyici1");
  await viewer.getByLabel("Şifre").fill("yanlis-sifre-123");
  await viewer.getByRole("button", { name: "Giriş Yap" }).click();
  await viewer.getByText("Kullanıcı adı veya şifre hatalı.").waitFor();
  await viewer.getByLabel("Şifre").fill("izleyici-sifresi-1");
  await viewer.getByRole("button", { name: "Giriş Yap" }).click();
  await viewer
    .getByTestId("current-driver")
    .filter({ hasText: "Ahmet Yılmaz" })
    .waitFor();
  if (await viewer.getByRole("button", { name: "Görev Ver" }).count())
    throw new Error("İzleyici Görev Ver düğmesini görüyor");
  check(
    "izleyici giriş yaptı; hatalı şifre reddedildi; düzenleme düğmeleri yok",
  );

  // 4) Görev ver → izleyicide eşitlenme
  await admin.getByRole("link", { name: "Ana Ekran" }).click();
  await admin.getByRole("button", { name: "Görev Ver" }).click();
  await admin.getByRole("button", { name: "Görevi Kaydet" }).click();
  await admin
    .getByTestId("current-driver")
    .filter({ hasText: "Mehmet Öztürk" })
    .waitFor();
  const syncStart = Date.now();
  await viewer
    .getByTestId("current-driver")
    .filter({ hasText: "Mehmet Öztürk" })
    .waitFor({ timeout: 15_000 });
  check(
    `görev verildi, sıra Mehmet'e geçti; izleyici ekranı ${((Date.now() - syncStart) / 1000).toFixed(1)} sn içinde eşitlendi`,
  );

  // 5) Eski ekrandan görev verme çakışması: iki yönetici sekmesi
  const admin2 = await adminCtx.newPage();
  await admin2.goto(server.url);
  await admin2
    .getByTestId("current-driver")
    .filter({ hasText: "Mehmet Öztürk" })
    .waitFor();
  await admin.getByRole("button", { name: "Görev Ver" }).click();
  await admin2.getByRole("button", { name: "Görev Ver" }).click();
  await Promise.all([
    admin.getByRole("button", { name: "Görevi Kaydet" }).click(),
    admin2.getByRole("button", { name: "Görevi Kaydet" }).click(),
  ]);
  await admin.waitForTimeout(1500);
  const year = new Date().getFullYear();
  const duties = JSON.parse(
    server.data.readFile("veri", `gorevler/${year}.json`)!,
  ) as { duties: unknown[] };
  if (duties.duties.length !== 2)
    throw new Error(
      `Çakışmada ${duties.duties.length} görev oluştu (2 bekleniyordu)`,
    );
  const conflictShown =
    (await admin.getByText("Sıra değişti:", { exact: false }).count()) +
    (await admin2.getByText("Sıra değişti:", { exact: false }).count());
  if (conflictShown !== 1)
    throw new Error("Çakışma uyarısı tek sekmede görünmedi");
  await admin.keyboard.press("Escape");
  await admin2.keyboard.press("Escape");
  await admin2.close();
  check(
    'aynı anda iki "Görev Ver": yalnızca biri kaydedildi, diğerine "sıra değişti" uyarısı',
  );

  // 5b) Görevden dönüş: görevdeki iki şoför "Döndü ✓" ile sıraya geri girer
  await admin.reload();
  await admin
    .getByTestId("current-driver")
    .filter({ hasText: "Ali Kaya" })
    .waitFor();
  if (
    (await viewer.getByRole("button", { name: /görevden döndü/ }).count()) !== 0
  )
    throw new Error("İzleyici Döndü düğmesini görüyor");
  for (let i = 0; i < 2; i++) {
    const btn = admin.getByRole("button", { name: /görevden döndü/ });
    await btn.first().waitFor();
    const n = await btn.count();
    await btn.first().click();
    await admin.waitForFunction(
      (k) =>
        document.querySelectorAll("button").length > 0 &&
        [...document.querySelectorAll("button")].filter((b) =>
          (b.getAttribute("aria-label") ?? "").includes("görevden döndü"),
        ).length < k,
      n,
    );
  }
  const st = JSON.parse(server.data.readFile("veri", "durum.json")!) as {
    rotation: { onDuty?: unknown[] };
  };
  if ((st.rotation.onDuty ?? []).length !== 0)
    throw new Error("Dönüşten sonra görevde şoför kaldı");
  check(
    'görevden dönen şoförler "Döndü ✓" ile sıraya geri girdi (izleyicide düğme yok)',
  );

  // 6) İzin: Ali bugün izinli → sıradan çıkar; çakışan izin reddedilir
  await admin.reload();
  await admin
    .getByTestId("current-driver")
    .filter({ hasText: "Ali Kaya" })
    .waitFor();
  await admin.getByRole("link", { name: "İzinler" }).click();
  await admin.getByRole("button", { name: "İzin / Rapor Ekle" }).click();
  let d = admin.getByRole("dialog");
  await d.getByLabel("Şoför").selectOption({ label: "Ali Kaya" });
  await d.getByRole("button", { name: "Kaydet" }).click();
  await d.waitFor({ state: "detached" });
  await admin.getByRole("button", { name: "İzin / Rapor Ekle" }).click();
  d = admin.getByRole("dialog");
  await d.getByLabel("Şoför").selectOption({ label: "Ali Kaya" });
  await d.getByLabel("Tür").selectOption("SICK");
  await d.getByRole("button", { name: "Kaydet" }).click();
  await d.getByText("tarihlerinde zaten", { exact: false }).waitFor();
  await d.getByRole("button", { name: "Vazgeç" }).click();
  await admin.getByRole("link", { name: "Ana Ekran" }).click();
  await admin
    .getByTestId("current-driver")
    .filter({ hasText: "Ahmet Yılmaz" })
    .waitFor();
  await viewer
    .getByTestId("current-driver")
    .filter({ hasText: "Ahmet Yılmaz" })
    .waitFor({ timeout: 15_000 });
  check(
    "izinli şoför sıradan çıktı (sıra Ahmet'e atladı), çakışan izin reddedildi, izleyici eşitlendi",
  );

  // 6b) Şoför panosu: giriş yapmadan, ayrı bir tarayıcıda
  const panoCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  });
  const pano = await panoCtx.newPage();
  await pano.goto(`${server.url}/#/pano`);
  await pano
    .getByTestId("pano-current")
    .filter({ hasText: "Ahmet Yılmaz" })
    .waitFor({ timeout: 30_000 });
  await pano.getByText("İzinde").waitFor();
  const panoText = (await pano.textContent("body")) ?? "";
  if (/Raporlu|Havalimanı|Celal Yönetici/.test(panoText))
    throw new Error("Panoda gizli bilgi görünüyor");
  if (server.gh.refs.has("veri") || !server.gh.readFile("pano", "pano.json"))
    throw new Error("Pano yanlış yere yazıldı");
  if (
    (await pano.getByRole("link").count()) ||
    (await pano.getByRole("textbox").count())
  )
    throw new Error("Panoda giriş bağlantısı veya kutusu var");
  check(
    'şoför panosu girişsiz açıldı; izinli şoför "İzinde", not/rapor/yönetici adı yok',
  );

  // 7) Manuel sıra değişikliği (neden zorunlu)
  await admin.getByRole("button", { name: "Sırayı Değiştir" }).click();
  d = admin.getByRole("dialog");
  await d
    .getByLabel("Sıra bu şoföre geçsin")
    .selectOption({ label: "Mehmet Öztürk" });
  await d.getByLabel("Neden (zorunlu)").fill("Ahmet araç bakımda");
  await d.getByRole("button", { name: "Sırayı Değiştir" }).click();
  await admin
    .getByTestId("current-driver")
    .filter({ hasText: "Mehmet Öztürk" })
    .waitFor();
  const panoStart = Date.now();
  await pano
    .getByTestId("pano-current")
    .filter({ hasText: "Mehmet Öztürk" })
    .waitFor({ timeout: 30_000 });
  await pano.screenshot({ path: `${OUT}/pano-telefon.png`, fullPage: true });
  check(
    `sıra elle Mehmet'e alındı (nedenli); pano ${((Date.now() - panoStart) / 1000).toFixed(1)} sn içinde güncellendi`,
  );

  // 8) Görev iptali + işlem kaydı
  await admin.getByRole("link", { name: "Geçmiş" }).click();
  await admin.getByRole("button", { name: "İptal Et" }).first().click();
  d = admin.getByRole("dialog");
  await d.getByLabel("İptal nedeni (zorunlu)").fill("Yanlış kayıt");
  await d.getByRole("button", { name: "Görevi İptal Et" }).click();
  await d.waitFor({ state: "detached" });
  await admin
    .getByRole("cell")
    .getByText("İptal", { exact: true })
    .first()
    .waitFor();
  check('görev iptal edildi (silinmedi, "İptal" olarak işaretli)');

  // 9) Raporlar: CSV ve PDF indirme
  await admin.getByRole("link", { name: "Geçmiş ve Rapor" }).click();
  await admin.getByRole("button", { name: "Rapor", exact: true }).click();
  const [csv] = await Promise.all([
    admin.waitForEvent("download"),
    admin.getByRole("button", { name: /CSV/ }).click(),
  ]);
  await csv.saveAs(`${OUT}/rapor.csv`);
  const csvText = readFileSync(`${OUT}/rapor.csv`, "utf8");
  if (!csvText.includes("Mehmet Öztürk"))
    throw new Error("CSV içeriği beklenen gibi değil");
  const [pdf] = await Promise.all([
    admin.waitForEvent("download"),
    admin.getByRole("button", { name: /PDF/ }).click(),
  ]);
  await pdf.saveAs(`${OUT}/rapor.pdf`);
  if (
    !readFileSync(`${OUT}/rapor.pdf`)
      .subarray(0, 5)
      .toString()
      .startsWith("%PDF")
  )
    throw new Error("PDF geçersiz");
  check(
    `CSV (${csv.suggestedFilename()}) ve PDF (${pdf.suggestedFilename()}) indirildi`,
  );

  // 10) Kullanıcı kaldırma → izleyici oturumu kapanır
  await admin.getByRole("link", { name: "Ayarlar" }).click();
  await admin.getByRole("button", { name: "Kaldır" }).click();
  await admin
    .getByRole("dialog")
    .getByRole("button", { name: "Kaldır" })
    .click();
  await admin.getByRole("dialog").waitFor({ state: "detached" });
  await admin.getByText("Veli İzleyici").waitFor({ state: "detached" });
  await viewer
    .getByText("Hesabınızda değişiklik yapıldı", { exact: false })
    .waitFor({ timeout: 75_000 });
  check("izleyici kaldırıldı; açık oturumu kendiliğinden kapandı");

  // 11) Ekran görüntüleri (masaüstü ve telefon)
  await admin.getByRole("link", { name: "Ana Ekran" }).click();
  await admin.getByTestId("current-driver").waitFor();
  await admin.screenshot({
    path: `${OUT}/ana-ekran-masaustu.png`,
    fullPage: true,
  });
  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    storageState: await adminCtx.storageState(),
  });
  const p = await phone.newPage();
  await p.goto(server.url);
  await p.getByTestId("current-driver").waitFor();
  await p.screenshot({ path: `${OUT}/ana-ekran-telefon.png`, fullPage: true });
  check("ekran görüntüleri alındı");

  console.log(
    `\nUçtan uca deneme başarılı: ${server.gh.commits.size + server.data.commits.size} commit, ${((Date.now() - t0) / 1000).toFixed(1)} sn`,
  );
} catch (e) {
  console.error(`\n✗ Başarısız (son geçen adım: ${step || "—"})`, e);
  process.exitCode = 1;
} finally {
  await browser.close();
  await server.close();
}
