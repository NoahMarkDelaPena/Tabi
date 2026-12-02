import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { Animated, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Toast, { BaseToastProps } from 'react-native-toast-message';
import { failed, warned, worked } from './haptics';
import { ease, lift, radius, space, type, useColors } from './theme';

// Alert.alert draws a Material dialog on Android and an iOS one on iOS, and a
// toast on Android is a grey system pill. Both fight the look. These two draw
// the same on every phone.
//
// ponytail: one module-level host, called like Alert.alert. A context and a
// hook would be the same thing with more wiring.

export type DialogAction = {
  label: string;
  onPress?: () => void;
  destructive?: boolean;
  cancel?: boolean;
};

export type DialogOptions = {
  title: string;
  message?: string;
  actions: DialogAction[];
};

let open: ((o: DialogOptions) => void) | null = null;

/** Ask the user something. Draws the same on iOS and on Android. */
export function confirm(options: DialogOptions) {
  open?.(options);
}

export function DialogHost() {
  const c = useColors();
  const [options, setOptions] = useState<DialogOptions | null>(null);
  const t = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    open = setOptions;
    return () => { open = null; };
  }, []);

  useEffect(() => {
    t.setValue(0);
    if (options) {
      Animated.timing(t, { toValue: 1, duration: 220, easing: ease, useNativeDriver: true }).start();
    }
  }, [options, t]);

  const close = (run?: () => void) => {
    setOptions(null);
    // Let the modal go before the action runs, so a screen can navigate away.
    if (run) setTimeout(run, 0);
  };

  const side = options ? options.actions.length === 2 : false;

  return (
    <Modal visible={!!options} transparent animationType="fade" onRequestClose={() => close()}>
      <Pressable
        onPress={() => close(options?.actions.find((a) => a.cancel)?.onPress)}
        style={{ flex: 1, backgroundColor: c.scrim, alignItems: 'center', justifyContent: 'center', padding: space.xl }}
      >
        <Animated.View style={{
          width: '100%', maxWidth: 320,
          opacity: t,
          transform: [{ scale: t.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }],
        }}>
          <Pressable onPress={(e) => e.stopPropagation()}>
            <View style={[{
              backgroundColor: c.card, borderRadius: radius.xl, padding: space.xl, gap: space.sm,
              shadowColor: c.shadow,
            }, lift]}>
              <Text style={[type.title, { color: c.fg, textAlign: 'center' }]}>{options?.title}</Text>
              {options?.message ? (
                <Text style={[type.label, { color: c.mutedFg, textAlign: 'center', lineHeight: 20 }]}>
                  {options.message}
                </Text>
              ) : null}
              <View style={{
                flexDirection: side ? 'row' : 'column', gap: space.sm, marginTop: space.md,
              }}>
                {options?.actions.map((a) => (
                  <Pressable
                    key={a.label}
                    onPress={() => close(a.onPress)}
                    style={({ pressed }) => ({
                      flex: side ? 1 : undefined,
                      paddingVertical: 14, borderRadius: radius.md, alignItems: 'center',
                      backgroundColor: a.destructive ? c.destructive : a.cancel ? c.fill : c.primary,
                      opacity: pressed ? 0.75 : 1,
                    })}
                  >
                    <Text style={[type.button, {
                      color: a.destructive ? '#FFFFFF' : a.cancel ? c.fg : c.primaryFg,
                    }]}>
                      {a.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </Pressable>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

// -------------------------------------------------------------------- toast

type Kind = 'done' | 'warn' | 'fail';

export type ToastAction = { label: string; onPress: () => void };

const ICONS: Record<Kind, keyof typeof Ionicons.glyphMap> = {
  done: 'checkmark-circle',
  warn: 'alert-circle',
  fail: 'close-circle',
};

function Pill({ kind, text1, text2, props }: BaseToastProps & { kind: Kind; props?: { action?: ToastAction } }) {
  const c = useColors();
  const tone = kind === 'done' ? c.success : kind === 'warn' ? c.warning : c.destructive;
  const action = props?.action;
  return (
    <View style={[{
      flexDirection: 'row', alignItems: 'center', gap: space.md,
      backgroundColor: c.card, borderRadius: radius.lg,
      paddingVertical: space.md, paddingLeft: space.lg,
      paddingRight: action ? space.sm : space.lg,
      marginHorizontal: space.lg, shadowColor: c.shadow,
    }, lift]}>
      <Ionicons name={ICONS[kind]} size={22} color={tone} />
      <View style={{ flex: 1 }}>
        <Text style={[type.strong, { color: c.fg }]} numberOfLines={1}>{text1}</Text>
        {text2 ? (
          <Text style={[type.meta, { color: c.mutedFg }]} numberOfLines={2}>{text2}</Text>
        ) : null}
      </View>
      {action && (
        <Pressable
          onPress={() => { Toast.hide(); action.onPress(); }}
          style={({ pressed }) => ({
            paddingHorizontal: space.lg, paddingVertical: space.sm,
            borderRadius: radius.md, backgroundColor: c.fill,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Text style={[type.meta, { color: c.fg, fontSize: 15 }]}>{action.label}</Text>
        </Pressable>
      )}
    </View>
  );
}

export const toastConfig = {
  done: (p: BaseToastProps) => <Pill {...p} kind="done" />,
  warn: (p: BaseToastProps) => <Pill {...p} kind="warn" />,
  fail: (p: BaseToastProps) => <Pill {...p} kind="fail" />,
};

/**
 * A short message that goes away by itself. With an action it stays longer,
 * because somebody has to read it and decide.
 */
export function toast(text1: string, text2?: string, kind: Kind = 'done', action?: ToastAction) {
  (kind === 'done' ? worked : kind === 'warn' ? warned : failed)();
  Toast.show({
    type: kind, text1, text2,
    props: { action },
    position: 'bottom', bottomOffset: 112,
    visibilityTime: action ? 5000 : 2600,
  });
}

export function ToastHost() {
  return <Toast config={toastConfig} />;
}
