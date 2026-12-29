import { Tabs } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';

export default function AdminLayout() {
  return (
    <Tabs screenOptions={{
      tabBarActiveTintColor: '#007BFF',
      headerStyle: { backgroundColor: '#F4F7FB' },
      headerShadowVisible: false,
    }}>
      <Tabs.Screen
        name="approvals"
        options={{
          title: 'Approvals',
          tabBarIcon: ({ color }) => <MaterialCommunityIcons name="check-decagram" size={28} color={color} />,
        }}
      />
      <Tabs.Screen
        name="medicines"
        options={{
          title: 'Medicines',
          tabBarIcon: ({ color }) => <MaterialCommunityIcons name="pill" size={28} color={color} />,
        }}
      />
    </Tabs>
  );
}
