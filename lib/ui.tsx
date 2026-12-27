import Ionicons from '@expo/vector-icons/Ionicons';
import { BlurView } from 'expo-blur';
import { ReactNode, useEffect, useRef } from 'react';
import {
  Animated, PanResponder, Pressable, StyleProp, StyleSheet, Switch, Text,
  TextInput, TextInputProps, TextStyle, useWindowDimensions, View, ViewStyle,
} from 'react-native';
import { pressed, tapped } from './haptics';
import { BAR_HEIGHT, ease, lift, radius, space, type, useColors, useIsDark } from './theme';

// iOS on both platforms: filled cards with no border, large radii, one rounded
// face. Nothing here sets fontWeight — a custom font needs its own family.

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

// ------------------------------------------------------------------- motion

export function usePressScale(to = 0.97) {
  const scale = useRef(new Animated.Value(1)).current;
  const spring = (toValue: number) =>
    Animated.spring(scale, { toValue, useNativeDriver: true, speed: 40, bounciness: 4 }).start();
  return {
    style: { transform: [{ scale }] },
    onPressIn: () => spring(to),
    onPressOut: () => spring(1),
  };
}

export function Enter({ children, delay = 0, style }: {
  children: ReactNode; delay?: number; style?: StyleProp<ViewStyle>;
}) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(t, { toValue: 1, duration: 420, delay, easing: ease, useNativeDriver: true }).start();
  }, [delay, t]);
  return (
    <Animated.View style={[{
      opacity: t,
      transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }],
    }, style]}>
      {children}
    </Animated.View>
  );
}

export function Glass({ intensity = 40, style }: { intensity?: number; style?: StyleProp<ViewStyle> }) {
  const dark = useIsDark();
  return (
    <BlurView
      intensity={intensity}
      tint={dark ? 'dark' : 'light'}
      style={[StyleSheet.absoluteFill, style]}
      pointerEvents="none"
    />
  );
}

// --------------------------------------------------------------------- type

