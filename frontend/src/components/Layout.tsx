import { NavLink, Outlet } from 'react-router-dom';
import { useLiveSync } from '../hooks/useLiveSync';
import { ROLE_LABEL } from '../lib/format';
import { useAuth } from '../store/auth';

const TABS = [
  { to: '/', label: 'Ana Ekran' },
  { to: '/soforler', label: 'Şoförler' },
  { to: '/izinler', label: 'İzinler' },
  { to: '/gecmis', label: 'Geçmiş' },
  { to: '/raporlar', label: 'Raporlar' },
  { to: '/ayarlar', label: 'Ayarlar' },
];

export function Layout() {
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const live = useLiveSync();

  return (
    <div className="flex min-h-full flex-col">
      <header className="bg-brand-700 text-white shadow">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <div className="truncate text-base font-semibold">Şoför Sıra Takip</div>
            <div className="flex items-center gap-1.5 text-xs text-brand-100">
              <span className={`inline-block h-2 w-2 rounded-full ${live ? 'bg-emerald-400' : 'bg-amber-400'}`} />
              {live ? 'Canlı eşitleme açık' : 'Bağlanıyor…'}
            </div>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <div className="text-right leading-tight">
              <div className="max-w-[9rem] truncate font-medium sm:max-w-none">{user?.fullName}</div>
              <div className="text-xs text-brand-100">{user ? ROLE_LABEL[user.role] : ''}</div>
            </div>
            <button type="button" onClick={logout} className="rounded-lg border border-white/30 px-3 py-1.5 text-xs font-medium hover:bg-white/10">
              Çıkış
            </button>
          </div>
        </div>
        <nav className="mx-auto max-w-5xl overflow-x-auto px-2" aria-label="Sekmeler">
          <ul className="flex gap-1">
            {TABS.map((t) => (
              <li key={t.to}>
                <NavLink
                  to={t.to}
                  end={t.to === '/'}
                  className={({ isActive }) =>
                    `block whitespace-nowrap rounded-t-lg px-3.5 py-2 text-sm font-medium transition ${
                      isActive ? 'bg-slate-100 text-brand-800' : 'text-brand-100 hover:bg-white/10 hover:text-white'
                    }`
                  }
                >
                  {t.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-5">
        <Outlet />
      </main>
    </div>
  );
}
