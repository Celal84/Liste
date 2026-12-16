import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { DriversPage } from './pages/DriversPage';
import { HistoryPage } from './pages/HistoryPage';
import { HomePage } from './pages/HomePage';
import { LeavesPage } from './pages/LeavesPage';
import { LoginPage } from './pages/LoginPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { useAuth } from './store/auth';

export function App() {
  const token = useAuth((s) => s.token);
  const qc = useQueryClient();

  // Çıkışta önbelleği temizle: bir sonraki kullanıcı öncekinin verisini görmesin.
  useEffect(() => {
    if (!token) qc.clear();
  }, [token, qc]);

  if (!token) return <LoginPage />;

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="soforler" element={<DriversPage />} />
        <Route path="izinler" element={<LeavesPage />} />
        <Route path="gecmis" element={<HistoryPage />} />
        <Route path="raporlar" element={<ReportsPage />} />
        <Route path="ayarlar" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
