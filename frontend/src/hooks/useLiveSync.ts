import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { buildUrl } from '../lib/api';
import { useAuth } from '../store/auth';

/**
 * Canlı eşitleme: sunucuya açık bir SSE bağlantısı tutar. Herhangi bir kullanıcı
 * veri değiştirdiğinde "changed" olayı gelir ve ekrandaki tüm veriler yeniden çekilir.
 * Bağlantı koparsa tarayıcı kendiliğinden yeniden bağlanır; ayrıca React Query
 * 30 saniyede bir yoklama yaptığı için ekran en geç o sürede güncellenir.
 */
export function useLiveSync(): boolean {
  const qc = useQueryClient();
  const token = useAuth((s) => s.token);
  const apiUrl = useAuth((s) => s.apiUrl);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!token) return;
    const source = new EventSource(buildUrl('/events', { token }));
    source.onopen = () => {
      setConnected(true);
      void qc.invalidateQueries(); // kopukluk sırasında kaçan değişiklikleri al
    };
    source.onerror = () => setConnected(false);
    source.addEventListener('changed', () => void qc.invalidateQueries());
    return () => {
      source.close();
      setConnected(false);
    };
  }, [token, apiUrl, qc]);

  return connected;
}
