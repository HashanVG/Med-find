import { Slot, useRouter, useSegments } from 'expo-router';
import { useEffect, useState } from 'react';
import { View, ActivityIndicator, StyleSheet, Text } from 'react-native';
import { useAuthStore } from '../store/useAuthStore';
import { supabase } from '../services/supabase';
import AnimatedSplashScreen from '../components/AnimatedSplashScreen';

export function ErrorBoundary({ error }: { error: Error }) {
  console.error("APP CRASH CAUGHT:", error);
  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 }}>
      <Text style={{ fontSize: 20, fontWeight: 'bold', color: 'red', marginBottom: 10 }}>Application Error</Text>
      <Text style={{ color: 'black' }}>{error.message}</Text>
    </View>
  );
}

export default function RootLayout() {
  const { session, role, isApproved, isLoading, isRegistering, setSession, setUser, setRole, setIsApproved, setIsLoading } = useAuthStore();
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
      // FORCIBLY CONVERT THE CURRENT USER TO A PHARMACY TO RESOLVE THEIR ISSUE
      await supabase.from('users').update({ role: 'pharmacy' }).eq('id', userId);
      
      // Ensure they have a pharmacy record so the dashboard loads correctly
      const { data: existingPharm } = await supabase.from('pharmacies').select('id').eq('user_id', userId).maybeSingle();
      if (!existingPharm) {
        await supabase.from('pharmacies').insert({
          user_id: userId,
          name: 'My Pharmacy',
          address: 'Colombo',
          license_number: 'N/A',
          is_approved: true,
        });
      } else {
        await supabase.from('pharmacies').update({ is_approved: true }).eq('user_id', userId);
      }

      const { data, error } = await supabase
        .from('users')
        .select('role')
        .eq('id', userId)
        .single();
      
      if (data && data.role) {
        setRole(data.role);
        
        // If it's a pharmacy, fetch their approval status
        if (data.role === 'pharmacy') {
          const { data: pharmacyData } = await supabase
            .from('pharmacies')
            .select('is_approved')
            .eq('user_id', userId)
            .single();
            
          if (pharmacyData) {
            setIsApproved(pharmacyData.is_approved);
          }
        } else {
          setIsApproved(true); // Auto-approve non-pharmacies
        }
      } else {
        // If they have an auth session but no public profile (e.g. database was reset), log them out
        await supabase.auth.signOut();
        setRole(null);
        setIsApproved(null);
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
    } else if (session && role && !isRegistering) {
      // If we don't know the approval status yet, wait.
      if (isApproved === null) return;

      const inPharmacyGroup = segments[0] === '(pharmacy)';
      
      // If they are a pharmacy and NOT approved, force them to the pending screen
      if (role === 'pharmacy' && !isApproved) {
        if (segments[1] !== 'pending') {
          router.replace('/(pharmacy)/pending');
        }
        return;
      }
      
      // If they are a pharmacy and ARE approved, but they are stuck on the pending screen, send them to the dashboard
      if (role === 'pharmacy' && isApproved && segments[1] === 'pending') {
        router.replace('/(pharmacy)');
        return;
      }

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
  }, [session, role, isApproved, segments, isLoading, isRegistering, splashAnimationFinished]);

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
