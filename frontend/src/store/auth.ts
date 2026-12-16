import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { User } from '../lib/types';

interface AuthState {
  token: string | null;
  user: User | null;
  /** Kullanıcının elle girdiği sunucu adresi (boşsa derleme zamanı varsayılanı kullanılır). */
  apiUrl: string;
  setSession: (token: string, user: User) => void;
  logout: () => void;
  setApiUrl: (url: string) => void;
}

export const useAuth = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      apiUrl: '',
      setSession: (token, user) => set({ token, user }),
      logout: () => set({ token: null, user: null }),
      setApiUrl: (apiUrl) => set({ apiUrl: apiUrl.trim().replace(/\/+$/, '') }),
    }),
    { name: 'sofor-sira-auth' },
  ),
);

export const useIsAdmin = () => useAuth((s) => s.user?.role === 'ADMIN');
