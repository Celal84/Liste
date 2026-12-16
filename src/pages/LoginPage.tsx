import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent, type ReactNode } from "react";
import { Button, ErrorBox, Field, Loading } from "../components/ui";
import { config } from "../config";
import {
  createAuthFile,
  fetchPublishedAuth,
  unlock,
  type AuthFile,
} from "../data/auth";
import { initializeData } from "../data/service";
import {
  checkTokens,
  refreshHead,
  storeFor,
  useSession,
} from "../data/session";
import { DomainError } from "../domain/model";

export function LoginPage() {
  const auth = useQuery({
    queryKey: ["published-auth"],
    queryFn: () => fetchPublishedAuth(),
    staleTime: 0,
    refetchOnMount: "always",
  });

  return (
    <div className="flex min-h-full items-center justify-center bg-brand-900 px-4 py-10">
      {auth.isLoading ? (
        <Shell>
          <Loading />
        </Shell>
      ) : auth.error ? (
        <Shell>
          <ErrorBox error={auth.error} />
          <Button className="w-full" onClick={() => void auth.refetch()}>
            Tekrar Dene
          </Button>
        </Shell>
      ) : auth.data ? (
        <LoginForm auth={auth.data} />
      ) : (
        <SetupForm />
      )}
    </div>
  );
}

function Shell({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <div
      className={`w-full space-y-4 rounded-2xl bg-white p-6 shadow-xl ${wide ? "max-w-xl" : "max-w-sm"}`}
    >
      {children}
    </div>
  );
}

function Title({ subtitle }: { subtitle: string }) {
  return (
    <div className="text-center">
      <h1 className="text-xl font-semibold text-brand-800">Şoför Sıra Takip</h1>
      <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
    </div>
  );
}

function LoginForm({ auth }: { auth: AuthFile }) {
  const { login, notice } = useSession();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      login(await unlock(auth, username, password));
      void refreshHead();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <Shell>
        <Title subtitle="Devam etmek için giriş yapın" />
        {notice && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {notice}
          </p>
        )}
        <Field label="Kullanıcı adı">
          <input
            className="input"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            autoFocus
            required
          />
        </Field>
        <Field label="Şifre">
          <input
            className="input"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </Field>
        <ErrorBox error={error} />
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? "Giriş yapılıyor…" : "Giriş Yap"}
        </Button>
        <p className="text-center text-sm text-slate-600">
          Şoför misiniz?{" "}
          <a href="#/pano" className="font-medium text-brand-600 underline">
            Sıra panosunu görün
          </a>{" "}
          (giriş gerekmez)
        </p>
      </Shell>
    </form>
  );
}

const TOKEN_URL = "https://github.com/settings/personal-access-tokens/new";

