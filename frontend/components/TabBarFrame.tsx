import type { PropsWithChildren } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Stay in the navigator's column so every screen ends above the bar.
export function TabBarFrame({ children }: PropsWithChildren) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={[styles.frame, { paddingBottom: bottom + 10 }]}>
      <View style={styles.bar}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    flexShrink: 0,
    paddingHorizontal: 16,
    paddingTop: 8,
    backgroundColor: '#F8FAFC',
  },
  bar: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    shadowColor: '#0066FF',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 10,
  },
});
