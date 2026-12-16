import { useState, type FormEvent } from 'react';
import { Badge, Button, Card, ErrorBox, Field, Loading, Modal, PageHeader } from '../components/ui';
import { useChangePassword, useCreateUser, useUpdateUser, useUsers } from '../hooks/queries';
import { apiBase } from '../lib/api';
import { ROLE_LABEL } from '../lib/format';
import type { Role, User } from '../lib/types';
import { useAuth, useIsAdmin } from '../store/auth';

export function SettingsPage() {
  const isAdmin = useIsAdmin();
  return (
    <div className="space-y-4">
      <PageHeader title="Ayarlar" />
      <PasswordCard />
      {isAdmin && <UsersCard />}
      <ServerCard />
    </div>
  );
}

function PasswordCard() {
  const change = useChangePassword();
  const [currentPassword, setCurrent] = useState('');
  const [newPassword, setNew] = useState('');
  const [repeat, setRepeat] = useState('');
  const [done, setDone] = useState(false);
  const mismatch = repeat !== '' && repeat !== newPassword;

  function submit(e: FormEvent) {
    e.preventDefault();
    setDone(false);
    change.mutate(
      { currentPassword, newPassword },
      {
        onSuccess: () => {
          setDone(true);
          setCurrent('');
          setNew('');
          setRepeat('');
        },
      },
    );
  }

  return (
    <Card>
      <h2 className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">Şifre Değiştir</h2>
      <form onSubmit={submit} className="grid gap-3 p-4 sm:grid-cols-3">
        <Field label="Mevcut şifre">
          <input className="input" type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrent(e.target.value)} required />
        </Field>
        <Field label="Yeni şifre" hint="En az 8 karakter">
          <input className="input" type="password" autoComplete="new-password" minLength={8} value={newPassword} onChange={(e) => setNew(e.target.value)} required />
        </Field>
        <Field label="Yeni şifre (tekrar)">
          <input className="input" type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} required />
        </Field>
        <div className="space-y-2 sm:col-span-3">
          {mismatch && <p className="text-sm text-red-600">Yeni şifreler aynı değil.</p>}
          <ErrorBox error={change.error} />
          {done && <p className="text-sm text-emerald-700">Şifreniz değiştirildi.</p>}
          <Button type="submit" disabled={change.isPending || mismatch || newPassword.length < 8}>
            Şifreyi Değiştir
          </Button>
        </div>
      </form>
    </Card>
  );
}

function UsersCard() {
  const me = useAuth((s) => s.user);
  const users = useUsers(true);
  const [editing, setEditing] = useState<User | 'new' | null>(null);

  const items = users.data?.items ?? [];
  const limits = users.data?.limits;
  const count = (role: Role) => items.filter((u) => u.role === role && u.active).length;

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Kullanıcılar</h2>
          {limits && (
            <p className="text-xs text-slate-500">
              Yönetici {count('ADMIN')} / {limits.maxAdmins} · İzleyici {count('VIEWER')} / {limits.maxViewers}
            </p>
          )}
        </div>
        <Button size="sm" onClick={() => setEditing('new')}>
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
            <li key={u.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className={`truncate font-medium ${u.active ? 'text-slate-900' : 'text-slate-400'}`}>
                  {u.fullName} {u.id === me?.id && <span className="font-normal text-slate-400">(siz)</span>}
                </div>
                <div className="text-xs text-slate-500">{u.username}</div>
              </div>
              <Badge tone={u.role === 'ADMIN' ? 'blue' : 'slate'}>{ROLE_LABEL[u.role]}</Badge>
              {!u.active && <Badge tone="red">Pasif</Badge>}
              <Button variant="secondary" size="sm" onClick={() => setEditing(u)}>
                Düzenle
              </Button>
            </li>
          ))}
        </ul>
      )}
      {editing && <UserModal user={editing === 'new' ? null : editing} isSelf={editing !== 'new' && editing.id === me?.id} onClose={() => setEditing(null)} />}
    </Card>
  );
}

function UserModal({ user, isSelf, onClose }: { user: User | null; isSelf: boolean; onClose: () => void }) {
  const create = useCreateUser();
  const update = useUpdateUser();
  const mutation = user ? update : create;
  const [username, setUsername] = useState(user?.username ?? '');
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [role, setRole] = useState<Role>(user?.role ?? 'VIEWER');
  const [active, setActive] = useState(user?.active ?? true);
  const [password, setPassword] = useState('');

  const valid = fullName.trim().length >= 2 && (user ? password === '' || password.length >= 8 : username.trim().length >= 3 && password.length >= 8);

  const submit = () => {
    if (user) update.mutate({ id: user.id, fullName, role, active, ...(password ? { password } : {}) }, { onSuccess: onClose });
    else create.mutate({ username: username.trim(), fullName, role, password }, { onSuccess: onClose });
  };

  return (
    <Modal
      title={user ? 'Kullanıcıyı Düzenle' : 'Kullanıcı Ekle'}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Vazgeç
          </Button>
          <Button onClick={submit} disabled={!valid || mutation.isPending}>
            Kaydet
          </Button>
        </>
      }
    >
      <Field label="Kullanıcı adı" hint={user ? 'Kullanıcı adı değiştirilemez.' : 'Harf, rakam, nokta, tire'}>
        <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} disabled={!!user} autoComplete="off" />
      </Field>
      <Field label="Ad soyad">
        <input className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={100} />
      </Field>
      <Field label="Rol" hint="Yönetici bilgi girer; izleyici yalnızca görür.">
        <select className="input" value={role} onChange={(e) => setRole(e.target.value as Role)} disabled={isSelf}>
          <option value="VIEWER">İzleyici</option>
          <option value="ADMIN">Yönetici</option>
        </select>
      </Field>
      <Field label={user ? 'Yeni şifre (değiştirmek için doldurun)' : 'Şifre'} hint="En az 8 karakter">
        <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
      </Field>
      {user && !isSelf && (
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" className="h-4 w-4 rounded border-slate-300" checked={active} onChange={(e) => setActive(e.target.checked)} />
          Hesap aktif (işaret kaldırılırsa kullanıcı giriş yapamaz)
        </label>
      )}
      <ErrorBox error={mutation.error} />
    </Modal>
  );
}

function ServerCard() {
  const { apiUrl, setApiUrl, logout } = useAuth();
  const [value, setValue] = useState(apiUrl);
  const changed = value.trim().replace(/\/+$/, '') !== apiUrl;

  return (
    <Card>
      <h2 className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">Sunucu Bağlantısı</h2>
      <div className="space-y-3 p-4">
        <p className="text-sm text-slate-600">
          Şu an bağlı sunucu: <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{apiBase() || window.location.origin}</code>
        </p>
        <Field label="Sunucu adresi" hint="Boş bırakılırsa uygulamanın varsayılan adresi kullanılır. Değiştirince yeniden giriş yapmanız gerekir.">
          <input className="input" value={value} onChange={(e) => setValue(e.target.value)} placeholder="https://…" inputMode="url" />
        </Field>
        <Button
          variant="secondary"
          disabled={!changed}
          onClick={() => {
            setApiUrl(value);
            logout();
          }}
        >
          Kaydet ve Yeniden Giriş Yap
        </Button>
      </div>
    </Card>
  );
}
