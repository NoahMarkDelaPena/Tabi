import { useEffect, useRef } from 'react';
import { Animated, StyleProp, Text, View, ViewStyle } from 'react-native';
import { ease, font, useColors } from './theme';

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const DURATION = 300;

// ponytail: the built-in Animated API, not reanimated. Reanimated 4 needs
// worklets, and worklets do not run inside Expo Go — which is how this app is
// developed. Transforms here run on the native thread all the same.
//
// Each digit is a column of 0-9 that slides. Going from 9 to 0 rolls backwards
// through the column, where the web NumberFlow carries over to a new column.
// One column is enough until somebody complains.

function Digit({ value, size, height, color, family }: {
  value: number; size: number; height: number; color: string; family: string;
}) {
  const y = useRef(new Animated.Value(value)).current;

  useEffect(() => {
    Animated.timing(y, {
      toValue: value,
      duration: DURATION,
      easing: ease,
      useNativeDriver: true,
    }).start();
  }, [value, y]);

  const translateY = y.interpolate({
    inputRange: [0, 9],
    outputRange: [0, -9 * height],
  });

  return (
    <View style={{ height, overflow: 'hidden' }}>
      <Animated.View style={{ transform: [{ translateY }] }}>
        {DIGITS.map((n) => (
          <Text
            key={n}
            style={{
              height, lineHeight: height, fontSize: size, fontFamily: family,
              color, textAlign: 'center', letterSpacing: -1.5,
            }}
          >
            {n}
          </Text>
        ))}
      </Animated.View>
    </View>
  );
}

export function NumberFlow({ value, size = 36, family = font.heavy, color, style }: {
  /** Already formatted, for example "₱1,234.50". */
  value: string;
  size?: number;
  family?: string;
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const tone = color ?? c.fg;
  const height = Math.round(size * 1.3);
  const chars = value.split('');

  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', height }, style]}>
      {chars.map((ch, i) => {
        // Key from the right, so the digits do not jump when the number grows.
        const key = `${chars.length - i}`;
        if (ch >= '0' && ch <= '9') {
          return <Digit key={key} value={Number(ch)} size={size} height={height} color={tone} family={family} />;
        }
        return (
          <Text
            key={key}
            style={{
              height, lineHeight: height, fontSize: size, fontFamily: family,
              color: tone, letterSpacing: -1.5,
            }}
          >
            {ch}
          </Text>
        );
      })}
    </View>
  );
}
