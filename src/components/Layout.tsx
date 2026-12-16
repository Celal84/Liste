import { useEffect, useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { refreshHead, useSession, useSync } from "../data/session";
import { formatDateTime } from "../lib/time";
import { ROLE_LABEL } from "../domain/labels";
import { GitHubError } from "../github/client";
import { useLiveSync } from "../hooks/useLiveSync";
import { errorMessage } from "../lib/errors";

const TABS = [
  { to: "/", label: "Ana Ekran", short: "Ana" },
  { to: "/soforler", label: "Şoförler", short: "Şoförler" },
  { to: "/izinler", label: "İzinler", short: "İzinler" },
  { to: "/gecmis", label: "Geçmiş ve Rapor", short: "Geçmiş" },
  { to: "/ayarlar", label: "Ayarlar", short: "Ayarlar" },
];

function SyncStatus() {
  const { lastSync, error } = useSync();
  const [, rerender] = useState(0);
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  useEffect(() => {
    const t = setInterval(() => rerender((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const ago = lastSync
    ? Math.max(0, Math.round((Date.now() - lastSync) / 1000))
    : null;
  const ok = !error && ago !== null && ago < 30;
  return (
    <div className="flex items-center gap-1.5 text-xs text-brand-100">
      <span
        className={`inline-block h-2 w-2 shrink-0 rounded-full ${ok ? "bg-emerald-400" : "bg-amber-400"}`}
      />
      <span className="whitespace-nowrap">
        {error ? (
          "Bağlantı sorunu"
        ) : lastSync === null ? (
          "Bağlanıyor…"
        ) : (
          <>
            <span className="hidden sm:inline">Son yenileme: </span>
            {formatDateTime(new Date(lastSync))}
          </>
        )}
      </span>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await refreshHead();
          await qc.invalidateQueries();
          setBusy(false);
        }}
        className="ml-2 inline-flex min-w-[7.5rem] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-white px-3.5 py-1.5 text-sm font-semibold text-brand-800 shadow-sm hover:bg-brand-50 disabled:opacity-60"
      >
        {busy ? "Yenileniyor…" : "↻ Yenile"}
      </button>
    </div>
  );
}

export function Layout() {
  const user = useSession((s) => s.session);
  const logout = useSession((s) => s.logout);
  const { error, missing, lastSync } = useSync();
  useLiveSync();
  // Tek seferlik ağ hıçkırıklarında uyarı bandı açılıp kapanıp sayfayı oynatmasın:
  // genel bağlantı uyarısı ancak 30 sn'den uzun süren sorunda görünür.
  const staleError = error != null && (lastSync === null || Date.now() - lastSync > 30_000);

  const tokenProblem =
    error instanceof GitHubError &&
    (error.code === "UNAUTHORIZED" || error.code === "FORBIDDEN");

  return (
    <div className="flex min-h-full flex-col">
      <header className="bg-brand-700 text-white shadow">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <div className="truncate text-base font-semibold">
              Şoför Sıra Takip
            </div>
            <SyncStatus />
          </div>
          <div className="flex items-center gap-3 text-sm">
            <div className="text-right leading-tight">
              <div className="hidden font-medium sm:block">
                {user?.fullName}
              </div>
              <div className="text-xs text-brand-100">
                <span className="sm:hidden">{user?.fullName.split(" ")[0]} · </span>
                {user ? ROLE_LABEL[user.role] : ""}
              </div>
            </div>
            <button
              type="button"
              onClick={() => logout()}
              className="rounded-lg border border-white/30 px-3 py-1.5 text-xs font-medium hover:bg-white/10"
            >
              Çıkış
            </button>
          </div>
        </div>
        <nav
          className="mx-auto max-w-5xl px-2"
          aria-label="Sekmeler"
        >
          <ul className="grid grid-cols-5 gap-1 sm:flex">
            {TABS.map((t) => (
              <li key={t.to}>
                <NavLink
                  to={t.to}
                  end={t.to === "/"}
                  className={({ isActive }) =>
                    `block whitespace-nowrap rounded-t-lg px-1 py-2 text-center text-xs font-medium transition sm:px-3.5 sm:text-sm ${
                      isActive
                        ? "bg-slate-100 text-brand-800"
                        : "text-brand-100 hover:bg-white/10 hover:text-white"
                    }`
                  }
                >
                  <span className="sm:hidden">{t.short}</span>
                  <span className="hidden sm:inline">{t.label}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      {(tokenProblem || missing || staleError) && (
        <div role="alert" className="border-b border-amber-200 bg-amber-50">
          <div className="mx-auto max-w-5xl px-4 py-2.5 text-sm text-amber-900">
            {missing ? (
              "Kayıt dalı (veri) bulunamadı. Kurulum tamamlanmamış olabilir."
            ) : tokenProblem ? (
              <>
                {errorMessage(error)}{" "}
                {user?.role === "ADMIN" && (
                  <Link to="/ayarlar" className="font-medium underline">
                    Anahtarları yenile
                  </Link>
                )}
              </>
            ) : (
              `${errorMessage(error)} Ekrandaki bilgiler eski olabilir; bağlantı gelince kendiliğinden güncellenir.`
            )}
          </div>
        </div>
      )}
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-5">
        <Outlet />
      </main>
    </div>
  );
}
