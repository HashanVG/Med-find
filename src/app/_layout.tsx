import { Slot, useRouter, useSegments } from 'expo-router';
import { useEffect, useState } from 'react';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { useAuthStore } from '../store/useAuthStore';
import { supabase } from '../services/supabase';
import AnimatedSplashScreen from '../components/AnimatedSplashScreen';

export default function RootLayout() {
  const { session, role, isLoading, setSession, setUser, setRole, setIsLoading } = useAuthStore();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        fetchUserRole(session.user.id);
      } else {
        setIsLoading(false);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        fetchUserRole(session.user.id);
      } else {
        setRole(null);
        setIsLoading(false);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const fetchUserRole = async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from('users')
        .select('role')
        .eq('id', userId)
        .single();
      
      if (data && data.role) {
        setRole(data.role);
      }
    } catch (error) {
      console.error('Error fetching role:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const [splashAnimationFinished, setSplashAnimationFinished] = useState(false);

  useEffect(() => {
    if (isLoading || !splashAnimationFinished) return;

    const inAuthGroup = segments[0] === '(auth)';
    
    if (!session) {
      if (!inAuthGroup) {
        router.replace('/(auth)/login');
      }
    } else if (session && role) {
      if (inAuthGroup || segments.length === 0) {
        // Redirect to appropriate dashboard based on role
        if (role === 'customer') {
          router.replace('/(customer)');
        } else if (role === 'pharmacy') {
          router.replace('/(pharmacy)');
        } else if (role === 'admin') {
          router.replace('/(admin)');
        }
      }
    }
  }, [session, role, segments, isLoading, splashAnimationFinished]);

  if (isLoading || !splashAnimationFinished) {
    return <AnimatedSplashScreen onAnimationEnd={() => setSplashAnimationFinished(true)} />;
  }

  return <Slot />;
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#ffffff',
  },
});
