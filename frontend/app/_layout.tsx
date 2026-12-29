import '../global.css';
import { Stack, useRouter, useSegments } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View, ActivityIndicator, Button, StyleSheet, Text, StatusBar, Platform } from 'react-native';
import { useAuthStore } from '../store/useAuthStore';
import { supabase } from '@backend/supabase';
import { useSessionGuard } from '../hooks/useSessionGuard';
import { packaged, androidRequest } from '../utils/androidDevice';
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
  const { session, role, isApproved, isLoading, isRegistering, isLoggingIn, setRole, setIsApproved, setIsLoading } = useAuthStore();
  const segments = useSegments();
  const router = useRouter();
  const [roleError, setRoleError] = useState(false);

  const fetchUserRole = useCallback(async (userId: string) => {
    setRoleError(false);
    try {
      const { data, error } = await supabase
        .from('users')
        .select('role')
        .eq('id', userId)
        .maybeSingle();
      if (useAuthStore.getState().session?.user.id !== userId) return;
      if (error) throw error;
      
      if (data && data.role) {
        setRole(data.role);
        
        // If it's a pharmacy, fetch their approval status
        if (data.role === 'pharmacy') {
          const { data: pharmacyData, error: pharmError } = await supabase
            .from('pharmacies')
            .select('is_approved')
            .eq('user_id', userId)
            .maybeSingle();
            
          if (useAuthStore.getState().session?.user.id !== userId) return;
          if (pharmacyData) {
            setIsApproved(pharmacyData.is_approved);
          } else {
            // If they somehow have pharmacy role but no record, treat as unapproved
            setIsApproved(false);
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
      if (useAuthStore.getState().session?.user.id === userId) setRoleError(true);
      console.error('Error fetching role:', error);
    } finally {
      setIsLoading(false);
    }
  }, [setRole, setIsApproved, setIsLoading]);

  const activity = useSessionGuard(fetchUserRole);
  const [splashAnimationFinished, setSplashAnimationFinished] = useState(false);
  const loading = isLoading || !splashAnimationFinished;
  useEffect(() => {
    if (packaged) void androidRequest('splash', {loading}).catch(() => {});
  }, [loading]);

  useEffect(() => {
    if (isLoading || !splashAnimationFinished) return;

    const inAuthGroup = segments[0] === '(auth)';
    
    if (!session) {
      if (!inAuthGroup) {
        router.replace('/(auth)/login');
      }
    } else if (session && role && !isRegistering && !isLoggingIn) {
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

      // Both home tabs resolve to "/" on web, so a refresh can restore the wrong group.
      const wrongHome = (segments[0] === '(customer)' && role !== 'customer') ||
        (inPharmacyGroup && role !== 'pharmacy');
      if (inAuthGroup || !segments[0] || wrongHome) {
        // Redirect to appropriate dashboard based on role
        if (role === 'customer') {
          router.replace('/(customer)');
        } else if (role === 'pharmacy') {
          router.replace('/(pharmacy)');
        } else if (role === 'admin') {
          router.replace('/(admin)/approvals');
        }
      }
    }
  }, [session, role, isApproved, segments, isLoading, isRegistering, isLoggingIn, splashAnimationFinished]);

  if (loading) {
    return <>
      <StatusBar barStyle="light-content" backgroundColor="#007BFF" />
      <AnimatedSplashScreen onAnimationEnd={() => setSplashAnimationFinished(true)} />
    </>;
  }

  if (session && !role && segments[0] !== '(auth)') {
    return (
      <View style={styles.loadingContainer}>
        {roleError ? (
          <>
            <Text>Could not load your account.</Text>
            <Button title="Try again" onPress={() => fetchUserRole(session.user.id)} />
          </>
        ) : (
          <ActivityIndicator color="#0066FF" size="large" />
        )}
      </View>
    );
  }

  return (
    <View style={{flex:1}} onTouchStart={Platform.OS === 'web' ? undefined : activity}>
      <StatusBar barStyle="dark-content" backgroundColor="#F9FAFB" />
      <Stack screenOptions={{headerShown:false, animation:'none'}}>
        <Stack.Screen name="(auth)" />
        <Stack.Protected guard={!!session && role === 'customer'}>
          <Stack.Screen name="(customer)" />
        </Stack.Protected>
        <Stack.Protected guard={!!session && role === 'pharmacy'}>
          <Stack.Screen name="(pharmacy)" />
        </Stack.Protected>
        <Stack.Protected guard={!!session && role === 'admin'}>
          <Stack.Screen name="(admin)" />
        </Stack.Protected>
      </Stack>
    </View>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#ffffff',
  },
});
