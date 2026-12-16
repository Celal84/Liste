import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Layout } from "./components/Layout";
import { useSession, useSync } from "./data/session";
import { DriversPage } from "./pages/DriversPage";
import { HistoryPage } from "./pages/HistoryPage";
import { HomePage } from "./pages/HomePage";
import { LeavesPage } from "./pages/LeavesPage";
import { LoginPage } from "./pages/LoginPage";
import { PanoPage } from "./pages/PanoPage";
import { SettingsPage } from "./pages/SettingsPage";

export function App() {
  const loggedIn = useSession((s) => !!s.session);
  const qc = useQueryClient();
  const { pathname } = useLocation();

  // Çıkışta önbelleği temizle: bir sonraki kullanıcı öncekinin verisini görmesin.
  const wasLoggedIn = useRef(loggedIn);
  useEffect(() => {
    const loggedOut = wasLoggedIn.current && !loggedIn;
    wasLoggedIn.current = loggedIn;
    if (loggedOut) {
      qc.clear();
      useSync
        .getState()
        .set({ head: null, missing: false, lastSync: null, error: null });
    }
  }, [loggedIn, qc]);

  // Şoför panosu herkese açıktır; giriş gerektirmez.
  if (pathname === "/pano") return <PanoPage />;
  if (!loggedIn) return <LoginPage />;

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="soforler" element={<DriversPage />} />
        <Route path="izinler" element={<LeavesPage />} />
        <Route path="gecmis" element={<HistoryPage />} />
        <Route
          path="raporlar"
          element={<Navigate to="/gecmis?rapor" replace />}
        />
        <Route path="ayarlar" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
