import Ionicons from '@expo/vector-icons/Ionicons';
import type { BottomTabBarProps } from 'expo-router/build/layouts/Tabs';
import { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import { BAR_HEIGHT, lift, space, useColors } from './theme';
import { Glass } from './ui';

// A floating capsule, not the bar that comes in the box: it sits off the edges
// on blurred glass, and a filled pill springs across to the tab you picked.

const ICONS: Record<string, [keyof typeof Ionicons.glyphMap, keyof typeof Ionicons.glyphMap]> = {
  index: ['home', 'home-outline'],
  txns: ['list', 'list-outline'],
  budgets: ['pie-chart', 'pie-chart-outline'],
  settings: ['ellipsis-horizontal', 'ellipsis-horizontal'],
};

const PAD = 6;
const PILL = BAR_HEIGHT - PAD * 2;

export function FloatingTabBar({ state, navigateToTab, insets }: BottomTabBarProps) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const pos = useRef(new Animated.Value(state.index)).current;

  useEffect(() => {
    Animated.spring(pos, {
      toValue: state.index,
      useNativeDriver: true,
      speed: 18,
      bounciness: 7,
    }).start();
  }, [state.index, pos]);

  const slot = width > 0 ? (width - PAD * 2) / state.routes.length : 0;
  const steps = state.routes.map((_, i) => i);
  const translateX = pos.interpolate({
    inputRange: steps.length > 1 ? steps : [0, 1],
    outputRange: steps.length > 1
      ? steps.map((i) => i * slot + (slot - PILL) / 2)
      : [0, 0],
  });

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute', left: 0, right: 0,
        // Clear of the system gesture bar, and of the screen edge on a phone
        // that reports no inset at all.
        bottom: Math.max(insets.bottom, space.sm) + space.md,
        alignItems: 'center',
      }}
    >
      <View
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={[{
          flexDirection: 'row',
          height: BAR_HEIGHT,
          padding: PAD,
          marginHorizontal: space.lg,
          alignSelf: 'stretch',
          borderRadius: BAR_HEIGHT / 2,
          overflow: 'hidden',
          backgroundColor: c.navGlass,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: c.separator,
          shadowColor: c.shadow,
        }, lift, { shadowOpacity: 0.16, shadowRadius: 20 }]}
      >
        <Glass intensity={Platform.OS === 'android' ? 60 : 40} />

        {slot > 0 && (
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: PAD, top: PAD,
              width: PILL, height: PILL,
              borderRadius: PILL / 2,
              backgroundColor: c.primary,
              transform: [{ translateX }],
            }}
          />
        )}

        {state.routes.map((route, i) => {
          const focused = state.index === i;
          const pair = ICONS[route.name] ?? ['ellipse', 'ellipse-outline'];
          return (
            <Tab
              key={route.key}
              icon={pair[focused ? 0 : 1]}
              focused={focused}
              color={focused ? c.primaryFg : c.subtleFg}
              onPress={() => { if (!focused) navigateToTab(route.key); }}
            />
          );
        })}
      </View>
    </View>
  );
}

function Tab({ icon, focused, color, onPress }: {
  icon: keyof typeof Ionicons.glyphMap;
  focused: boolean;
  color: string;
  onPress: () => void;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.spring(scale, {
      toValue: focused ? 1.06 : 1,
      useNativeDriver: true, speed: 20, bounciness: 10,
    }).start();
  }, [focused, scale]);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: focused }}
      style={{ flex: 1, height: PILL, alignItems: 'center', justifyContent: 'center' }}
    >
      <Animated.View style={{ transform: [{ scale }] }}>
        <Ionicons name={icon} size={23} color={color} />
      </Animated.View>
    </Pressable>
  );
}
