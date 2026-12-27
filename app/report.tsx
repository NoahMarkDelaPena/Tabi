import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { dailySpend, getMeta, spendByCategory, type Kind } from '@/lib/db';
import { useQuery } from '@/lib/useQuery';
import { Heatmap } from '@/lib/Heatmap';
import {
  allRange, changePct, formatMoney, formatMonth, monthOf, monthRange, shiftMonth,
  shiftYear, todayIso, yearOf, yearRange,
} from '@/lib/money';
import { NumberFlow } from '@/lib/NumberFlow';
import { space, useColors } from '@/lib/theme';
import {
  Card, CategoryIcon, Divider, Empty, Enter, Label, Meta, MonthNav, Num,
  Progress, SectionTitle, Segmented, SwipePages, Value,
} from '@/lib/ui';

type Span = 'month' | 'year' | 'all';

// Swiping turns whichever span the picker is on. All time has nowhere to go.
export default function Report() {
  const c = useColors();
  const router = useRouter();
  const [span, setSpan] = useState<Span>('month');
  const [month, setMonth] = useState(monthOf(todayIso()));
  const [year, setYear] = useState(yearOf(todayIso()));
  const [kind, setKind] = useState<Kind>('expense');


  // One span, whatever the picker says. Everything below reads this.
  const range = span === 'month' ? monthRange(month)
    : span === 'year' ? yearRange(year) : allRange();
  const earlier = span === 'month' ? monthRange(shiftMonth(month, -1))
    : span === 'year' ? yearRange(shiftYear(year, -1)) : null;

  const symbol = useQuery((db) => getMeta(db, 'currency', '₱')) ?? '₱';
  const rows = useQuery((db) => spendByCategory(db, range, kind), [range.from, range.to, kind]) ?? [];
  const before = useQuery(
    (db) => (earlier ? spendByCategory(db, earlier, kind) : []),
    [earlier?.from, kind],
  ) ?? [];
  const days = useQuery(
    (db) => (span === 'month' ? dailySpend(db, range.from, range.to) : []),
    [range.from, span],
  ) ?? [];

  const total = rows.reduce((n, r) => n + r.total_minor, 0);
  const beforeTotal = before.reduce((n, r) => n + r.total_minor, 0);
  const biggest = rows[0]?.total_minor ?? 0;
  const change = earlier ? changePct(total, beforeTotal) : null;
  const heat = new Map(days.map((d) => [d.date, d.total_minor]));

  return (
    <SwipePages
      enabled={span !== 'all'}
      onPrev={() => (span === 'month' ? setMonth((m) => shiftMonth(m, -1)) : setYear((y) => shiftYear(y, -1)))}
      onNext={() => (span === 'month' ? setMonth((m) => shiftMonth(m, 1)) : setYear((y) => shiftYear(y, 1)))}
      style={{ backgroundColor: c.background }}
    >
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={{ padding: space.lg, gap: space.xl, paddingBottom: space.xxl }}
      showsVerticalScrollIndicator={false}
    >
      <Enter>
        <Segmented<Span>
          value={span}
          onChange={setSpan}
          options={[
            { value: 'month', label: 'Month' },
            { value: 'year', label: 'Year' },
            { value: 'all', label: 'All time' },
          ]}
        />
      </Enter>

      {span === 'month' && (
        <MonthNav
          label={formatMonth(month)}
          onPrev={() => setMonth(shiftMonth(month, -1))}
          onNext={() => setMonth(shiftMonth(month, 1))}
        />
      )}
      {span === 'year' && (
        <MonthNav
          label={year}
          onPrev={() => setYear(shiftYear(year, -1))}
          onNext={() => setYear(shiftYear(year, 1))}
        />
      )}

      <Enter delay={40} style={{ alignItems: 'center' }}>
        <Label>{kind === 'expense' ? 'Spent' : 'Earned'} · {range.label}</Label>
        <View style={{ marginTop: space.xs }}>
          <NumberFlow
            value={formatMoney(total, symbol)}
            size={44}
            color={kind === 'income' ? c.success : c.fg}
          />
        </View>
        <Meta style={{ color: c.subtleFg, marginTop: space.xs }}>
          {rows.length === 0
            ? 'nothing yet'
            : `across ${rows.length} ${rows.length === 1 ? 'category' : 'categories'}`}
        </Meta>
        {change !== null && change !== 0 && (
          <Meta style={{
            marginTop: space.xs,
            // Spending more is bad news; earning more is good news.
            color: (kind === 'expense') === (change > 0) ? c.destructive : c.success,
          }}>
            {Math.abs(change)}% {change > 0 ? 'more' : 'less'} than the {span} before
          </Meta>
        )}
      </Enter>

      <Enter delay={60}>
        <Segmented<Kind>
          value={kind}
          onChange={setKind}
          options={[
            { value: 'expense', label: 'Spent' },
            { value: 'income', label: 'Earned' },
          ]}
        />
      </Enter>

      {span === 'month' && kind === 'expense' && (
        <Enter delay={80}>
          <SectionTitle>Day by day</SectionTitle>
          <Card>
            <Heatmap spend={heat} month={month} symbol={symbol} />
          </Card>
        </Enter>
      )}

      <View>
        <SectionTitle count={rows.length}>Where it went</SectionTitle>
        <Card style={{ paddingVertical: space.sm }}>
          {rows.length === 0 ? (
            <Empty
              icon="pie-chart-outline"
              title="Nothing here"
              hint="Add a record, or look at another span of time."
            />
          ) : (
            rows.map((r, i) => {
              const share = total > 0 ? r.total_minor / total : 0;
              return (
                <Enter key={r.category_id ?? 'none'} delay={Math.min(i, 8) * 30}>
                  {i > 0 && <Divider inset={56} />}
                  <Pressable
                    // A bucket with no category has nothing to filter by.
                    disabled={!r.category_id}
                    onPress={() => {
                      const period = span === 'month' ? month : span === 'year' ? year : 'all';
                      router.push(`/txns?category=${r.category_id}&period=${period}&at=${Date.now()}`);
                    }}
                    style={({ pressed }) => ({ paddingVertical: 12, gap: 9, opacity: pressed ? 0.55 : 1 })}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                      <CategoryIcon name={r.icon} />
                      <View style={{ flex: 1, gap: 1 }}>
                        <Value numberOfLines={1}>{r.name}</Value>
                        <Meta style={{ color: c.subtleFg }}>
                          {Math.round(share * 100)}% · {r.count} {r.count === 1 ? 'record' : 'records'}
                        </Meta>
                      </View>
                      <Num style={{ color: kind === 'income' ? c.success : c.fg }}>
                        {formatMoney(r.total_minor, symbol)}
                      </Num>
                    </View>
                    {/* Measured against the biggest category, not the total:
                        against the total everything but the top one is flat. */}
                    <Progress
                      ratio={biggest > 0 ? r.total_minor / biggest : 0}
                      color={kind === 'income' ? c.success : c.primary}
                    />
                  </Pressable>
                </Enter>
              );
            })
          )}
        </Card>
        {rows.length > 0 && (
          <Label style={{ marginTop: space.sm, paddingHorizontal: space.xs }}>
            Transfers between your own accounts are not counted here.
          </Label>
        )}
      </View>
    </ScrollView>
    </SwipePages>
  );
}
