import { useState, type FormEvent } from 'react';
import { Button, ErrorBox, Field } from '../components/ui';
import { api, apiBase } from '../lib/api';
import type { User } from '../lib/types';
import { useAuth } from '../store/auth';

export function LoginPage() {
  const { setSession, apiUrl, setApiUrl } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [server, setServer] = useState(apiUrl);
  const [showServer, setShowServer] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (showServer) setApiUrl(server);
      const res = await api.post<{ token: string; user: User }>('/auth/login', { username: username.trim(), password });
      setSession(res.token, res.user);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-full items-center justify-center bg-brand-900 px-4 py-10">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-6 shadow-xl">
        <div className="text-center">
          <h1 className="text-xl font-semibold text-brand-800">Şoför Sıra Takip</h1>
          <p className="mt-1 text-sm text-slate-500">Devam etmek için giriş yapın</p>
        </div>
        <Field label="Kullanıcı adı">
          <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoFocus required />
        </Field>
        <Field label="Şifre">
          <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </Field>
        {showServer && (
          <Field label="Sunucu adresi" hint="Örnek: https://sira-api.example.com — boş bırakılırsa varsayılan kullanılır.">
            <input className="input" value={server} onChange={(e) => setServer(e.target.value)} placeholder={apiBase() || 'https://…'} inputMode="url" />
          </Field>
        )}
        <ErrorBox error={error} />
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? 'Giriş yapılıyor…' : 'Giriş Yap'}
        </Button>
        <button type="button" className="block w-full text-center text-xs text-slate-500 hover:text-brand-700" onClick={() => setShowServer((v) => !v)}>
          {showServer ? 'Sunucu ayarını gizle' : 'Sunucu ayarı'}
        </button>
      </form>
    </div>
  );
}
