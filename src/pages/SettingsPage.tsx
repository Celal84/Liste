import { useState, type FormEvent, type ReactNode } from "react";
import {
  Badge,
  Button,
  Card,
  ErrorBox,
  Field,
  Loading,
  Modal,
  PageHeader,
} from "../components/ui";
import { config } from "../config";
import { LIMITS, PASSWORD_MIN, type UserInfo } from "../data/auth";
import { useIsAdmin, useSession, useSync } from "../data/session";
import { ROLE_LABEL } from "../domain/labels";
import type { Role } from "../domain/model";
import {
  useResetHistory,
  useChangePassword,
  useCreateUser,
  useRemoveUser,
  useRotateTokens,
  useUpdateUser,
  useUsers,
} from "../hooks/queries";
import { formatDateTime } from "../lib/time";

const PUBLISH_NOTE =
  "Değişiklik sitenin yeniden yayınlanmasından sonra (genellikle 1–2 dakika) giriş ekranında geçerli olur.";

export function SettingsPage() {
  const isAdmin = useIsAdmin();
  return (
    <div className="space-y-4">
      <PageHeader title="Ayarlar" />
      <PanoCard />
      {isAdmin && <UsersCard />}
      {isAdmin ? (
        <Section title="Şifremi değiştir">
          <PasswordCard />
        </Section>
      ) : (
        <ViewerPasswordNote />
      )}
      {isAdmin && (
        <Section
          title="İstatistikleri sıfırla"
          subtitle="Görev geçmişini ve sayaçları temizler"
        >
          <ResetHistory />
        </Section>
      )}
      <Section
        title="Gelişmiş"
        subtitle="GitHub anahtarları ve bağlantı durumu"
      >
        <div className="space-y-4">
          {isAdmin && <TokensCard />}
          <ConnectionCard />
        </div>
      </Section>
    </div>
  );
}

function Section({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <details className="group rounded-xl border border-slate-200 bg-white shadow-sm">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3">
        <span>
          <span className="text-sm font-semibold text-slate-900">{title}</span>
          {subtitle && (
            <span className="block text-sm text-slate-500 sm:ml-2 sm:inline">
              {subtitle}
            </span>
          )}
        </span>
        <span
          aria-hidden
          className="text-slate-400 transition group-open:rotate-90"
        >
          ›
        </span>
      </summary>
      <div className="border-t border-slate-200 p-4">{children}</div>
    </details>
  );
}

function ResetHistory() {
  const reset = useResetHistory();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const close = () => {
    setOpen(false);
    setConfirm("");
    reset.reset();
  };
  return (
    <div className="space-y-3 text-sm text-slate-600">
      <p>
        <strong className="text-slate-900">Silinir:</strong> tüm görev
        kayıtları, işlem kayıtları ve bitmiş izinler. Raporlardaki sayılar
        sıfırdan başlar.
      </p>
      <p>
        <strong className="text-slate-900">Korunur:</strong> şoförler ve
        sıradaki şoför, süren/ileri tarihli izinler, kullanıcılar, şifreler ve
        GitHub ayarları.
      </p>
      {done && <p className="text-emerald-700">{done}</p>}
      <Button variant="danger" onClick={() => setOpen(true)}>
        Geçmişi Sıfırla
      </Button>
      {open && (
        <Modal
          title="Geçmişi Sıfırla"
          onClose={close}
          footer={
            <>
              <Button variant="secondary" onClick={close}>
                Vazgeç
              </Button>
              <Button
                variant="danger"
                disabled={
                  reset.isPending ||
                  confirm.trim().toLocaleUpperCase("tr-TR") !== "SIFIRLA"
                }
                onClick={() =>
                  reset.mutate(
                    { confirm },
                    {
                      onSuccess: (r) => {
                        setDone(
                          `Geçmiş sıfırlandı: ${r.duties} görev ve ${r.leaves} eski izin kaydı temizlendi.`,
                        );
                        close();
                      },
                    },
                  )
                }
              >
                {reset.isPending ? "Sıfırlanıyor…" : "Kalıcı Olarak Sıfırla"}
              </Button>
            </>
          }
        >
          <p className="text-sm text-slate-600">
            Bu işlem tüm görev geçmişini ve istatistikleri temizler. Şoförler,
            sıra ve kullanıcılar etkilenmez.
          </p>
          <Field label="Onaylamak için SIFIRLA yazın">
            <input
              className="input"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="off"
              autoFocus
            />
          </Field>
          <ErrorBox error={reset.error} />
        </Modal>
      )}
    </div>
  );
}

