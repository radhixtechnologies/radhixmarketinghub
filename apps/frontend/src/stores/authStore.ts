import { create } from 'zustand';
import { AuthenticatedUserProfile } from '@radhix/shared-types';

interface AuthState {
  user: AuthenticatedUserProfile | null;
  initialized: boolean;
  isLoading: boolean;
  setUser: (user: AuthenticatedUserProfile | null) => void;
  setInitialized: (initialized: boolean) => void;
  setLoading: (loading: boolean) => void;
  hasPermission: (permissionKey: string) => boolean;
  logoutLocal: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  initialized: false,
  isLoading: true,
  setUser: (user) => set({ user, initialized: true, isLoading: false }),
  setInitialized: (initialized) => set({ initialized, isLoading: false }),
  setLoading: (isLoading) => set({ isLoading }),
  hasPermission: (permissionKey) => {
    const user = get().user;
    if (!user) return false;
    return user.permissions.includes(permissionKey);
  },
  logoutLocal: () => set({ user: null, initialized: true, isLoading: false }),
}));
