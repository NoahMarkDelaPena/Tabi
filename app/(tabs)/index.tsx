import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  accountBalances, daySpend, getMeta, listBudgets, listRules, listTxns, monthTotals, totalSetAside,
} from '@/lib/db';
import { insights } from '@/lib/insights';
import { useQuery } from '@/lib/useQuery';
import { Wordmark } from '@/lib/Logo';
import { allowance, formatDate, formatMoney, formatMonth, monthOf, shiftMonth, todayIso } from '@/lib/money';
import { billsDue } from '@/lib/recurring';
import { NumberFlow } from '@/lib/NumberFlow';
import { lift, radius, space, type, useColors } from '@/lib/theme';
import {
  Card, CategoryIcon, Divider, Empty, Enter, Foot, Label, Meta, MonthNav, Num, Progress,
  ScreenHeader, SectionTitle, SwipePages, TxnItem, useFabBottom, useTabSpace, Value,
} from '@/lib/ui';

export default function Home() {
  const c = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tabSpace = useTabSpace();
  const fabBottom = useFabBottom();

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

  // Only for the month you are actually in. It is arithmetic on what is left,
  // not a guess at the rest of the month, so it cannot come out absurd.
  const today = todayIso();
  const thisMonth = month === monthOf(today);
  // Bills the repeating rules have not written yet. They are spoken for.
  const bills = useQuery((db) => billsDue(listRules(db), today), [today, month]) ?? [];
  const due = bills.reduce((n, b) => n + b.total_minor, 0);
  const budget = thisMonth && income > 0 ? allowance(month, today, income, expense, due) : null;
  const spentToday = useQuery((db) => daySpend(db, today), [today, month]) ?? 0;
  const cash = useQuery(
    (db) => accountBalances(db).reduce((n, a) => n + a.balance_minor, 0),
    [month],
  ) ?? 0;
  const notes = useQuery((db) => insights(db, today), [today]) ?? [];
  const [allNotes, setAllNotes] = useState(false);
  const setAside = useQuery((db) => totalSetAside(db), [month]) ?? 0;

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

            {/* "Left" is this month's income less its spending. Cash is what
                you actually hold, and goals lay claim to part of it. */}
            <Foot>
              <View style={{ gap: 2 }}>
                <Meta style={{ color: c.subtleFg }}>Cash on hand</Meta>
                <Value>{formatMoney(cash, symbol)}</Value>
              </View>
              <Pressable
                onPress={() => router.push('/goals')}
                hitSlop={10}
                style={({ pressed }) => ({ alignItems: 'flex-end', gap: 2, opacity: pressed ? 0.55 : 1 })}
              >
                <Meta style={{ color: c.subtleFg }}>
                  {setAside > 0 ? 'Free · set aside' : 'Goals'}
                </Meta>
                {setAside > 0 ? (
                  <Value>
                    {formatMoney(cash - setAside, symbol)}
                    <Meta style={{ color: c.subtleFg }}>{` · ${formatMoney(setAside, symbol)}`}</Meta>
                  </Value>
                ) : (
                  <Meta style={{ color: c.fg }}>Set some aside ›</Meta>
                )}
              </Pressable>
            </Foot>
          </Card>
        </Enter>

        {budget && (
          <Enter delay={100}>
            <Card>
              <Meta style={{ color: c.subtleFg }}>
                {budget.left_minor < 0 ? 'Over your income'
                  : budget.free_minor < 0 ? 'Short for your bills' : 'Safe to spend'}
              </Meta>
              {budget.free_minor >= 0 ? (
                <Text style={[type.title, { color: c.fg, marginTop: space.xs, lineHeight: 30 }]}>
                  <Text style={{ color: c.success }}>
                    {formatMoney(budget.per_day_minor, symbol)}
                  </Text>
                  {' a day for the rest of the month.'}
                </Text>
              ) : budget.left_minor >= 0 ? (
                <Text style={[type.title, { color: c.fg, marginTop: space.xs, lineHeight: 30 }]}>
                  {'Bills still to come are '}
                  <Text style={{ color: c.destructive }}>
                    {formatMoney(-budget.free_minor, symbol)}
                  </Text>
                  {' more than you have left.'}
                </Text>
              ) : (
                <Text style={[type.title, { color: c.fg, marginTop: space.xs, lineHeight: 30 }]}>
                  {'You are '}
                  <Text style={{ color: c.destructive }}>
                    {formatMoney(-budget.left_minor, symbol)}
                  </Text>
                  {' past what came in this month.'}
                </Text>
              )}
              <Foot>
                <Meta style={{ color: c.subtleFg, flexShrink: 1 }}>
                  {formatMoney(Math.abs(budget.left_minor), symbol)} {budget.left_minor < 0 ? 'over' : 'left'}
                  {due > 0 ? ` · ${formatMoney(due, symbol)} in bills` : ''}
                </Meta>
                <Meta style={{ color: c.subtleFg }}>
                  {budget.days_left} {budget.days_left === 1 ? 'day' : 'days'} to go
                </Meta>
              </Foot>
            </Card>
          </Enter>
        )}

        {thisMonth && bills.length > 0 && (
          <Enter delay={110}>
            <SectionTitle
              count={bills.length}
              right={<Meta style={{ color: c.subtleFg }}>{formatMoney(due, symbol)}</Meta>}
            >
              Bills to come
            </SectionTitle>
            <Card style={{ paddingVertical: space.sm }}>
              {bills.map(({ rule, dates, total_minor }, i) => (
                <View key={rule.id}>
                  {i > 0 && <Divider inset={52} />}
                  <Pressable
                    onPress={() => router.push('/rule')}
                    style={({ pressed }) => ({
                      flexDirection: 'row', alignItems: 'center', gap: space.md,
                      paddingVertical: 11, opacity: pressed ? 0.55 : 1,
                    })}
                  >
                    <CategoryIcon name={rule.icon} />
                    <View style={{ flex: 1, gap: 1 }}>
                      <Value numberOfLines={1}>{rule.note || rule.category_name || 'Bill'}</Value>
                      <Meta style={{ color: c.subtleFg }}>
                        {formatDate(dates[0])}
                        {dates.length > 1 ? ` · first of ${dates.length}` : ''}
                      </Meta>
                    </View>
                    <Num>{formatMoney(total_minor, symbol)}</Num>
                  </Pressable>
                </View>
              ))}
            </Card>
          </Enter>
        )}

        {thisMonth && notes.length > 0 && (
          <Enter delay={115}>
            <SectionTitle
              count={notes.length}
              right={notes.length > 3 && (
                <Pressable onPress={() => setAllNotes((v) => !v)} hitSlop={10}>
                  <Meta style={{ color: c.fg }}>{allNotes ? 'Show less' : 'Show all'}</Meta>
                </Pressable>
              )}
            >
              Insights
            </SectionTitle>
            <Card style={{ paddingVertical: space.sm }}>
              {(allNotes ? notes : notes.slice(0, 3)).map((n, i) => (
                <View key={n.id}>
                  {i > 0 && <Divider inset={52} />}
                  <Pressable
                    // A fresh stamp, so Records opens on this even the second time.
                    onPress={() => router.push(
                      (n.href.includes('?') ? `${n.href}&at=${Date.now()}` : n.href) as never,
                    )}
                    style={({ pressed }) => ({
                      flexDirection: 'row', alignItems: 'center', gap: space.md,
                      paddingVertical: 11, opacity: pressed ? 0.55 : 1,
                    })}
                  >
                    <CategoryIcon
                      name={n.icon}
                      color={n.tone === 'warn' ? c.warning : n.tone === 'good' ? c.success : c.fg}
                    />
                    <Value style={{ flex: 1 }}>{n.text}</Value>
                  </Pressable>
                </View>
              ))}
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
      </SwipePages>

      <Pressable
        onPress={() => router.push('/txn')}
        style={({ pressed }) => [{
          position: 'absolute', right: space.lg, bottom: fabBottom,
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
