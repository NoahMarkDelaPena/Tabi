import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { getMeta, spendByCategory, type Kind } from '@/lib/db';
import { useQuery } from '@/lib/useQuery';
import { changePct, formatMoney, formatMonth, monthOf, shiftMonth, todayIso } from '@/lib/money';
import { NumberFlow } from '@/lib/NumberFlow';
import { space, useColors } from '@/lib/theme';
import {
  Card, CategoryIcon, Divider, Empty, Enter, Label, Meta, MonthNav, Num,
  Progress, SectionTitle, Segmented, Value,
} from '@/lib/ui';

export default function Report() {
  const c = useColors();
  const router = useRouter();
  const [month, setMonth] = useState(monthOf(todayIso()));
  const [kind, setKind] = useState<Kind>('expense');

  const symbol = useQuery((db) => getMeta(db, 'currency', '₱')) ?? '₱';
  const rows = useQuery((db) => spendByCategory(db, month, kind), [month, kind]) ?? [];

  const before = useQuery((db) => spendByCategory(db, shiftMonth(month, -1), kind), [month, kind]) ?? [];

  const total = rows.reduce((n, r) => n + r.total_minor, 0);
  const beforeTotal = before.reduce((n, r) => n + r.total_minor, 0);
  const biggest = rows[0]?.total_minor ?? 0;
  const change = changePct(total, beforeTotal);

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={{ padding: space.lg, gap: space.xl, paddingBottom: space.xxl }}
      showsVerticalScrollIndicator={false}
    >
      <Enter>
        <MonthNav
          label={formatMonth(month)}
          onPrev={() => setMonth(shiftMonth(month, -1))}
          onNext={() => setMonth(shiftMonth(month, 1))}
        />
      </Enter>

      <Enter delay={40} style={{ alignItems: 'center' }}>
        <Label>{kind === 'expense' ? 'Spent this month' : 'Earned this month'}</Label>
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
            {Math.abs(change)}% {change > 0 ? 'more' : 'less'} than last month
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

      <View>
        <SectionTitle count={rows.length}>Where it went</SectionTitle>
        <Card style={{ paddingVertical: space.sm }}>
          {rows.length === 0 ? (
            <Empty
              icon="pie-chart-outline"
              title="Nothing this month"
              hint="Add a record, or move to another month."
            />
          ) : (
            rows.map((r, i) => {
              // Each bar is measured against the biggest category, not against
              // the total: it makes the small ones readable instead of flat.
              const share = total > 0 ? r.total_minor / total : 0;
              return (
                <Enter key={r.category_id ?? 'none'} delay={Math.min(i, 8) * 30}>
                  {i > 0 && <Divider inset={56} />}
                  <Pressable
                    // A bucket with no category has nothing to filter by.
                    disabled={!r.category_id}
                    onPress={() => router.push(`/txns?category=${r.category_id}`)}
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
  );
}
