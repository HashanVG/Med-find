import { create } from 'zustand';
import { User, Session } from '@supabase/supabase-js';

interface AuthState {
  user: User | null;
  session: Session | null;
  role: 'customer' | 'pharmacy' | 'admin' | null;
  isApproved: boolean | null;
  isLoading: boolean;
  isRegistering: boolean;
  isLoggingIn: boolean;
  setUser: (user: User | null) => void;
  setSession: (session: Session | null) => void;
  setRole: (role: 'customer' | 'pharmacy' | 'admin' | null) => void;
  setIsApproved: (isApproved: boolean | null) => void;
  setIsLoading: (loading: boolean) => void;
  setIsRegistering: (isRegistering: boolean) => void;
  setIsLoggingIn: (isLoggingIn: boolean) => void;
  signOut: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  session: null,
  role: null,
  isApproved: null,
  isLoading: true,
  isRegistering: false,
  isLoggingIn: false,
  setUser: (user) => set({ user }),
  setSession: (session) => set({ session }),
  setRole: (role) => set({ role }),
  setIsApproved: (isApproved) => set({ isApproved }),
  setIsLoading: (isLoading) => set({ isLoading }),
  setIsRegistering: (isRegistering) => set({ isRegistering }),
  setIsLoggingIn: (isLoggingIn) => set({ isLoggingIn }),
  signOut: () => set({ user: null, session: null, role: null, isApproved: null, isLoggingIn: false, isRegistering: false }),
}));
