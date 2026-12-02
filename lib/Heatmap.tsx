import { Text, View } from 'react-native';
import { formatMoney, monthGrid } from './money';
import { radius, space, type, useColors } from './theme';
import { Meta } from './ui';

const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/**
 * A month of days, each shaded by what it cost. Weekends and paydays show up
 * without anybody having to read a number.
 *
 * ponytail: five steps, not a gradient. The eye cannot read a continuous
 * scale off a 30px square, and five buckets are enough to see the shape.
 */
export function Heatmap({ spend, month, symbol }: {
  /** date -> minor units */
  spend: Map<string, number>;
  month: string;
  symbol: string;
}) {
  const c = useColors();
  const most = Math.max(1, ...spend.values());
  const total = [...spend.values()].reduce((n, v) => n + v, 0);

  const step = (minor: number) => {
    if (!minor) return 0;
    return Math.min(5, Math.ceil((minor / most) * 5));
  };
  // Light mode darkens as it climbs, dark mode brightens. Same five steps.
  const SHADE = ['0', '0.14', '0.30', '0.48', '0.68', '1'];

  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row' }}>
        {DAYS.map((d, i) => (
          <Text key={i} style={[type.meta, { flex: 1, textAlign: 'center', color: c.subtleFg }]}>
            {d}
          </Text>
        ))}
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 4 }}>
        {monthGrid(month).map((iso, i) => {
          if (!iso) return <View key={`blank${i}`} style={{ width: `${100 / 7}%`, height: 38 }} />;
          const minor = spend.get(iso) ?? 0;
          const level = step(minor);
          return (
            <View key={iso} style={{ width: `${100 / 7}%`, height: 38, padding: 2 }}>
              <View style={{
                flex: 1, borderRadius: radius.sm,
                alignItems: 'center', justifyContent: 'center',
                backgroundColor: level === 0 ? c.fill : c.primary,
                opacity: level === 0 ? 1 : Number(SHADE[level]),
              }}>
                <Text style={[type.meta, {
                  fontSize: 11,
                  color: level >= 3 ? c.primaryFg : level === 0 ? c.subtleFg : c.fg,
                }]}>
                  {Number(iso.slice(-2))}
                </Text>
              </View>
            </View>
          );
        })}
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Meta style={{ color: c.subtleFg, flex: 1 }}>
          {spend.size === 0
            ? 'nothing spent this month'
            : `${spend.size} ${spend.size === 1 ? 'day' : 'days'} · ${formatMoney(total, symbol)}`}
        </Meta>
        <Meta style={{ color: c.subtleFg }}>less</Meta>
        {[1, 2, 3, 4, 5].map((level) => (
          <View
            key={level}
            style={{
              width: 12, height: 12, borderRadius: 3,
              backgroundColor: c.primary, opacity: Number(SHADE[level]),
            }}
          />
        ))}
        <Meta style={{ color: c.subtleFg }}>more</Meta>
      </View>
    </View>
  );
}
