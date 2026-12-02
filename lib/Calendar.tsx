import { Modal, Pressable, Text, View } from 'react-native';
import { formatMonth, monthGrid, monthOf, shiftMonth, todayIso } from './money';
import { lift, radius, space, type, useColors } from './theme';
import { Button, MonthNav } from './ui';
import { useState } from 'react';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * A month grid in a bottom sheet. ponytail: the two date-picker packages worth
 * having either fight the peer tree or draw a Material dialog on Android,
 * which is the look we are moving away from. A grid is this much code.
 */
export function DatePicker({ visible, value, onChange, onClose }: {
  visible: boolean;
  value: string;
  onChange: (iso: string) => void;
  onClose: () => void;
}) {
  const c = useColors();
  const [month, setMonth] = useState(monthOf(value || todayIso()));
  const today = todayIso();

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: c.scrim, justifyContent: 'flex-end' }}>
        <Pressable onPress={(e) => e.stopPropagation()}>
          <View style={[{
            backgroundColor: c.card,
            borderTopLeftRadius: radius.xxl, borderTopRightRadius: radius.xxl,
            padding: space.lg, paddingBottom: space.xxl, gap: space.lg,
            shadowColor: c.shadow,
          }, lift]}>
            <View style={{
              alignSelf: 'center', width: 38, height: 5,
              borderRadius: radius.pill, backgroundColor: c.fillStrong,
            }} />

            <MonthNav
              label={formatMonth(month)}
              onPrev={() => setMonth(shiftMonth(month, -1))}
              onNext={() => setMonth(shiftMonth(month, 1))}
            />

            <View style={{ flexDirection: 'row' }}>
              {DAYS.map((d) => (
                <Text key={d} style={[type.meta, {
                  flex: 1, textAlign: 'center', color: c.subtleFg,
                }]}>
                  {d}
                </Text>
              ))}
            </View>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: space.sm }}>
              {monthGrid(month).map((iso, i) => {
                if (!iso) return <View key={`blank${i}`} style={{ width: `${100 / 7}%`, height: 46 }} />;
                const on = iso === value;
                const isToday = iso === today;
                return (
                  <View key={iso} style={{ width: `${100 / 7}%`, height: 46, padding: 3 }}>
                    <Pressable
                      onPress={() => { onChange(iso); onClose(); }}
                      style={({ pressed }) => ({
                        flex: 1, borderRadius: radius.md,
                        alignItems: 'center', justifyContent: 'center',
                        backgroundColor: on ? c.primary : c.fill,
                        opacity: pressed ? 0.6 : 1,
                      })}
                    >
                      <Text style={[type.meta, {
                        fontSize: 15,
                        color: on ? c.primaryFg : isToday ? c.fg : c.mutedFg,
                      }]}>
                        {Number(iso.slice(-2))}
                      </Text>
                      {isToday && !on && (
                        <View style={{
                          position: 'absolute', bottom: 6,
                          width: 4, height: 4, borderRadius: 2, backgroundColor: c.destructive,
                        }} />
                      )}
                    </Pressable>
                  </View>
                );
              })}
            </View>

            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Button
                title="Today"
                variant="outline"
                onPress={() => { onChange(today); onClose(); }}
                style={{ flex: 1 }}
              />
              <Button title="Done" onPress={onClose} style={{ flex: 1 }} />
            </View>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