export function LargeTitle({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  const c = useColors();
  return <Text style={[type.largeTitle, { color: c.fg }, style]}>{children}</Text>;
}

export function Title({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  const c = useColors();
  return <Text style={[type.title, { color: c.fg }, style]}>{children}</Text>;
}

export function Label({ children, style, numberOfLines }: {
  children: ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number;
}) {
  const c = useColors();
  return <Text numberOfLines={numberOfLines} style={[type.label, { color: c.mutedFg }, style]}>{children}</Text>;
}

export function Value({ children, style, numberOfLines }: {
  children: ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number;
}) {
  const c = useColors();
  return <Text numberOfLines={numberOfLines} style={[type.strong, { color: c.fg }, style]}>{children}</Text>;
}

export function Meta({ children, style, numberOfLines }: {
  children: ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number;
}) {
  const c = useColors();
  return <Text numberOfLines={numberOfLines} style={[type.meta, { color: c.mutedFg }, style]}>{children}</Text>;
}

export function Num({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  const c = useColors();
  return <Text style={[type.num, { color: c.fg }, style]}>{children}</Text>;
}

/** A big iOS navigation title, with an optional control on its right. */
export function ScreenHeader({ name, line, right }: {
  name: ReactNode; line?: ReactNode; right?: ReactNode;
}) {
  return (
    <Enter>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 36 }}>
        {typeof name === 'string' ? <LargeTitle>{name}</LargeTitle> : name}
        {right}
      </View>
      {line ? <View style={{ marginTop: space.xs }}>{line}</View> : null}
    </Enter>
  );
}

export function SectionTitle({ children, count, right }: {
  children: ReactNode; count?: number | string; right?: ReactNode;
}) {
  const c = useColors();
  return (
    <View style={{
      flexDirection: 'row', alignItems: 'center', gap: space.sm,
      marginBottom: space.md, paddingHorizontal: space.xs,
    }}>
      <Text style={[type.header, { color: c.fg }]}>{children}</Text>
      {count !== undefined && <Text style={[type.meta, { color: c.subtleFg }]}>{count}</Text>}
      <View style={{ flex: 1 }} />
      {right}
    </View>
  );
}

// ----------------------------------------------------------------- surfaces

export function Card({ children, style, flat }: {
  children: ReactNode; style?: StyleProp<ViewStyle>; flat?: boolean;
}) {
  const c = useColors();
  return (
    <View style={[{
      backgroundColor: c.card, borderRadius: radius.xl, padding: space.lg,
      shadowColor: c.shadow,
    }, !flat && lift, style]}>
      {children}
    </View>
  );
}

export function Foot({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return (
    <View style={[{
      borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator,
      paddingTop: space.md, marginTop: space.lg,
      flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    }, style]}>
      {children}
    </View>
  );
}

/** An iOS separator: hairline, inset past the icon. */
export function Divider({ inset = 0 }: { inset?: number }) {
  const c = useColors();
  return (
    <View style={{
      height: StyleSheet.hairlineWidth, backgroundColor: c.separator, marginLeft: inset,
    }} />
  );
}

// ------------------------------------------------------------------ control

type ButtonProps = {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'outline' | 'ghost' | 'destructive';
  icon?: keyof typeof Ionicons.glyphMap;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Button({ title, onPress, variant = 'primary', icon, disabled, style }: ButtonProps) {
  const c = useColors();
  const press = usePressScale();
  const bg = variant === 'primary' ? c.primary
    : variant === 'destructive' ? c.destructive
      : variant === 'outline' ? c.fill : 'transparent';
  const fg = variant === 'primary' ? c.primaryFg
    : variant === 'destructive' ? '#FFFFFF'
      : variant === 'ghost' ? c.mutedFg : c.fg;
  return (
    <AnimatedPressable
      onPress={onPress}
      disabled={disabled}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      style={[{
        backgroundColor: bg,
        borderRadius: radius.lg,
        paddingVertical: 15, paddingHorizontal: space.lg,
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm,
        opacity: disabled ? 0.35 : 1,
      }, press.style, style]}
    >
      {icon ? <Ionicons name={icon} size={18} color={fg} /> : null}
      <Text style={[type.button, { color: fg }]}>{title}</Text>
    </AnimatedPressable>
  );
}

export function Input(props: TextInputProps) {
  const c = useColors();
  return (
    <TextInput
      placeholderTextColor={c.subtleFg}
      {...props}
      style={[type.body, {
        backgroundColor: c.fill, borderRadius: radius.md,
        paddingHorizontal: space.lg, paddingVertical: 14, color: c.fg,
      }, props.style]}
    />
  );
}

export function Chip({ label, on, onPress, icon, style }: {
  label: string; on: boolean; onPress: () => void;
  icon?: ReactNode; style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const press = usePressScale(0.95);
  return (
    <AnimatedPressable
      onPress={() => { tapped(); onPress(); }}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      style={[{
        flexDirection: 'row', alignItems: 'center', gap: 6,
        paddingHorizontal: space.lg, paddingVertical: 10,
        borderRadius: radius.pill,
        backgroundColor: on ? c.primary : c.fill,
      }, press.style, style]}
    >
      {icon}
      <Text style={[type.meta, { color: on ? c.primaryFg : c.fg, fontSize: 15 }]}>{label}</Text>
    </AnimatedPressable>
  );
}

/** The iOS segmented control: a grey trough, a white puck. */
export function Segmented<T extends string>({ value, options, onChange }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void;
}) {
  const c = useColors();
  return (
    <View style={{
      flexDirection: 'row', backgroundColor: c.fill, borderRadius: radius.md, padding: 3, gap: 3,
    }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            style={[{
              flex: 1, paddingVertical: 9, borderRadius: radius.sm + 2, alignItems: 'center',
              backgroundColor: on ? c.card : 'transparent',
            }, on && { ...lift, shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } }]}
          >
            <Text style={[type.meta, { color: on ? c.fg : c.mutedFg, fontSize: 14 }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Progress({ ratio, color }: { ratio: number; color?: string }) {
  const c = useColors();
  const pct = Math.max(0, Math.min(1, ratio)) * 100;
  const w = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(w, { toValue: pct, duration: 650, easing: ease, useNativeDriver: false }).start();
  }, [pct, w]);
  const width = w.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] });
  return (
    <View style={{ height: 6, borderRadius: radius.pill, backgroundColor: c.fill, overflow: 'hidden' }}>
      <Animated.View style={{ height: '100%', borderRadius: radius.pill, backgroundColor: color ?? c.primary, width }} />
    </View>
  );
}

/** An icon in a filled rounded square, the way an iOS app lists its items. */
export function CategoryIcon({ name, color, size = 18, tint }: {
  name?: string | null; color?: string; size?: number; tint?: string;
}) {
  const c = useColors();
  return (
    <View style={{
      width: size * 2.2, height: size * 2.2, borderRadius: radius.md,
      backgroundColor: tint ?? c.fill,
      alignItems: 'center', justifyContent: 'center',
    }}>
      <Ionicons
        name={(name as keyof typeof Ionicons.glyphMap) ?? 'pricetag'}
        size={size}
        color={color ?? c.fg}
      />
    </View>
  );
}

export function MonthNav({ label, onPrev, onNext }: {
  label: string; onPrev: () => void; onNext: () => void;
}) {
  const c = useColors();
  const btn = {
    width: 34, height: 34, borderRadius: radius.pill, backgroundColor: c.fill,
    alignItems: 'center' as const, justifyContent: 'center' as const,
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Pressable onPress={onPrev} style={btn} hitSlop={10}>
        <Ionicons name="chevron-back" size={17} color={c.fg} />
      </Pressable>
      <Text style={[type.header, { color: c.fg }]}>{label}</Text>
      <Pressable onPress={onNext} style={btn} hitSlop={10}>
        <Ionicons name="chevron-forward" size={17} color={c.fg} />
      </Pressable>
    </View>
  );
}

export function Empty({ icon, title, hint }: {
  icon: keyof typeof Ionicons.glyphMap; title: string; hint?: string;
}) {
  const c = useColors();
  return (
    <View style={{ alignItems: 'center', paddingVertical: 48, gap: space.sm }}>
      <View style={{
        width: 56, height: 56, borderRadius: radius.pill, backgroundColor: c.fill,
        alignItems: 'center', justifyContent: 'center',
      }}>
        <Ionicons name={icon} size={24} color={c.subtleFg} />
      </View>
      <Title style={{ fontSize: 17 }}>{title}</Title>
      {hint ? <Label style={{ textAlign: 'center', maxWidth: 260 }}>{hint}</Label> : null}
    </View>
  );
}

// --------------------------------------------------------------------- rows

import type { TxnRow } from './db';
import { formatDate, formatMoney } from './money';

export function TxnItem({ row, symbol, onPress, onLongPress, showDate = true }: {
  row: TxnRow; symbol: string; onPress?: () => void; onLongPress?: () => void;
  /** Off where the list already has a heading for the day. */
  showDate?: boolean;
}) {
  const c = useColors();
  const income = row.kind === 'income';
  // A transfer moved money, it did not make or spend it, so it stays grey.
  const transfer = !!row.transfer_group;
  const detail = [
    showDate && formatDate(row.date),
    transfer ? `${income ? 'into' : 'out of'} ${row.account_name}` : row.note && row.category_name,
  ].filter(Boolean).join(' · ');
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress ? () => { pressed(); onLongPress(); } : undefined}
      style={({ pressed: down }) => ({
        flexDirection: 'row', alignItems: 'center', gap: space.md,
        paddingVertical: 11, opacity: down ? 0.55 : 1,
      })}
    >
      <CategoryIcon name={transfer ? 'swap-horizontal' : row.icon} />
      <View style={{ flex: 1, gap: 1 }}>
        <Value numberOfLines={1}>
          {transfer ? (row.note || 'Transfer') : (row.note || row.category_name || 'Record')}
        </Value>
        {detail !== '' && (
          <Meta numberOfLines={1} style={{ color: c.subtleFg }}>{detail}</Meta>
        )}
      </View>
      <Num style={{ color: transfer ? c.subtleFg : income ? c.success : c.fg }}>
        {income ? '+' : '−'}{formatMoney(row.amount_minor, symbol)}
      </Num>
    </Pressable>
  );
}