function PanoCard() {
  const url = `${location.origin}${location.pathname}#/pano`;
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* pano erişimi yoksa adres zaten görünür */
    }
  };
  return (
    <Card className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <h2 className="text-sm font-semibold text-slate-900">
          Şoför sıra panosu
        </h2>
        <p className="text-sm text-slate-500">
          Şoförler bu adresten giriş yapmadan sırayı görür.
        </p>
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="mt-1 block truncate text-sm text-brand-700 hover:underline"
        >
          {url}
        </a>
      </div>
      <Button variant="secondary" onClick={copy}>
        {copied ? "Kopyalandı ✓" : "Bağlantıyı Kopyala"}
      </Button>
    </Card>
  );
}

function ViewerPasswordNote() {
  return (
    <Card className="px-4 py-3 text-sm text-slate-600">
      Şifrenizi değiştirmek ya da unuttuğunuz şifreyi yenilemek için bir
      yöneticiye başvurun.
    </Card>
  );
}

function PasswordCard() {
  const change = useChangePassword();
  const [currentPassword, setCurrent] = useState("");
  const [newPassword, setNew] = useState("");
  const [repeat, setRepeat] = useState("");
  const [done, setDone] = useState(false);
  const mismatch = repeat !== "" && repeat !== newPassword;

  function submit(e: FormEvent) {
    e.preventDefault();
    setDone(false);
    change.mutate(
      { currentPassword, newPassword },
      {
        onSuccess: () => {
          setDone(true);
          setCurrent("");
          setNew("");
          setRepeat("");
        },
      },
    );
  }

  return (
    <>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-3">
        <Field label="Mevcut şifre">
          <input
            className="input"
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrent(e.target.value)}
            required
          />
        </Field>
        <Field label="Yeni şifre">
          <input
            className="input"
            type="password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNew(e.target.value)}
            required
          />
        </Field>
        <Field label="Yeni şifre (tekrar)">
          <input
            className="input"
            type="password"
            autoComplete="new-password"
            value={repeat}
            onChange={(e) => setRepeat(e.target.value)}
            required
          />
        </Field>
        <div className="space-y-2 sm:col-span-3">
          {mismatch && (
            <p className="text-sm text-red-600">Yeni şifreler aynı değil.</p>
          )}
          <ErrorBox error={change.error} />
          {done && (
            <p className="text-sm text-emerald-700">
              Şifreniz değiştirildi. {PUBLISH_NOTE}
            </p>
          )}
          <Button
            type="submit"
            disabled={
              change.isPending || mismatch || newPassword.length < PASSWORD_MIN
            }
          >
            {change.isPending ? "Kaydediliyor…" : "Şifreyi Değiştir"}
          </Button>
        </div>
      </form>
    </>
  );
}

