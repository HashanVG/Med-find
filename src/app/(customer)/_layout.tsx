import { Tabs } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';

export default function CustomerLayout() {
  return (
    <Tabs screenOptions={{
      tabBarActiveTintColor: '#007BFF',
      headerStyle: { backgroundColor: '#F4F7FB' },
      headerShadowVisible: false,
    }}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'Search',
          tabBarIcon: ({ color }) => <MaterialCommunityIcons name="map-search" size={28} color={color} />,
        }}
      />
      <Tabs.Screen
        name="requests"
        options={{
          title: 'My Requests',
          tabBarIcon: ({ color }) => <MaterialCommunityIcons name="clipboard-text-clock" size={28} color={color} />,
        }}
      />
    </Tabs>
  );
}
