import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { daySpend, getMeta, listBudgets, listTxns, monthTotals } from '@/lib/db';
import { useQuery } from '@/lib/useQuery';
import { Wordmark } from '@/lib/Logo';
import { formatMoney, formatMonth, monthOf, project, shiftMonth, todayIso } from '@/lib/money';
import { NumberFlow } from '@/lib/NumberFlow';
import { lift, radius, space, type, useColors } from '@/lib/theme';
import {
  Card, Divider, Empty, Enter, Foot, Label, Meta, MonthNav, Num, Progress,
  ScreenHeader, SectionTitle, TxnItem, useTabSpace, Value,
} from '@/lib/ui';

export default function Home() {
  const c = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tabSpace = useTabSpace();
  const [month, setMonth] = useState(monthOf(todayIso()));

  const symbol = useQuery((db) => getMeta(db, 'currency', '₱')) ?? '₱';
  const totals = useQuery((db) => monthTotals(db, month), [month]);
  const recent = useQuery((db) => listTxns(db, { limit: 6 }), [month]) ?? [];
  const budgets = (useQuery((db) => listBudgets(db, month), [month]) ?? [])
    .filter((b) => b.amount_minor > 0)
    .slice(0, 4);

  const expense = totals?.expense ?? 0;
  const income = totals?.income ?? 0;
  const left = income - expense;

  // Only for the month you are actually in, and not in its first days: rent
  // lands on day one and would make day two look like a catastrophe.
  const today = todayIso();
  const thisMonth = month === monthOf(today);
  const dayOfMonth = Number(today.slice(-2));
  const forecast = thisMonth && expense > 0 && dayOfMonth >= 3
    ? project(month, today, income, expense)
    : null;
  const spentToday = useQuery((db) => daySpend(db, today), [today, month]) ?? 0;

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: space.lg, paddingTop: insets.top + space.md,
          paddingBottom: tabSpace, gap: space.xl,
        }}
        showsVerticalScrollIndicator={false}
      >
        <ScreenHeader name={<Wordmark height={22} />} />

        <Enter delay={20}>
          <MonthNav
            label={formatMonth(month)}
            onPrev={() => setMonth(shiftMonth(month, -1))}
            onNext={() => setMonth(shiftMonth(month, 1))}
          />
        </Enter>

        {/* The hero number, the way the reference does it: huge and centred. */}
        <Enter delay={40} style={{ alignItems: 'center', paddingTop: space.md }}>
          <Label style={{ color: c.mutedFg }}>Total spending</Label>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginTop: space.xs }}>
            <NumberFlow value={formatMoney(expense, symbol)} size={48} />
            <Text style={[type.title, { color: c.subtleFg, marginBottom: 10 }]}>/m</Text>
          </View>

          {/* The tightest loop there is: what today has cost, against the pace. */}
          {thisMonth && (
            <Meta style={{ color: c.subtleFg, marginTop: space.xs }}>
              {spentToday > 0 ? `${formatMoney(spentToday, symbol)} today` : 'Nothing today'}
              {forecast ? ` · ${formatMoney(forecast.per_day_minor, symbol)} a day on average` : ''}
            </Meta>
          )}

          <Pressable
            onPress={() => router.push('/report')}
            hitSlop={10}
            style={({ pressed }) => ({
              flexDirection: 'row', alignItems: 'center', gap: 2,
              marginTop: space.sm, opacity: pressed ? 0.55 : 1,
            })}
          >
            <Meta style={{ color: c.fg }}>See where it went</Meta>
            <Ionicons name="chevron-forward" size={14} color={c.fg} />
          </Pressable>
        </Enter>

        <Enter delay={80}>
          <Card>
            <View style={{ flexDirection: 'row' }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Meta style={{ color: c.subtleFg }}>Income</Meta>
                <Num style={{ color: c.success, fontSize: 19 }}>{formatMoney(income, symbol)}</Num>
              </View>
              <View style={{ flex: 1, gap: 2, alignItems: 'flex-end' }}>
                <Meta style={{ color: c.subtleFg }}>Left</Meta>
                <Num style={{ color: left < 0 ? c.destructive : c.fg, fontSize: 19 }}>
                  {formatMoney(left, symbol)}
                </Num>
              </View>
            </View>
          </Card>
        </Enter>

        {forecast && (
          <Enter delay={100}>
            <Card>
              <Meta style={{ color: c.subtleFg }}>At this pace</Meta>
              <Text style={[type.title, { color: c.fg, marginTop: space.xs, lineHeight: 30 }]}>
                You will end the month with{' '}
                <Text style={{ color: forecast.end_minor < 0 ? c.destructive : c.success }}>
                  {formatMoney(forecast.end_minor, symbol)}
                </Text>.
              </Text>
              <Foot>
                <Meta style={{ color: c.subtleFg }}>
                  {formatMoney(forecast.per_day_minor, symbol)} a day
                </Meta>
                <Meta style={{ color: c.subtleFg }}>
                  {forecast.days_left} {forecast.days_left === 1 ? 'day' : 'days'} left
                </Meta>
              </Foot>
            </Card>
          </Enter>
        )}

        {budgets.length > 0 && (
          <Enter delay={120}>
            <SectionTitle count={budgets.length}>Budgets</SectionTitle>
            <Card style={{ gap: space.lg }}>
              {budgets.map((b) => {
                const ratio = b.spent_minor / b.amount_minor;
                const over = ratio > 1;
                return (
                  <View key={b.category_id} style={{ gap: 8 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
                      <Value>{b.name}</Value>
                      <Meta style={{ color: over ? c.destructive : c.subtleFg }}>
                        {formatMoney(b.spent_minor, symbol)} / {formatMoney(b.amount_minor, symbol)}
                      </Meta>
                    </View>
                    <Progress
                      ratio={ratio}
                      color={over ? c.destructive : ratio > 0.85 ? c.warning : c.primary}
                    />
                  </View>
                );
              })}
            </Card>
          </Enter>
        )}

        <Enter delay={160}>
          <SectionTitle
            count={recent.length}
            right={
              <Pressable onPress={() => router.push('/txns')} hitSlop={10}>
                <Meta style={{ color: c.fg }}>See all</Meta>
              </Pressable>
            }
          >
            Recent
          </SectionTitle>
          <Card style={{ paddingVertical: space.sm }}>
            {recent.length === 0 ? (
              <Empty
                icon="receipt-outline"
                title="Nothing yet"
                hint="Tap the plus to write down your first expense."
              />
            ) : (
              recent.map((t, i) => (
                <View key={t.id}>
                  {i > 0 && <Divider inset={52} />}
                  <TxnItem
                    row={t}
                    symbol={symbol}
                    onPress={() => router.push(`/txn?id=${t.id}`)}
                    onLongPress={t.transfer_group ? undefined : () => router.push(`/txn?copy=${t.id}`)}
                  />
                </View>
              ))
            )}
          </Card>
        </Enter>

      </ScrollView>

      <Pressable
        onPress={() => router.push('/txn')}
        style={({ pressed }) => [{
          position: 'absolute', right: space.lg, bottom: tabSpace - 28,
          width: 60, height: 60, borderRadius: radius.pill,
          alignItems: 'center', justifyContent: 'center',
          backgroundColor: c.primary,
          transform: [{ scale: pressed ? 0.93 : 1 }],
        }, lift, { shadowOpacity: 0.22, shadowRadius: 14 }]}
      >
        <Ionicons name="add" size={30} color={c.primaryFg} />
      </Pressable>
    </View>
  );
}
