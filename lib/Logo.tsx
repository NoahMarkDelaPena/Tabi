import { Text, View } from 'react-native';
import { font, useColors } from './theme';

// The same numbers as brand/build.mjs. Four rules, each a little narrower,
// the last one a hairline: what you spend, down to what you set aside.
const WIDTHS = [17, 11, 6, 2.5];
const GAP = 7;
const BOX_HEIGHT = 60;

export function Mark({ height = 16, color }: { height?: number; color?: string }) {
  const c = useColors();
  const tone = color ?? c.fg;
  const u = height / BOX_HEIGHT;
  // Under ~22px the hairline rule is thinner than a pixel and the mark reads
  // as a barcode. Three rules keep the step visible. BRAND.md says the same.
  const widths = height < 22 ? WIDTHS.slice(0, 3) : WIDTHS;
  return (
    <View style={{ flexDirection: 'row', height, alignItems: 'stretch' }}>
      {widths.map((w, i) => (
        <View
          key={w}
          style={{
            width: Math.max(w * u, 1.5),
            marginLeft: i === 0 ? 0 : GAP * u,
            borderRadius: Math.min(w / 2, 2) * u,
            backgroundColor: tone,
          }}
        />
      ))}
    </View>
  );
}

/** The mark beside the name. The name is always lowercase. */
export function Wordmark({ height = 15, color }: { height?: number; color?: string }) {
  const c = useColors();
  const tone = color ?? c.fg;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: height * 0.5 }}>
      <Mark height={height} color={tone} />
      <Text style={{
        fontFamily: font.medium,
        fontSize: height * 1.15,
        letterSpacing: height * -0.045,
        color: tone,
      }}>
        tabi
      </Text>
    </View>
  );
}
