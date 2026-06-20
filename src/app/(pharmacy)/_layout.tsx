import { Tabs } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';

export default function PharmacyLayout() {
  return (
    <Tabs screenOptions={{
      tabBarActiveTintColor: '#007BFF',
      headerStyle: { backgroundColor: '#F4F7FB' },
      headerShadowVisible: false,
    }}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'Dashboard',
          tabBarIcon: ({ color }) => <MaterialCommunityIcons name="view-dashboard" size={28} color={color} />,
        }}
      />
      <Tabs.Screen
        name="inventory"
        options={{
          title: 'Inventory',
          tabBarIcon: ({ color }) => <MaterialCommunityIcons name="pill" size={28} color={color} />,
        }}
      />
      <Tabs.Screen
        name="requests"
        options={{
          title: 'Requests',
          tabBarIcon: ({ color }) => <MaterialCommunityIcons name="clipboard-list" size={28} color={color} />,
        }}
      />
    </Tabs>
  );
}
