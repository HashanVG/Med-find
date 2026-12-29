import CustomerHome from '../../components/CustomerHome';
import { ActivityIndicator } from 'react-native';
import { useAuthStore } from '../../store/useAuthStore';

export default function CustomerHomeRoute() {
  const { session, role } = useAuthStore();
  if (!session || role !== 'customer') {
    // Keep the navigator mounted while RootLayout redirects to login or the correct dashboard.
    return <ActivityIndicator style={{ flex: 1 }} size="large" color="#0066FF" />;
  }
  return <CustomerHome key={session.user.id} />;
}
