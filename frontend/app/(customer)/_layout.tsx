import { MessageBadge, MessagingProvider } from '../../components/Messaging';
import { ReminderProvider } from '../../components/Reminders';
import React, { useEffect } from 'react';
import { Tabs } from 'expo-router';
import { AreaContext, useAreaSource } from '../../hooks/useCustomerArea';
import { TabBarFrame } from '../../components/TabBarFrame';
import { useAuthStore } from '../../store/useAuthStore';
import { MaterialCommunityIcons, Ionicons } from '@expo/vector-icons';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { 
  useAnimatedStyle, 
  withSpring, 
  useSharedValue,
} from 'react-native-reanimated';

function TabBarItem({ isFocused, label, routeName, onPress }: any) {
  const progress = useSharedValue(isFocused ? 1 : 0);

  useEffect(() => {
    progress.value = withSpring(isFocused ? 1 : 0, { damping: 14, stiffness: 130 });
  }, [isFocused]);

  let iconName = 'home';
  let IconFamily: any = MaterialCommunityIcons;
  if (routeName === 'delivery-orders') iconName = 'receipt';
  else if (routeName === 'pharmacies') iconName = 'storefront';
  else if (routeName === 'messages') { iconName = 'message-text'; IconFamily = MaterialCommunityIcons; }
  else if (routeName === 'profile') { iconName = 'person'; IconFamily = Ionicons; }

  const containerStyle = useAnimatedStyle(() => {
    return {
      backgroundColor: isFocused ? 'rgba(0,102,255,0.12)' : 'transparent',
      paddingHorizontal: 12 + (progress.value * 6),
      paddingVertical: 10,
      borderRadius: 24,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
    };
  });

  const labelStyle = useAnimatedStyle(() => {
    return {
      width: progress.value * 75, 
      opacity: progress.value,
      marginLeft: progress.value * 6,
      overflow: 'hidden',
    };
  });

  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.8} style={styles.tabItemWrapper}>
      <Animated.View style={containerStyle}>
        <IconFamily name={iconName} size={24} color={isFocused ? '#0066FF' : '#A0AEC0'} />
        {routeName === 'messages' && <MessageBadge />}
        <Animated.View style={labelStyle}>
          <Text style={styles.tabLabel} numberOfLines={1}>{label}</Text>
        </Animated.View>
      </Animated.View>
    </TouchableOpacity>
  );
}

function CustomTabBar({ state, descriptors, navigation }: any) {
  if (state.routes[state.index]?.name === 'chat') return null;
  return (
    <TabBarFrame>
      <View style={styles.tabBar}>
        {state.routes.map((route: any, index: number) => {
          const { options } = descriptors[route.key];
          
          if (options.href === null || options.tabBarStyle?.display === 'none') {
            return null;
          }
          
          const label = options.title !== undefined ? options.title : route.name;
          const isFocused = state.index === index;
          
          const onPress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              navigation.navigate(route.name);
            }
          };

          return (
             <TabBarItem key={route.key} isFocused={isFocused} label={label} routeName={route.name} onPress={onPress} />
          );
        })}
      </View>
    </TabBarFrame>
  );
}

function HeaderLogo() {
  return (
    <View style={styles.headerLogoContainer}>
      <MaterialCommunityIcons name="medical-bag" size={28} color="#0066FF" />
      <Text style={styles.headerLogoText}>Medi Finder</Text>
    </View>
  );
}

export default function CustomerLayout() {
  const { top } = useSafeAreaInsets();
  const customerId = useAuthStore(s => s.role === 'customer' ? s.user?.id : undefined);
  const location = useAreaSource(customerId);
  return (
    <AreaContext.Provider value={location}>
    <MessagingProvider>
    <ReminderProvider key={customerId} uid={customerId}>
    <Tabs
      tabBar={(props) => <CustomTabBar {...props} />}
      screenOptions={{
        headerStatusBarHeight: top + 6,
        headerStyle: { backgroundColor: '#F9FAFB' },
        headerShadowVisible: false,
        headerTitle: '',
        headerLeft: () => <HeaderLogo />,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', headerShown: false }} />
      <Tabs.Screen name="delivery-orders" options={{ title: 'Orders' }} />
      <Tabs.Screen name="requests" options={{ href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen name="pharmacies" options={{ title: 'Pharmacies' }} />
      <Tabs.Screen name="messages" options={{ title: 'Messages' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
      <Tabs.Screen name="chat" options={{ href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen name="pharmacy/[id]" options={{ href: null, tabBarStyle: { display: 'none' } }} />
    </Tabs>
    </ReminderProvider>
    </MessagingProvider>
    </AreaContext.Provider>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  tabItemWrapper: {
    padding: 2,
  },
  tabLabel: {
    color: '#0066FF',
    fontWeight: '700',
    fontSize: 13,
  },
  headerLogoContainer: {
    flexDirection: 'row', 
    alignItems: 'center', 
    paddingHorizontal: 16 
  },
  headerLogoText: {
    fontSize: 22, 
    fontWeight: '800', 
    color: '#0066FF', 
    marginLeft: 8 
  }
});
