import React, { useEffect } from 'react';
import { Tabs } from 'expo-router';
import { MaterialCommunityIcons, Ionicons } from '@expo/vector-icons';
import { View, Text, Platform, TouchableOpacity, StyleSheet } from 'react-native';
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
  if (routeName === 'requests') iconName = 'receipt';
  else if (routeName === 'pharmacies') iconName = 'storefront';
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
        <Animated.View style={labelStyle}>
          <Text style={styles.tabLabel} numberOfLines={1}>{label}</Text>
        </Animated.View>
      </Animated.View>
    </TouchableOpacity>
  );
}

function CustomTabBar({ state, descriptors, navigation }: any) {
  return (
    <View style={styles.tabBarContainer}>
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
    </View>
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
  return (
    <Tabs 
      tabBar={(props) => <CustomTabBar {...props} />}
      screenOptions={{
        headerStyle: { backgroundColor: '#F9FAFB' },
        headerShadowVisible: false,
        headerTitle: '',
        headerLeft: () => <HeaderLogo />,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', headerShown: false }} />
      <Tabs.Screen name="requests" options={{ title: 'Orders' }} />
      <Tabs.Screen name="pharmacies" options={{ title: 'Pharmacies' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
      <Tabs.Screen name="chat" options={{ href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen name="pharmacy/[id]" options={{ href: null, tabBarStyle: { display: 'none' } }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBarContainer: {
    position: 'absolute',
    bottom: Platform.OS === 'ios' ? 24 : 16,
    left: 16,
    right: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    shadowColor: '#0066FF',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 10,
  },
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