function SetupForm() {
  const login = useSession((s) => s.login);
  const [readToken, setReadToken] = useState("");
  const [writeToken, setWriteToken] = useState("");
  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [drivers, setDrivers] = useState("");
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const mismatch = repeat !== "" && repeat !== password;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      if (password !== repeat)
        throw new DomainError("MISMATCH", "Şifreler aynı değil.");
      setStep("Erişim anahtarları denetleniyor…");
      await checkTokens(readToken.trim(), writeToken.trim());
      const app = storeFor(writeToken.trim(), "app");
      const data = storeFor(writeToken.trim(), "data");
      const mainHead = await app.getHead(config.authBranch);
      if (mainHead && (await app.readJson(mainHead, config.authPath))) {
        throw new DomainError(
          "ALREADY_SETUP",
          "Kurulum zaten yapılmış. Site birkaç dakika içinde güncellenince giriş ekranı açılacak.",
        );
      }

      setStep("Şifreler hazırlanıyor…");
      const { auth, session } = await createAuthFile({
        readToken,
        writeToken,
        admin: { username, fullName, password },
      });

      setStep("Kayıt dalı oluşturuluyor…");
      if (!(await data.getHead(config.dataBranch))) {
        await initializeData(
          data,
          { username: session.username, fullName: session.fullName },
          drivers.split("\n"),
        );
      }

      setStep("Kullanıcı dosyası yayınlanıyor…");
      await app.transact(config.authBranch, async (tx) => {
        tx.setMessage("Kurulum: kullanıcı dosyası");
        tx.write(config.authPath, auth);
      });
      login(session);
      void refreshHead();
    } catch (err) {
      setError(err);
    } finally {
      setStep(null);
    }
  }

  return (
    <form onSubmit={submit} className="w-full max-w-xl">
      <Shell wide>
        <Title subtitle="İlk kurulum" />
        <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
          <p>
            GitHub’da iki erişim anahtarı (fine-grained token) oluşturun.
            Kayıtlar özel{" "}
            <strong>
              {config.dataOwner}/{config.dataRepo}
            </strong>{" "}
            deposunda, kullanıcı dosyası{" "}
            <strong>
              {config.owner}/{config.repo}
            </strong>{" "}
            deposunda tutulur:{" "}
            <a
              className="font-medium text-brand-600 underline"
              href={TOKEN_URL}
              target="_blank"
              rel="noreferrer"
            >
              yeni anahtar oluştur
            </a>
          </p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>
              <strong>Repository access:</strong> Only select repositories →{" "}
              <strong>{config.repo}</strong> ve{" "}
              <strong>{config.dataRepo}</strong> (ikisi birden)
            </li>
            <li>
              <strong>Okuma anahtarı:</strong> Permissions → Contents:{" "}
              <strong>Read-only</strong>
            </li>
            <li>
              <strong>Yazma anahtarı:</strong> Permissions → Contents:{" "}
              <strong>Read and write</strong>
            </li>
          </ol>
          <p className="text-xs text-slate-500">
            Anahtarlar yalnızca şifrelenmiş olarak saklanır; bu ekrandan başka
            hiçbir yere gönderilmez.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Okuma anahtarı">
            <input
              className="input font-mono"
              value={readToken}
              onChange={(e) => setReadToken(e.target.value)}
              placeholder="github_pat_…"
              autoComplete="off"
              required
            />
          </Field>
          <Field label="Yazma anahtarı">
            <input
              className="input font-mono"
              value={writeToken}
              onChange={(e) => setWriteToken(e.target.value)}
              placeholder="github_pat_…"
              autoComplete="off"
              required
            />
          </Field>
          <Field
            label="Yönetici kullanıcı adı"
            hint="Küçük harf, rakam, nokta, tire"
          >
            <input
              className="input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoCapitalize="none"
              autoComplete="off"
              required
            />
          </Field>
          <Field label="Ad soyad">
            <input
              className="input"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </Field>
          <Field label="Şifre">
            <input
              className="input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              required
            />
          </Field>
          <Field label="Şifre (tekrar)">
            <input
              className="input"
              type="password"
              value={repeat}
              onChange={(e) => setRepeat(e.target.value)}
              autoComplete="new-password"
              required
            />
          </Field>
        </div>
        <Field
          label="Şoförler (isteğe bağlı)"
          hint="Her satıra bir ad, sıra bu sırayla oluşur. Sonradan Şoförler sekmesinden de eklenebilir."
        >
          <textarea
            className="input"
            rows={3}
            value={drivers}
            onChange={(e) => setDrivers(e.target.value)}
            placeholder={"Ahmet Yılmaz\nMehmet Öztürk\nAli Kaya"}
          />
        </Field>
        {mismatch && (
          <p className="text-sm text-red-600">Şifreler aynı değil.</p>
        )}
        <ErrorBox error={error} />
        <Button
          type="submit"
          className="w-full"
          disabled={step !== null || mismatch}
        >
          {step ?? "Kurulumu Tamamla"}
        </Button>
      </Shell>
    </form>
  );
}