function UsersCard() {
  const me = useSession((s) => s.session);
  const users = useUsers(true);
  const [editing, setEditing] = useState<UserInfo | "new" | null>(null);
  const [removing, setRemoving] = useState<UserInfo | null>(null);
  const items = users.data ?? [];
  const count = (role: Role) => items.filter((u) => u.role === role).length;

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Kullanıcılar</h2>
          {users.data && (
            <p className="text-xs text-slate-500">
              Yönetici {count("ADMIN")} / {LIMITS.ADMIN} · İzleyici{" "}
              {count("VIEWER")} / {LIMITS.VIEWER}
            </p>
          )}
        </div>
        <Button size="sm" onClick={() => setEditing("new")}>
          Kullanıcı Ekle
        </Button>
      </div>
      {users.isLoading ? (
        <Loading />
      ) : users.error ? (
        <div className="p-4">
          <ErrorBox error={users.error} />
        </div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {items.map((u) => (
            <li
              key={u.id}
              className="flex flex-wrap items-center gap-3 px-4 py-3"
            >
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-slate-900">
                  {u.fullName}{" "}
                  {u.id === me?.id && (
                    <span className="font-normal text-slate-400">(siz)</span>
                  )}
                </div>
                <div className="text-xs text-slate-500">{u.username}</div>
              </div>
              <Badge tone={u.role === "ADMIN" ? "blue" : "slate"}>
                {ROLE_LABEL[u.role]}
              </Badge>
              {u.id !== me?.id && (
                <span className="flex gap-1.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setEditing(u)}
                  >
                    Düzenle
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setRemoving(u)}
                  >
                    Kaldır
                  </Button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="border-t border-slate-200 px-4 py-2.5 text-xs text-slate-500">
        {PUBLISH_NOTE}
      </p>
      {editing && (
        <UserModal
          user={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
      {removing && (
        <RemoveUserModal user={removing} onClose={() => setRemoving(null)} />
      )}
    </Card>
  );
}

function UserModal({
  user,
  onClose,
}: {
  user: UserInfo | null;
  onClose: () => void;
}) {
  const create = useCreateUser();
  const update = useUpdateUser();
  const mutation = user ? update : create;
  const [username, setUsername] = useState(user?.username ?? "");
  const [fullName, setFullName] = useState(user?.fullName ?? "");
  const [role, setRole] = useState<Role>(user?.role ?? "VIEWER");
  const [password, setPassword] = useState("");
  const valid =
    fullName.trim().length >= 2 &&
    password.length >= PASSWORD_MIN &&
    (user || username.trim().length >= 3);

  const submit = () => {
    if (user)
      update.mutate(
        { id: user.id, fullName, role, password },
        { onSuccess: onClose },
      );
    else
      create.mutate(
        { username: username.trim(), fullName, role, password },
        { onSuccess: onClose },
      );
  };

  return (
    <Modal
      title={user ? "Kullanıcıyı Düzenle" : "Kullanıcı Ekle"}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Vazgeç
          </Button>
          <Button onClick={submit} disabled={!valid || mutation.isPending}>
            {mutation.isPending ? "Kaydediliyor…" : "Kaydet"}
          </Button>
        </>
      }
    >
      <Field
        label="Kullanıcı adı"
        hint={
          user
            ? "Kullanıcı adı değiştirilemez."
            : "Küçük harf, rakam, nokta, tire"
        }
      >
        <input
          className="input"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          disabled={!!user}
          autoCapitalize="none"
          autoComplete="off"
        />
      </Field>
      <Field label="Ad soyad">
        <input
          className="input"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          maxLength={100}
        />
      </Field>
      <Field label="Rol" hint="Yönetici bilgi girer; izleyici yalnızca görür.">
        <select
          className="input"
          value={role}
          onChange={(e) => setRole(e.target.value as Role)}
        >
          <option value="VIEWER">İzleyici</option>
          <option value="ADMIN">Yönetici</option>
        </select>
      </Field>
      <Field
        label={user ? "Yeni şifre" : "Şifre"}
        hint={
          user
            ? "Bilgiler şifreyle birlikte saklandığı için düzenlemede yeni şifre belirlenir."
            : undefined
        }
      >
        <input
          className="input"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
        />
      </Field>
      <ErrorBox error={mutation.error} />
    </Modal>
  );
}

function RemoveUserModal({
  user,
  onClose,
}: {
  user: UserInfo;
  onClose: () => void;
}) {
  const remove = useRemoveUser();
  return (
    <Modal
      title="Kullanıcıyı Kaldır"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Vazgeç
          </Button>
          <Button
            variant="danger"
            disabled={remove.isPending}
            onClick={() => remove.mutate(user.id, { onSuccess: onClose })}
          >
            Kaldır
          </Button>
        </>
      }
    >
      <p className="text-sm text-slate-600">
        <strong className="text-slate-900">{user.fullName}</strong> (
        {user.username}) artık giriş yapamayacak; açık oturumu en geç bir dakika
        içinde kapanır. Kişinin erişimini kesin olarak kesmek için ardından
        erişim anahtarlarını da yenileyin.
      </p>
      <ErrorBox error={remove.error} />
    </Modal>
  );
}

function TokensCard() {
  const rotate = useRotateTokens();
  const [readToken, setReadToken] = useState("");
  const [writeToken, setWriteToken] = useState("");
  const [done, setDone] = useState(false);

  function submit(e: FormEvent) {
    e.preventDefault();
    setDone(false);
    rotate.mutate(
      { readToken, writeToken },
      {
        onSuccess: () => {
          setDone(true);
          setReadToken("");
          setWriteToken("");
        },
      },
    );
  }

  return (
    <Card>
      <h2 className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">
        GitHub Erişim Anahtarları
      </h2>
      <form onSubmit={submit} className="space-y-3 p-4">
        <p className="text-sm text-slate-600">
          Anahtarların süresi dolduğunda ya da birinin erişimini kesmek
          istediğinizde GitHub’da yeni anahtar oluşturup buraya girin. Kullanıcı
          şifreleri değişmez; açık oturumlar yeni anahtarı kendiliğinden alır.
          Ardından eski anahtarları GitHub’da silin.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Yeni okuma anahtarı" hint="Contents: Read-only">
            <input
              className="input font-mono"
              value={readToken}
              onChange={(e) => setReadToken(e.target.value)}
              placeholder="github_pat_…"
              autoComplete="off"
              required
            />
          </Field>
          <Field label="Yeni yazma anahtarı" hint="Contents: Read and write">
            <input
              className="input font-mono"
              value={writeToken}
              onChange={(e) => setWriteToken(e.target.value)}
              placeholder="github_pat_…"
              autoComplete="off"
              required
            />
          </Field>
        </div>
        <ErrorBox error={rotate.error} />
        {done && (
          <p className="text-sm text-emerald-700">
            Anahtarlar yenilendi. {PUBLISH_NOTE}
          </p>
        )}
        <Button
          type="submit"
          variant="secondary"
          disabled={rotate.isPending || !readToken || !writeToken}
        >
          {rotate.isPending ? "Kaydediliyor…" : "Anahtarları Yenile"}
        </Button>
      </form>
    </Card>
  );
}

function ConnectionCard() {
  const { head, lastSync } = useSync();
  const panoUrl = `${window.location.origin}${window.location.pathname}#/pano`;
  return (
    <Card>
      <h2 className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">
        Bağlantı
      </h2>
      <dl className="grid gap-x-4 gap-y-1.5 p-4 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-slate-500">Kayıt deposu</dt>
        <dd>
          <a
            className="text-brand-600 underline"
            href={`https://github.com/${config.dataOwner}/${config.dataRepo}/commits/${config.dataBranch}`}
            target="_blank"
            rel="noreferrer"
          >
            {config.dataOwner}/{config.dataRepo}
          </a>{" "}
          · kayıt dalı{" "}
          <code className="rounded bg-slate-100 px-1 text-xs">
            {config.dataBranch}
          </code>
        </dd>
        <dt className="text-slate-500">Şoför panosu</dt>
        <dd>
          <a
            className="text-brand-600 underline"
            href={panoUrl}
            target="_blank"
            rel="noreferrer"
          >
            {panoUrl}
          </a>
          <div className="text-xs text-slate-500">
            Giriş gerektirmez; adresi şoförlerle paylaşın. Telefon, not ve
            izin/rapor ayrımı gösterilmez.
          </div>
        </dd>
        <dt className="text-slate-500">Son sürüm</dt>
        <dd className="font-mono text-xs">{head?.slice(0, 10) ?? "—"}</dd>
        <dt className="text-slate-500">Son kontrol</dt>
        <dd>{lastSync ? formatDateTime(new Date(lastSync)) : "—"}</dd>
      </dl>
    </Card>
  );
}
