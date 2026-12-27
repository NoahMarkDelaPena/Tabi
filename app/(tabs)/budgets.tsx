import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { budgetsToCopy, getMeta, listBudgets, setBudget, type BudgetRow } from '@/lib/db';
import { useQuery } from '@/lib/useQuery';
import { toast } from '@/lib/feedback';
import { formatMoney, formatMonth, monthOf, parseAmount, shiftMonth, toInput, todayIso } from '@/lib/money';
import { NumberFlow } from '@/lib/NumberFlow';
import { lift, radius, space, type, useColors } from '@/lib/theme';
import {
  Button, Card, CategoryIcon, Divider, Enter, Foot, Input, Label, Meta, MonthNav,
  Progress, ScreenHeader, SectionTitle, SwipePages, Title, useTabSpace, Value,
} from '@/lib/ui';

export default function Budgets() {
  const c = useColors();
  const db = useSQLiteContext();
  const insets = useSafeAreaInsets();
  const tabSpace = useTabSpace();

  const [month, setMonth] = useState(monthOf(todayIso()));
  const [tick, setTick] = useState(0);
  const [editing, setEditing] = useState<BudgetRow | null>(null);
  const [draft, setDraft] = useState('');

  const symbol = useQuery((db) => getMeta(db, 'currency', '₱')) ?? '₱';
  const rollover = useQuery((db) => getMeta(db, 'rollover', '0') === '1', [tick]) ?? false;
  const rows = useQuery((db) => listBudgets(db, month, rollover), [month, tick, rollover]) ?? [];

  const copyable = useQuery((db) => budgetsToCopy(db, month), [month, tick]) ?? [];

  const planned = rows.reduce((n, r) => n + r.amount_minor, 0);
  const spent = rows.reduce((n, r) => n + (r.amount_minor > 0 ? r.spent_minor : 0), 0);
  const set = rows.filter((r) => r.amount_minor > 0);
  const over = spent > planned && planned > 0;

  function open(row: BudgetRow) {
    setEditing(row);
    setDraft(row.amount_minor > 0 ? toInput(row.amount_minor) : '');
  }

  function save() {
    if (!editing) return;
    const minor = parseAmount(draft) ?? 0;
    setBudget(db, editing.category_id, month, minor);
    toast(minor > 0 ? `${editing.name} set to ${formatMoney(minor, symbol)}` : `${editing.name} budget removed`);
    setEditing(null);
    setTick((t) => t + 1);
  }

  function copyLastMonth() {
    for (const b of copyable) setBudget(db, b.category_id, month, b.set_minor);
    setTick((t) => t + 1);
    toast(`Copied ${copyable.length} ${copyable.length === 1 ? 'budget' : 'budgets'}`);
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <SwipePages
        onPrev={() => setMonth((m) => shiftMonth(m, -1))}
        onNext={() => setMonth((m) => shiftMonth(m, 1))}
      >
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: space.lg, paddingTop: insets.top + space.md,
          paddingBottom: tabSpace, gap: space.xl,
        }}
        showsVerticalScrollIndicator={false}
      >
        <ScreenHeader
          name="Budgets"
          right={<Meta style={{ color: c.subtleFg }}>{set.length} of {rows.length}</Meta>}
        />

        <Enter delay={20}>
          <MonthNav
            label={formatMonth(month)}
            onPrev={() => setMonth(shiftMonth(month, -1))}
            onNext={() => setMonth(shiftMonth(month, 1))}
          />
        </Enter>

        <Enter delay={40} style={{ alignItems: 'center' }}>
          <Label>Spent of planned</Label>
          <View style={{ marginTop: space.xs }}>
            <NumberFlow
              value={formatMoney(spent, symbol)}
              size={44}
              color={over ? c.destructive : c.fg}
            />
          </View>
        </Enter>

        <Enter delay={80}>
          <Card>
            {planned > 0 ? (
              <Progress ratio={spent / planned} color={over ? c.destructive : c.primary} />
            ) : (
              <Label>No budgets this month yet.</Label>
            )}
            <Foot>
              <Meta style={{ color: c.subtleFg }}>Planned</Meta>
              <Meta style={{ color: c.fg }}>{formatMoney(planned, symbol)}</Meta>
            </Foot>
          </Card>
        </Enter>

        {copyable.length > 0 && (
          <Enter delay={120}>
            <Button
              title={set.length === 0 ? 'Copy last month' : `Copy ${copyable.length} more from last month`}
              variant="outline"
              icon="copy-outline"
              onPress={copyLastMonth}
            />
          </Enter>
        )}

        <View>
          <SectionTitle count={rows.length}>Categories</SectionTitle>
          <Card style={{ paddingVertical: space.sm }}>
            {rows.map((b, i) => {
              const has = b.amount_minor > 0;
              const ratio = has ? b.spent_minor / b.amount_minor : 0;
              const rowOver = ratio > 1;
              return (
                <Enter key={b.category_id} delay={Math.min(i, 8) * 25}>
                  {i > 0 && <Divider inset={56} />}
                  <Pressable
                    onPress={() => open(b)}
                    style={({ pressed }) => ({ paddingVertical: 12, gap: 9, opacity: pressed ? 0.55 : 1 })}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                      <CategoryIcon name={b.icon} />
                      <View style={{ flex: 1, gap: 1 }}>
                        <Value>{b.name}</Value>
                        <Meta style={{ color: c.subtleFg }}>
                          {has
                            ? `${formatMoney(b.spent_minor, symbol)} of ${formatMoney(b.amount_minor, symbol)}`
                              + (b.rolled_minor > 0 ? ` · ${formatMoney(b.rolled_minor, symbol)} rolled over` : '')
                            : 'No budget'}
                        </Meta>
                      </View>
                      {has && (
                        <Meta style={{ color: rowOver ? c.destructive : c.mutedFg }}>
                          {rowOver ? '+' : ''}{formatMoney(Math.abs(b.amount_minor - b.spent_minor), symbol)}
                        </Meta>
                      )}
                    </View>
                    {has && (
                      <Progress
                        ratio={ratio}
                        color={rowOver ? c.destructive : ratio > 0.85 ? c.warning : c.primary}
                      />
                    )}
                  </Pressable>
                </Enter>
              );
            })}
          </Card>
          <Label style={{ marginTop: space.sm, paddingHorizontal: space.xs }}>
            Tap a category to set or clear its budget.
          </Label>
        </View>
      </ScrollView>
      </SwipePages>

      <Modal visible={!!editing} transparent animationType="fade" onRequestClose={() => setEditing(null)}>
        <Pressable
          onPress={() => setEditing(null)}
          style={{ flex: 1, backgroundColor: c.scrim, justifyContent: 'center', padding: space.xl }}
        >
          <Pressable onPress={(e) => e.stopPropagation()}>
            <View style={[{
              backgroundColor: c.card, borderRadius: radius.xl, padding: space.xl, gap: space.md,
              shadowColor: c.shadow,
            }, lift]}>
              <View style={{ alignItems: 'center' }}>
                <Meta style={{ color: c.subtleFg }}>{formatMonth(month)}</Meta>
                <Title style={{ marginTop: 2 }}>{editing?.name}</Title>
              </View>
              <Input
                value={draft}
                onChangeText={setDraft}
                keyboardType="decimal-pad"
                placeholder="0.00"
                autoFocus
                style={[type.num, { fontSize: 26, textAlign: 'center', paddingVertical: space.lg }]}
              />
              <Label style={{ textAlign: 'center' }}>Leave it empty to remove the budget.</Label>
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <Button title="Cancel" variant="outline" onPress={() => setEditing(null)} style={{ flex: 1 }} />
                <Button title="Save" onPress={save} style={{ flex: 1 }} />
              </View>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
