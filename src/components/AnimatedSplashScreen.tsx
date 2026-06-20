import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated, Easing, Dimensions, Platform } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';

interface AnimatedSplashScreenProps {
  onAnimationEnd: () => void;
}

const { width, height } = Dimensions.get('window');

export default function AnimatedSplashScreen({ onAnimationEnd }: AnimatedSplashScreenProps) {
  const scaleValue = useRef(new Animated.Value(0.5)).current;
  const opacityValue = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // Sequence: fade in and scale up, pulse slightly, then hold, then notify completion
    Animated.sequence([
      Animated.parallel([
        Animated.timing(opacityValue, {
          toValue: 1,
          duration: 800,
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.spring(scaleValue, {
          toValue: 1,
          friction: 4,
          tension: 40,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ]),
      // Hold for a moment before pulsing
      Animated.delay(500),
      // Pulse effect
      Animated.timing(scaleValue, {
        toValue: 1.1,
        duration: 500,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: Platform.OS !== 'web',
      }),
      Animated.timing(scaleValue, {
        toValue: 1,
        duration: 500,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: Platform.OS !== 'web',
      }),
      // Hold longer before transitioning
      Animated.delay(1500),
    ]).start(() => {
      onAnimationEnd();
    });
  }, []);

  return (
    <View style={styles.container}>
      <Animated.View style={[styles.content, { opacity: opacityValue, transform: [{ scale: scaleValue }] }]}>
        <View style={styles.iconContainer}>
          <MaterialCommunityIcons name="heart-pulse" size={80} color="#FFFFFF" />
        </View>
        <Text style={styles.title}>Medi Finder</Text>
        <Text style={styles.subtitle}>Your Health, Fast & Reliable</Text>
      </Animated.View>
      
      <View style={styles.backgroundCircles}>
         <View style={styles.circle1} />
         <View style={styles.circle2} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#007BFF', // Primary brand color
    justifyContent: 'center',
    alignItems: 'center',
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 9999,
  },
  content: {
    alignItems: 'center',
    zIndex: 2,
  },
  iconContainer: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    padding: 20,
    borderRadius: 60,
    marginBottom: 20,
  },
  title: {
    fontSize: 42,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 1.5,
    textShadowColor: 'rgba(0,0,0,0.2)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 4,
  },
  subtitle: {
    fontSize: 16,
    color: '#EBF8FF',
    marginTop: 8,
    fontWeight: '500',
    letterSpacing: 0.5,
  },
  backgroundCircles: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    zIndex: 1,
    overflow: 'hidden',
  },
  circle1: {
    position: 'absolute',
    width: width * 1.5,
    height: width * 1.5,
    borderRadius: width,
    backgroundColor: 'rgba(255,255,255,0.05)',
    top: -width * 0.5,
    right: -width * 0.5,
  },
  circle2: {
    position: 'absolute',
    width: width * 1.2,
    height: width * 1.2,
    borderRadius: width,
    backgroundColor: 'rgba(255,255,255,0.08)',
    bottom: -width * 0.4,
    left: -width * 0.4,
  },
});
