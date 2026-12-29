import { useCallback, useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '@backend/supabase';
import { useAuthStore } from '../store/useAuthStore';
import { idleLimit, isRecentActivity, restoredActivity } from '../utils/sessionTime';
import { syncAlerts } from '../utils/reminderAlerts';

const key = (id: string) => 'medifinder.lastActivity.' + id;

export function useSessionGuard(loadRole: (id: string) => Promise<void>) {
  const touch = useRef<() => void>(() => {});
  useEffect(() => {
    let current = '';
    let last = 0;
    let written = 0;
    let generation = 0;
    let locked = false;
    let timer: ReturnType<typeof setTimeout>;
    const store = useAuthStore.getState;

    function persist() {
      if (!current) return;
      written = last;
      void AsyncStorage.setItem(key(current), String(last)).catch(() => { written = 0; });
    }
    function clear() {
      generation++;
      clearTimeout(timer);
      current = '';
      last = written = 0;
      store().signOut();
      store().setIsLoading(false);
    }
    function expire(id: string) {
      if (locked) return;
      locked = true;
      clear();
      // Keep the app locked even if offline local sign-out cannot reach Supabase.
      void AsyncStorage.setItem(key(id), '0').catch(() => {});
      // Leave the auth event callback before calling another Supabase auth method.
      setTimeout(() => {
        if (locked) void supabase.auth.signOut({scope:'local'}).catch(() => {});
      }, 0);
    }
    function check() {
      if (!current) return false;
      if (!isRecentActivity(last)) {
        expire(current);
        return false;
      }
      return true;
    }
    function schedule() {
      clearTimeout(timer);
      if (check()) timer = setTimeout(schedule, Math.max(1, last + idleLimit + 1 - Date.now()));
    }
    function activity() {
      if (!check()) return;
      last = Date.now();
      if (last - written >= 1000) persist();
    }
    touch.current = activity;

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      const revision = ++generation;
      if (!session) {
        if (event === 'SIGNED_OUT' && !locked) {
          if (current) void AsyncStorage.removeItem(key(current)).catch(() => {});
          void syncAlerts('', {plans: [], log: {}});
        }
        clear();
        return;
      }
      const id = session.user.id;
      const explicit = event === 'SIGNED_IN' && (store().isLoggingIn || store().isRegistering);
      if (explicit) locked = false;
      if (locked) return;
      if (!explicit && current === id) {
        // Automatic refreshes must never count as interaction.
        if (check()) {
          store().setSession(session);
          store().setUser(session.user);
        }
        return;
      }
      function accept() {
        if (!session || revision !== generation) return;
        current = id;
        last = Date.now();
        persist();
        schedule();
        store().setSession(session);
        store().setUser(session.user);
        if (!store().isRegistering) void loadRole(id);
      }
      if (explicit) accept();
      else {
        AsyncStorage.getItem(key(id)).then(value => {
          if (revision !== generation) return;
          if (isRecentActivity(restoredActivity(value, session.user.last_sign_in_at))) accept();
          else expire(id);
        }).catch(() => { if (revision === generation) expire(id); });
      }
    });
    const app = AppState.addEventListener('change', state => {
      if (state === 'active') activity();
      else if (check()) persist();
    });
    const web = Platform.OS === 'web';
    if (web) {
      document.addEventListener('pointerdown', activity, true);
      document.addEventListener('keydown', activity, true);
      document.addEventListener('wheel', activity, true);
      window.addEventListener('pagehide', persist);
      window.addEventListener('pageshow', activity);
      window.addEventListener('medifinder-resume', activity);
    }
    return () => {
      generation++;
      clearTimeout(timer);
      subscription.unsubscribe();
      app.remove();
      if (web) {
        document.removeEventListener('pointerdown', activity, true);
        document.removeEventListener('keydown', activity, true);
        document.removeEventListener('wheel', activity, true);
        window.removeEventListener('pagehide', persist);
        window.removeEventListener('pageshow', activity);
        window.removeEventListener('medifinder-resume', activity);
      }
    };
  }, [loadRole]);
  return useCallback(() => touch.current(), []);
}