import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * The room a scrolling screen keeps free under the floating tab bar.
 * A fixed number was too small on a phone with a gesture bar, so the last
 * row of every list sat under the glass.
 */
export function useTabSpace(): number {
  const insets = useSafeAreaInsets();
  // The capsule floats: its own height, the gap under it, and the inset.
  return BAR_HEIGHT + space.md + Math.max(insets.bottom, space.sm) + space.xl;
}

// ------------------------------------------------------------------- swipe

const REVEAL = 88;

/**
 * Drag a row left to uncover a delete button.
 *
 * ponytail: PanResponder and Animated, both built in. The gesture libraries
 * that do this properly want Reanimated, and Reanimated does not run in Expo
 * Go, which is still how this app is developed.
 */
export function SwipeRow({ children, onDelete, label = 'Delete' }: {
  children: ReactNode; onDelete: () => void; label?: string;
}) {
  const c = useColors();
  const x = useRef(new Animated.Value(0)).current;
  const open = useRef(false);

  const settle = (toValue: number) => {
    open.current = toValue !== 0;
    Animated.spring(x, { toValue, useNativeDriver: true, speed: 20, bounciness: 6 }).start();
  };

  const pan = useRef(
    PanResponder.create({
      // Horizontal only, and decisively so, or the list cannot scroll.
      onMoveShouldSetPanResponder: (_, g) =>
        Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderMove: (_, g) => {
        const from = open.current ? -REVEAL : 0;
        x.setValue(Math.min(0, Math.max(-REVEAL - 24, from + g.dx)));
      },
      onPanResponderRelease: (_, g) => {
        const from = open.current ? -REVEAL : 0;
        settle(from + g.dx < -REVEAL / 2 ? -REVEAL : 0);
      },
      onPanResponderTerminate: () => settle(0),
    }),
  ).current;

  return (
    <View>
      <View style={{
        position: 'absolute', right: 0, top: 0, bottom: 0, width: REVEAL,
        alignItems: 'center', justifyContent: 'center',
      }}>
        <Pressable
          onPress={() => { pressed(); settle(0); onDelete(); }}
          style={({ pressed }) => ({
            paddingHorizontal: space.md, paddingVertical: space.sm,
            borderRadius: radius.md, backgroundColor: c.destructive,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Text style={[type.meta, { color: '#FFFFFF' }]}>{label}</Text>
        </Pressable>
      </View>
      <Animated.View
        {...pan.panHandlers}
        style={{ backgroundColor: c.card, transform: [{ translateX: x }] }}
      >
        {children}
      </Animated.View>
    </View>
  );
}

/** A settings row with a switch. The whole row is the hit area. */
export function Toggle({ title, hint, value, onChange, disabled }: {
  title: string; hint?: string; value: boolean;
  onChange: (next: boolean) => void; disabled?: boolean;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => !disabled && onChange(!value)}
      style={({ pressed }) => ({
        flexDirection: 'row', alignItems: 'center', gap: space.md,
        paddingVertical: 12, opacity: disabled ? 0.4 : pressed ? 0.6 : 1,
      })}
    >
      <View style={{ flex: 1, gap: 1 }}>
        <Value>{title}</Value>
        {hint ? <Meta style={{ color: c.subtleFg }}>{hint}</Meta> : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ true: c.success, false: c.fillStrong }}
        thumbColor="#FFFFFF"
      />
    </Pressable>
  );
}


// ------------------------------------------------------------------- pages

/**
 * Swipe sideways to turn to the month or year beside this one.
 *
 * The page follows your thumb, tips away from you as it goes, and the next
 * one swings in from the other side — a page turning rather than a cut. The
 * tilt is small on purpose: a few degrees reads as paper, more reads as a
 * gimmick and makes the text hard to follow.
 *
 * ponytail: Animated and PanResponder, both built in, and every value here
 * runs on the native driver.
 */
export function SwipePages({ onPrev, onNext, enabled = true, children, style }: {
  onPrev: () => void;
  onNext: () => void;
  enabled?: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { width } = useWindowDimensions();
  const x = useRef(new Animated.Value(0)).current;
  const busy = useRef(false);

  // PanResponder is built once, so the handlers go through a ref or it would
  // keep calling the first render's versions forever.
  const latest = useRef({ onPrev, onNext, enabled, width });
  latest.current = { onPrev, onNext, enabled, width };

  const turn = (direction: -1 | 1) => {
    const { width: w } = latest.current;
    busy.current = true;
    Animated.timing(x, {
      toValue: direction * -w,
      duration: 190,
      easing: ease,
      useNativeDriver: true,
    }).start(() => {
      // Swap the content while it is off screen, then bring it back in from
      // the far side so the motion reads as one continuous turn.
      if (direction > 0) latest.current.onNext();
      else latest.current.onPrev();
      x.setValue(direction * w);
      Animated.spring(x, {
        toValue: 0,
        useNativeDriver: true,
        speed: 14,
        bounciness: 2,
      }).start(() => { busy.current = false; });
    });
  };

  const settle = () => {
    Animated.spring(x, { toValue: 0, useNativeDriver: true, speed: 18, bounciness: 6 }).start();
  };

  const pan = useRef(
    PanResponder.create({
      // Clearly sideways, or scrolling the page would turn it under your thumb.
      onMoveShouldSetPanResponder: (_, g) =>
        latest.current.enabled && !busy.current
        && Math.abs(g.dx) > 24 && Math.abs(g.dx) > Math.abs(g.dy) * 2.5,
      onPanResponderMove: (_, g) => {
        // Resistance, so a long drag never outruns the page.
        const w = latest.current.width;
        x.setValue(Math.sign(g.dx) * Math.min(Math.abs(g.dx) * 0.9, w * 0.6));
      },
      onPanResponderRelease: (_, g) => {
        const w = latest.current.width;
        const far = Math.abs(g.dx) > w * 0.22;
        const fast = Math.abs(g.vx) > 0.4;
        if (!far && !fast) return settle();
        tapped();
        // Dragging the page to the right reaches back in time.
        turn(g.dx > 0 ? -1 : 1);
      },
      onPanResponderTerminate: settle,
    }),
  ).current;

  const rotateY = x.interpolate({
    inputRange: [-width, 0, width],
    outputRange: ['6deg', '0deg', '-6deg'],
    extrapolate: 'clamp',
  });
  const opacity = x.interpolate({
    inputRange: [-width, -width * 0.35, 0, width * 0.35, width],
    outputRange: [0.25, 0.9, 1, 0.9, 0.25],
    extrapolate: 'clamp',
  });

  return (
    <Animated.View
      {...(enabled ? pan.panHandlers : {})}
      style={[
        { flex: 1, opacity, transform: [{ perspective: 900 }, { translateX: x }, { rotateY }] },
        style,
      ]}
    >
      {children}
    </Animated.View>
  );
}

/**
 * Where a floating button sits: clear above the tab bar capsule.
 *
 * It used to be worked out from useTabSpace, which is the room a *scrolling*
 * screen keeps free — a different measurement. That left the button four
 * pixels below the top of the bar at every inset, so it always sat on it.
 */
export function useFabBottom(): number {
  const insets = useSafeAreaInsets();
  return Math.max(insets.bottom, space.sm) + space.md + BAR_HEIGHT + space.md;
}
